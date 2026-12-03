import crypto from 'node:crypto';
import type {
  ChatMessageDto,
  ChatSendPayload,
  ControlActionPayload,
  QueueAddPayload,
  QueueItemDto,
  QueueReorderPayload,
  QueueUpdatedPayload,
  RoomJoinPayload,
  RoomModeSwitchPayload,
  StateUpdatedPayload,
  SyncPingPayload,
  SyncPongResponse,
} from '../../types/contracts.js';
import {
  DomainError,
  appendSongToQueue,
  assertValidChatMessage,
  assertValidPlaybackControl,
  clampPlaybackPositionMs,
  computeCurrentPlaybackPositionMs,
  isRoomAlive,
  type RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type {
  IMediaCatalogRepository,
  IRoomRepository,
  IUserRepository,
} from '../repositories/index.js';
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

  async execute(input: {
    userId: string;
    payload: RoomJoinPayload;
  }): Promise<{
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
      queue: room.sessionType === 'MUSIC' ? room.queue : [],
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
    const room = await this.roomRepo.findByGroupId(input.payload.group_id);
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
    await this.roomRepo.saveRoom(room);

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
    const room = await this.roomRepo.findByGroupId(input.payload.group_id);
    if (!room) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
    }

    const media = await this.mediaRepo.findById(input.payload.media_id);
    const { item, queue } = appendSongToQueue(
      room,
      media,
      input.payload.requester_id || input.userId,
    );

    const nowMs = Date.now();
    room.queue = queue;
    room.updatedAtMs = nowMs;
    await this.roomRepo.saveRoom(room);

    const broadcastPayload: QueueUpdatedPayload = {
      group_id: room.groupId,
      queue: room.queue,
      added_item: item,
      server_timestamp_ms: nowMs,
    };
    await this.broadcaster.broadcastToRoom(room.groupId, 'queue:updated', broadcastPayload);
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
    await this.broadcaster.broadcastToRoom(input.payload.group_id, 'queue:updated', broadcastPayload);
    return { ok: true, queue: reorderedQueue };
  }
}

/** UC-09: Broadcast real-time chat message with idempotent persistence. */
export class HandleChatSendUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
    private readonly userRepo?: IUserRepository,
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

    const senderId =
      input.userId && input.userId !== 'usr_anonymous'
        ? input.userId
        : input.payload.sender_id || input.userId;
    let senderUser = null;
    if (this.userRepo) {
      try {
        senderUser = await this.userRepo.findById(senderId);
      } catch {
        senderUser = null;
      }
    }
    const resolvedSenderName = validated.senderName ?? senderUser?.username;

    const message: ChatMessageDto = {
      id: `msg_${crypto.randomBytes(4).toString('hex')}`,
      client_message_id: validated.clientMessageId,
      group_id: room.groupId,
      sender_id: senderId,
      ...(resolvedSenderName ? { sender_name: resolvedSenderName } : {}),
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

  async execute(input: {
    userId: string;
    payload: RoomModeSwitchPayload;
  }): Promise<{
    ok: true;
    group_id: string;
    session_type: 'MUSIC' | 'YOUTUBE';
    triggered_by: string;
    server_timestamp_ms: number;
  }> {
    if (input.payload.target_mode !== 'MUSIC' && input.payload.target_mode !== 'YOUTUBE') {
      throw new DomainError(400, 'INVALID_REQUEST', 'Room mode must be MUSIC or YOUTUBE.');
    }
    const room = await this.roomRepo.findByGroupId(input.payload.group_id);
    if (!room || !isRoomAlive(room)) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
    }

    const event = {
      group_id: room.groupId,
      session_type: input.payload.target_mode,
      triggered_by: input.userId,
      server_timestamp_ms: Date.now(),
    };
    if (room.sessionType === input.payload.target_mode) {
      return { ok: true, ...event };
    }

    await this.roomRepo.saveRoom({
      ...room,
      sessionType: input.payload.target_mode,
      currentMedia: null,
      isPlaying: false,
      playbackPositionMs: 0,
      queue: [],
      updatedAtMs: event.server_timestamp_ms,
    });

    await this.broadcaster.broadcastToRoom(room.groupId, 'room:mode_switched', event);
    return { ok: true, ...event };
  }
}
