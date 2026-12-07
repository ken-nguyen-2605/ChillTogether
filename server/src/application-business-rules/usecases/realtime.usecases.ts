import crypto from 'node:crypto';
import type {
  ChatMessageDto,
  ChatSendPayload,
  ControlActionPayload,
  MediaItemDto,
  QueueAddPayload,
  QueueItemDto,
  QueueReorderPayload,
  QueueUpdatedPayload,
  RoomJoinPayload,
  RoomModeSwitchPayload,
  StateUpdatedPayload,
  SyncPingPayload,
  SyncPongResponse,
  TrackChangePayload,
} from '../../types/contracts.js';
import {
  DomainError,
  appendToQueue,
  assertValidChatMessage,
  assertValidPlaybackControl,
  clampPlaybackPositionMs,
  computeCurrentPlaybackPositionMs,
  isMediaPlayableInMode,
  isRoomAlive,
  type RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type { IMediaCatalogRepository, IRoomRepository } from '../repositories/index.js';
import type { IRealtimeBroadcaster } from '../services/index.js';

function toStateUpdate(
  room: RoomRuntimeState,
  triggeredBy: string,
  action: 'PLAY' | 'PAUSE' | 'SEEK',
  nowMs = Date.now(),
): StateUpdatedPayload {
  return {
    group_id: room.groupId,
    triggered_by: triggeredBy,
    action,
    is_playing: room.isPlaying,
    playback_position_ms: computeCurrentPlaybackPositionMs(room, nowMs),
    server_timestamp_ms: nowMs,
    session_type: room.sessionType,
    current_media: room.currentMedia,
  };
}

/** UC-06: Lightweight NTP-style clock-offset handshake for <= 500 ms playback sync. */
export class HandleSyncPingUseCase {
  execute(payload: SyncPingPayload): SyncPongResponse {
    const serverReceivedAtMs = Date.now();
    const clientSentAtMs =
      typeof payload?.client_sent_at_ms === 'number' && Number.isFinite(payload.client_sent_at_ms)
        ? payload.client_sent_at_ms
        : serverReceivedAtMs;
    return {
      client_sent_at_ms: clientSentAtMs,
      server_received_at_ms: serverReceivedAtMs,
      server_sent_at_ms: Date.now(),
    };
  }
}

/** Resolve and join a room via group_id or invite_code. */
export class HandleRoomJoinUseCase {
  constructor(private readonly roomRepo: IRoomRepository) {}

  async execute(input: { userId: string; payload: RoomJoinPayload }): Promise<{
    ok: true;
    group_id: string;
    sync_state: StateUpdatedPayload | null;
    queue: QueueItemDto[];
  }> {
    let room = input.payload.group_id
      ? await this.roomRepo.findByGroupId(input.payload.group_id)
      : null;

    if (!room && input.payload.invite_code) {
      room = await this.roomRepo.findByInviteCode(input.payload.invite_code.trim().toUpperCase());
    }

    if (!room || !isRoomAlive(room)) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Room not found or session ended.');
    }

    const nowMs = Date.now();
    return {
      ok: true,
      group_id: room.groupId,
      sync_state: {
        ...toStateUpdate(room, input.userId, room.isPlaying ? 'PLAY' : 'PAUSE', nowMs),
        active_participant_count: Math.max(1, room.activeParticipantCount),
      },
      queue: room.queue,
    };
  }
}

export class HandleRoomPresenceUseCase {
  constructor(private readonly roomRepo: IRoomRepository) {}

  async execute(input: {
    groupId: string;
    activeParticipantCount: number;
  }): Promise<{ alive: boolean; activeParticipantCount: number }> {
    if (input.activeParticipantCount <= 0) {
      await this.roomRepo.deleteRoom(input.groupId);
      return { alive: false, activeParticipantCount: 0 };
    }
    await this.roomRepo.updateParticipantCount(input.groupId, input.activeParticipantCount);
    return { alive: true, activeParticipantCount: input.activeParticipantCount };
  }
}

