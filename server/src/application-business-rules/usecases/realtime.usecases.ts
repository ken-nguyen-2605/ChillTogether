import crypto from 'node:crypto';
import type {
  ChatMessageDto,
  ChatSendPayload,
  ControlActionPayload,
  QueueAddPayload,
  QueueItemDto,
  QueueReorderPayload,
  RoomJoinPayload,
  RoomModeSwitchPayload,
  StateUpdatedPayload,
} from '../../types/contracts.js';
import {
  DomainError,
  assertValidChatMessage,
  assertValidPlaybackControl,
  reorderQueueItems,
  type RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type {
  IMediaCatalogRepository,
  IRoomRepository,
} from '../repositories/index.js';
import type { IRealtimeBroadcaster } from '../services/index.js';

function toStateUpdate(
  room: RoomRuntimeState,
  triggeredBy: string,
  action: 'PLAY' | 'PAUSE' | 'SEEK',
): StateUpdatedPayload {
  return {
    group_id: room.groupId,
    triggered_by: triggeredBy,
    action,
    is_playing: room.isPlaying,
    playback_position_ms: room.playbackPositionMs,
    server_timestamp_ms: Date.now(),
  };
}

/** Resolve and join a room via group_id or invite_code. */
export class HandleRoomJoinUseCase {
  constructor(private readonly roomRepo: IRoomRepository) {}

  async execute(input: {
    userId: string;
    payload: RoomJoinPayload;
  }): Promise<{ ok: true; group_id: string; sync_state: StateUpdatedPayload | null }> {
    const room = input.payload.group_id
      ? await this.roomRepo.findByGroupId(input.payload.group_id)
      : input.payload.invite_code
        ? await this.roomRepo.findByInviteCode(input.payload.invite_code.toUpperCase())
        : null;

    if (!room) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Room not found or session ended.');
    }

    return {
      ok: true,
      group_id: room.groupId,
      sync_state: toStateUpdate(room, input.userId, room.isPlaying ? 'PLAY' : 'PAUSE'),
    };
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

    room.isPlaying = input.payload.action !== 'PAUSE';
    room.playbackPositionMs = input.payload.target_position_ms;
    room.updatedAtMs = Date.now();
    await this.roomRepo.saveRoom(room);

    const stateUpdate = toStateUpdate(room, input.userId, input.payload.action);
    await this.broadcaster.broadcastToRoom(room.groupId, 'session:state_updated', stateUpdate);
    return { ok: true, state: stateUpdate };
  }
}

/** UC-07: Append a song to the shared Music queue. */
export class HandleQueueAddUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly mediaRepo: IMediaCatalogRepository,
    private readonly broadcaster: IRealtimeBroadcaster,
  ) {}

  async execute(input: {
    userId: string;
    payload: QueueAddPayload;
  }): Promise<{ ok: true; queue: QueueItemDto[] }> {
    const room = await this.roomRepo.findByGroupId(input.payload.group_id);
    if (!room || room.sessionType !== 'MUSIC') {
      throw new DomainError(400, 'INVALID_ACTION', 'Queue operations are only valid in Music rooms.');
    }

    const media = await this.mediaRepo.findById(input.payload.media_id);
    if (!media || (media.type !== 'SONG' && media.type !== 'AUDIO')) {
      throw new DomainError(400, 'INVALID_MEDIA_ID', 'Only audio/song items can be queued.');
    }

    const item: QueueItemDto = {
      id: `q_${crypto.randomBytes(4).toString('hex')}`,
      media_id: media.id,
      title: media.title,
      requester_id: input.payload.requester_id || input.userId,
      position: room.queue.length,
    };
    room.queue.push(item);
    room.updatedAtMs = Date.now();
    await this.roomRepo.saveRoom(room);

    await this.broadcaster.broadcastToRoom(room.groupId, 'queue:updated', {
      group_id: room.groupId,
      queue: room.queue,
    });
    return { ok: true, queue: room.queue };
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
    const room = await this.roomRepo.findByGroupId(input.payload.group_id);
    if (!room || room.sessionType !== 'MUSIC') {
      throw new DomainError(400, 'INVALID_ACTION', 'Queue operations are only valid in Music rooms.');
    }

    room.queue = reorderQueueItems(room.queue, input.payload.from_index, input.payload.to_index);
    room.updatedAtMs = Date.now();
    await this.roomRepo.saveRoom(room);

    await this.broadcaster.broadcastToRoom(room.groupId, 'queue:updated', {
      group_id: room.groupId,
      queue: room.queue,
    });
    return { ok: true, queue: room.queue };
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
    );

    const existing = await this.roomRepo.findMessageByClientId(validated.clientMessageId);
    if (existing) {
      return { ok: true, message: existing };
    }

    const message: ChatMessageDto = {
      id: `msg_${crypto.randomBytes(4).toString('hex')}`,
      client_message_id: validated.clientMessageId,
      group_id: room.groupId,
      sender_id: input.payload.sender_id || input.userId,
      content: validated.content,
      msg_type: validated.msgType,
      created_at: new Date().toISOString(),
    };
    await this.roomRepo.saveMessage(message);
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
    const room = await this.roomRepo.findByGroupId(input.payload.group_id);
    if (!room) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
    }

    room.sessionType = input.payload.target_mode;
    room.currentMedia = null;
    room.isPlaying = false;
    room.playbackPositionMs = 0;
    room.queue = [];
    room.updatedAtMs = Date.now();
    await this.roomRepo.saveRoom(room);

    const event = {
      group_id: room.groupId,
      session_type: input.payload.target_mode,
      triggered_by: input.payload.triggered_by || input.userId,
      server_timestamp_ms: Date.now(),
    };
    await this.broadcaster.broadcastToRoom(room.groupId, 'room:mode_switched', event);
    return { ok: true, ...event };
  }
}
