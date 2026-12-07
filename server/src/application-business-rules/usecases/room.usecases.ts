import crypto from 'node:crypto';
import type {
  ChatMessageDto,
  PostMessageRequest,
  StartSessionRequest,
  StartSessionResponse,
} from '../../types/contracts.js';
import {
  DomainError,
  INVITE_CODE_PATTERN,
  assertValidChatMessage,
  clampPlaybackPositionMs,
  computeCurrentPlaybackPositionMs,
  generateInviteCode,
  isRoomAlive,
  type RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type { IMediaCatalogRepository, IRoomRepository } from '../repositories/index.js';
import type { IRealtimeBroadcaster } from '../services/index.js';

/** Picks a random invite code that no live room uses. */
async function generateUnusedInviteCode(roomRepo: IRoomRepository): Promise<string> {
  let inviteCode = generateInviteCode();
  while (await roomRepo.findByInviteCode(inviteCode)) {
    inviteCode = generateInviteCode();
  }
  return inviteCode;
}

/** UC-03/UC-04: Start a synchronized Music or Watch Party session and auto-provision invite code. */
export class StartRoomSessionUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly mediaRepo: IMediaCatalogRepository,
  ) {}

  async execute(input: {
    groupId: string;
    hostUserId: string;
    body: StartSessionRequest;
  }): Promise<StartSessionResponse & { host_user_id: string; active_participant_count: number }> {
    const media = await this.mediaRepo.findById(input.body.media_id);
    if (!media) {
      throw new DomainError(
        400,
        'INVALID_MEDIA_ID',
        'Requested media_id was not found in authorized catalog.',
      );
    }

    // Kept across retries of the update so a conflict does not pick a second code.
    let newInviteCode: string | null = null;
    const { room, nowMs } = await this.roomRepo.updateRoom(input.groupId, async (existing) => {
      // Checked inside the update, so two simultaneous starts cannot both succeed.
      if (existing && existing.currentMedia) {
        throw new DomainError(
          409,
          'SESSION_ALREADY_ACTIVE',
          'An active session already exists for this group.',
        );
      }

      if (!existing && !newInviteCode) {
        newInviteCode = await generateUnusedInviteCode(this.roomRepo);
      }

      const room: RoomRuntimeState = existing ?? {
        sessionId: `sess_${crypto.randomBytes(4).toString('hex')}`,
        groupId: input.groupId,
        inviteCode: newInviteCode!,
        hostUserId: input.hostUserId,
        sessionType: input.body.session_type ?? 'MUSIC',
        currentMedia: null,
        isPlaying: false,
        playbackPositionMs: 0,
        updatedAtMs: Date.now(),
        activeParticipantCount: 1,
        queue: [],
      };

      const nowMs = Date.now();
      room.sessionType = input.body.session_type ?? 'MUSIC';
      room.currentMedia = media;
      room.isPlaying = true;
      room.playbackPositionMs = clampPlaybackPositionMs(room, input.body.initial_position_ms ?? 0);
      room.activeParticipantCount = Math.max(1, room.activeParticipantCount);
      room.updatedAtMs = nowMs;
      return { room, result: { room, nowMs } };
    });

    return {
      session_id: room.sessionId,
      group_id: room.groupId,
      invite_code: room.inviteCode,
      host_user_id: room.hostUserId,
      session_type: room.sessionType,
      current_media: room.currentMedia,
      sync_state: {
        is_playing: room.isPlaying,
        playback_position_ms: room.playbackPositionMs,
        server_timestamp_ms: nowMs,
      },
      active_participant_count: 1,
      queue: room.queue,
    };
  }
}

/** UC-05: Join an active room by its 6-character invite code. */
export class JoinRoomByCodeUseCase {
  constructor(private readonly roomRepo: IRoomRepository) {}