/** UC-06: Synchronize PLAY / PAUSE / SEEK across all participants in the room. */
export class HandlePlaybackControlUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
  ) {}

  async execute(input: {
    userId: string;
    payload: ControlActionPayload;
  }): Promise<{ ok: true; state: StateUpdatedPayload }> {
    const { room, nowMs } = await this.roomRepo.updateRoom(input.payload.group_id, (room) => {
      if (!room) {
        throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
      }

      assertValidPlaybackControl(input.payload.action, input.payload.target_position_ms);

      const nowMs = Date.now();
      if (input.payload.action === 'PLAY') {
        room.isPlaying = true;
      } else if (input.payload.action === 'PAUSE') {
        room.isPlaying = false;
      }
      // SEEK intentionally preserves the current room.isPlaying state.

      room.playbackPositionMs = clampPlaybackPositionMs(room, input.payload.target_position_ms);
      room.updatedAtMs = nowMs;
      return { room, result: { room, nowMs } };
    });

    const stateUpdate = toStateUpdate(room, input.userId, input.payload.action, nowMs);
    await this.broadcaster.broadcastToRoom(room.groupId, 'session:state_updated', stateUpdate);
    return { ok: true, state: stateUpdate };
  }
}

/** UC-07: Append a song to the shared Music queue (< 400 ms broadcast). */
export class HandleQueueAddUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly mediaRepo: IMediaCatalogRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
  ) {}

  async execute(input: {
    userId: string;
    payload: QueueAddPayload;
  }): Promise<{ ok: true; queue: QueueItemDto[]; added_item: QueueItemDto }> {
    // The catalog lookup does not depend on the room, so it stays outside the (retryable) update.
    const media = await this.mediaRepo.findById(input.payload.media_id);

    const { room, item, startsImmediately, nowMs } = await this.roomRepo.updateRoom(
      input.payload.group_id,
      (room) => {
        if (!room) {
          throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
        }
        const { item, queue } = appendToQueue(room, media, input.userId);

        const nowMs = Date.now();
        // Nothing is playing (fresh mode switch, or the last YouTube video ended): start the added
        // item right away instead of parking it in the queue.
        const startsImmediately = !room.currentMedia && media !== null;
        if (startsImmediately) {
          room.currentMedia = media;
          room.isPlaying = true;
          room.playbackPositionMs = 0;
          room.updatedAtMs = nowMs;
          room.queue = queue
            .filter((entry) => entry.id !== item.id)
            .map((entry, idx) => ({ ...entry, position: idx }));
        } else {
          room.queue = queue;
        }
        return { room, result: { room, item, startsImmediately, nowMs } };
      },
    );

    const broadcastPayload: QueueUpdatedPayload = {
      group_id: room.groupId,
      queue: room.queue,
      added_item: item,
      server_timestamp_ms: nowMs,
    };
    await this.broadcaster.broadcastToRoom(room.groupId, 'queue:updated', broadcastPayload);
    if (startsImmediately) {
      await this.broadcaster.broadcastToRoom(
        room.groupId,
        'session:state_updated',
        toStateUpdate(room, input.userId, 'PLAY', nowMs),
      );
    }
    return { ok: true, queue: room.queue, added_item: item };
  }
}

/** UC-08: Reorder songs in the shared Music queue. */
export class HandleQueueReorderUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
  ) {}

  async execute(input: {
    payload: QueueReorderPayload;
  }): Promise<{ ok: true; queue: QueueItemDto[] }> {
    const nowMs = Date.now();
    const reorderedQueue = await this.roomRepo.reorderQueue(
      input.payload.group_id,
      input.payload.from_index,
      input.payload.to_index,
    );

    const broadcastPayload: QueueUpdatedPayload = {
      group_id: input.payload.group_id,
      queue: reorderedQueue,
      server_timestamp_ms: nowMs,
    };
    await this.broadcaster.broadcastToRoom(
      input.payload.group_id,
      'queue:updated',
      broadcastPayload,
    );
    return { ok: true, queue: reorderedQueue };
  }
}