  async execute(input: { inviteCode?: string }): Promise<StartSessionResponse> {
    const normalizedCode = input.inviteCode?.trim().toUpperCase() ?? '';
    if (!INVITE_CODE_PATTERN.test(normalizedCode)) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Room not found or session ended.');
    }

    const room = await this.roomRepo.findByInviteCode(normalizedCode);
    if (!room || !isRoomAlive(room)) {
      throw new DomainError(404, 'ROOM_NOT_FOUND', 'Room not found or session ended.');
    }

    const nowMs = Date.now();
    return {
      session_id: room.sessionId,
      group_id: room.groupId,
      invite_code: room.inviteCode,
      host_user_id: room.hostUserId,
      session_type: room.sessionType,
      current_media: room.currentMedia,
      sync_state: {
        is_playing: room.isPlaying,
        playback_position_ms: computeCurrentPlaybackPositionMs(room, nowMs),
        server_timestamp_ms: nowMs,
      },
      active_participant_count: Math.max(1, room.activeParticipantCount),
      queue: room.queue,
    };
  }
}

/** UC-09: Persist a chat message idempotently via client_message_id and broadcast live. */
export class PostChatMessageUseCase {
  constructor(
    private readonly roomRepo: IRoomRepository,
    private readonly broadcaster?: IRealtimeBroadcaster,
  ) {}

  async execute(input: {
    groupId: string;
    senderId: string;
    body: PostMessageRequest;
  }): Promise<ChatMessageDto> {
    const validated = assertValidChatMessage(
      input.body.client_message_id,
      input.body.content,
      input.body.msg_type ?? 'TEXT',
      input.body.sender_name,
    );

    const deduplicated = await this.roomRepo.findMessageByClientId(validated.clientMessageId);
    if (deduplicated) {
      return deduplicated;
    }

    const existingRoom = await this.roomRepo.findByGroupId(input.groupId);
    if (!existingRoom) {
      let inviteCode: string | null = null;
      // Create the room only if it still does not exist, so a concurrent start is not overwritten.
      await this.roomRepo.updateRoom(input.groupId, async (current) => {
        if (current) {
          return { room: null, result: undefined };
        }
        inviteCode ??= await generateUnusedInviteCode(this.roomRepo);
        return {
          room: {
            sessionId: `sess_${crypto.randomBytes(4).toString('hex')}`,
            groupId: input.groupId,
            inviteCode,
            hostUserId: input.senderId,
            sessionType: 'MUSIC',
            currentMedia: null,
            isPlaying: false,
            playbackPositionMs: 0,
            updatedAtMs: Date.now(),
            activeParticipantCount: 1,
            queue: [],
          },
          result: undefined,
        };
      });
    }

    const message: ChatMessageDto = {
      id: `msg_${crypto.randomBytes(4).toString('hex')}`,
      client_message_id: validated.clientMessageId,
      group_id: input.groupId,
      sender_id: input.senderId,
      ...(validated.senderName ? { sender_name: validated.senderName } : {}),
      content: validated.content,
      msg_type: validated.msgType,
      created_at: new Date().toISOString(),
    };
    await this.roomRepo.saveMessage(message);

    // Guard concurrent retries: only broadcast if our message won the unique client_message_id slot.
    const stored = await this.roomRepo.findMessageByClientId(message.client_message_id);
    if (stored && stored.id !== message.id) {
      return stored;
    }

    await this.broadcaster?.broadcastToRoom(input.groupId, 'chat:message', message);
    return message;
  }
}

/** UC-09: Fetch recent messages for a room group (capped to [1, 100]). */
export class GetRoomMessagesUseCase {
  constructor(private readonly roomRepo: IRoomRepository) {}

  async execute(input: { groupId: string; limit?: number }): Promise<ChatMessageDto[]> {
    const requested = input.limit;
    const safeLimit =
      typeof requested === 'number' && Number.isFinite(requested)
        ? Math.min(100, Math.max(1, Math.floor(requested)))
        : 100;
    return this.roomRepo.listMessages(input.groupId, safeLimit);
  }
}