/** UC-09: Broadcast real-time chat message with idempotent persistence. */
export class HandleChatSendUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
  ) {}

  async execute(input: {
    userId: string;
    payload: ChatSendPayload;
  }): Promise<{ ok: true; message: ChatMessageDto }> {
    const room = await this.roomRepo.findByGroupId(input.payload.group_id);
    if (!room) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
    }

    const validated = assertValidChatMessage(
      input.payload.client_message_id,
      input.payload.content,
      input.payload.msg_type ?? 'TEXT',
      input.payload.sender_name,
    );

    const existing = await this.roomRepo.findMessageByClientId(validated.clientMessageId);
    if (existing) {
      return { ok: true, message: existing };
    }

    const message: ChatMessageDto = {
      id: `msg_${crypto.randomBytes(4).toString('hex')}`,
      client_message_id: validated.clientMessageId,
      group_id: room.groupId,
      sender_id: input.userId,
      ...(validated.senderName ? { sender_name: validated.senderName } : {}),
      content: validated.content,
      msg_type: validated.msgType,
      created_at: new Date().toISOString(),
    };
    await this.roomRepo.saveMessage(message);

    const stored = await this.roomRepo.findMessageByClientId(message.client_message_id);
    if (stored && stored.id !== message.id) {
      return { ok: true, message: stored };
    }

    await this.broadcaster.broadcastToRoom(room.groupId, 'chat:message', message);
    return { ok: true, message };
  }
}

/** UC-10: Atomically switch room mode (Music <-> YouTube) and clear queue/media. */
export class HandleRoomModeSwitchUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
  ) {}

  async execute(input: { userId: string; payload: RoomModeSwitchPayload }): Promise<{
    ok: true;
    group_id: string;
    session_type: 'MUSIC' | 'YOUTUBE';
    triggered_by: string;
    server_timestamp_ms: number;
  }> {
    if (input.payload.target_mode !== 'MUSIC' && input.payload.target_mode !== 'YOUTUBE') {
      throw new DomainError(400, 'INVALID_REQUEST', 'Room mode must be MUSIC or YOUTUBE.');
    }
    const targetMode = input.payload.target_mode;
    const { event, switched } = await this.roomRepo.updateRoom(input.payload.group_id, (room) => {
      if (!room || !isRoomAlive(room)) {
        throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
      }

      const event = {
        group_id: room.groupId,
        session_type: targetMode,
        triggered_by: input.userId,
        server_timestamp_ms: Date.now(),
      };
      if (room.sessionType === targetMode) {
        return { room: null, result: { event, switched: false } };
      }

      return {
        room: {
          ...room,
          sessionType: targetMode,
          currentMedia: null,
          isPlaying: false,
          playbackPositionMs: 0,
          queue: [],
          // History holds media of the previous mode; PREV must not jump back across modes.
          history: [],
          updatedAtMs: event.server_timestamp_ms,
        },
        result: { event, switched: true },
      };
    });

    if (switched) {
      await this.broadcaster.broadcastToRoom(event.group_id, 'room:mode_switched', event);
    }
    return { ok: true, ...event };
  }
}

/**
 * Synchronized Music prev/next track switching + radio autoplay when the queue is empty.
 */
export class HandleTrackChangeUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly mediaRepo: IMediaCatalogRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
  ) {}

  async execute(input: {
    userId: string;
    payload: TrackChangePayload;
  }): Promise<{ ok: true; state: StateUpdatedPayload; queue: QueueItemDto[] }> {
    // The mutation only reads the catalog, so it is safe to re-run after a write conflict.
    const outcome = await this.roomRepo.updateRoom<TrackChangeOutcome>(
      input.payload.group_id,
      async (room) => {
        if (!room || !isRoomAlive(room)) {
          throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
        }

        if (input.payload.direction !== 'NEXT' && input.payload.direction !== 'PREV') {
          throw new DomainError(400, 'INVALID_ACTION', 'Track direction must be NEXT or PREV.');
        }

        const nowMs = Date.now();
        // Guard against duplicate auto-advance triggers when multiple devices finish a song together.
        if (
          input.payload.expected_media_id &&
          room.currentMedia?.id &&
          room.currentMedia.id !== input.payload.expected_media_id
        ) {
          return {
            room: null,
            result: { room, nowMs, queueChanged: false, stateChanged: false },
          };
        }

        const history = [...(room.history ?? [])];
        let queueChanged = false;

        if (input.payload.direction === 'PREV') {
          const previousMedia = history.pop();
          if (previousMedia) {
            room.currentMedia = previousMedia;
          }
          room.history = history;
          room.playbackPositionMs = 0;
          room.isPlaying = true;
          room.updatedAtMs = nowMs;
        } else {
          let nextMedia: MediaItemDto | null = null;
          if (room.queue.length > 0) {
            const remainingQueue = [...room.queue];
            while (remainingQueue.length > 0 && !nextMedia) {
              const nextItem = remainingQueue.shift()!;
              const candidate = await this.mediaRepo.findById(nextItem.media_id);
              if (candidate && isMediaPlayableInMode(room.sessionType, candidate)) {
                nextMedia = candidate;
              }
            }
            room.queue = remainingQueue.map((item, idx) => ({ ...item, position: idx }));
            queueChanged = true;
          }

          // Watch party with nothing queued: a manual NEXT keeps the current video, while a
          // finished video (expected_media_id set by auto-advance) clears the stage so everyone
          // sees the "search for a video" prompt instead of a random song.
          const isWatchParty = room.sessionType !== 'MUSIC';
          if (!nextMedia && isWatchParty && !input.payload.expected_media_id) {
            return {
              room: queueChanged ? room : null,
              result: { room, nowMs, queueChanged, stateChanged: false },
            };
          }

          if (room.currentMedia) {
            history.push(room.currentMedia);
            if (history.length > 20) {
              history.splice(0, history.length - 20);
            }
          }

          if (!nextMedia && !isWatchParty) {
            const candidates = (await this.mediaRepo.searchCatalog('', 'SONG')).filter(
              (item) => item.type === 'SONG' || item.type === 'AUDIO',
            );
            const recentIds = new Set(history.slice(-6).map((m) => m.id));
            const currentId = room.currentMedia?.id;
            nextMedia =
              candidates.find((c) => c.id !== currentId && !recentIds.has(c.id)) ??
              candidates.find((c) => c.id !== currentId) ??
              candidates[0] ??
              room.currentMedia;
          }

          room.currentMedia = nextMedia;
          room.history = history;
          room.playbackPositionMs = 0;
          room.isPlaying = Boolean(nextMedia);
          room.updatedAtMs = nowMs;
        }

        return { room, result: { room, nowMs, queueChanged, stateChanged: true } };
      },
    );

    const { room, nowMs } = outcome;
    if (outcome.queueChanged) {
      const queuePayload: QueueUpdatedPayload = {
        group_id: room.groupId,
        queue: room.queue,
        server_timestamp_ms: nowMs,
      };
      await this.broadcaster.broadcastToRoom(room.groupId, 'queue:updated', queuePayload);
    }

    const stateUpdate = toStateUpdate(room, input.userId, room.isPlaying ? 'PLAY' : 'PAUSE', nowMs);
    if (outcome.stateChanged) {
      await this.broadcaster.broadcastToRoom(room.groupId, 'session:state_updated', stateUpdate);
    }
    return { ok: true, state: stateUpdate, queue: room.queue };
  }
}

interface TrackChangeOutcome {
  room: RoomRuntimeState;
  nowMs: number;
  queueChanged: boolean;
  stateChanged: boolean;
}
