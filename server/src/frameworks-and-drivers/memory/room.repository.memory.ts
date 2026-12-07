import {
  DomainError,
  reorderQueueItems,
  type ChatMessageEntity,
  type RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type { QueueItemDto } from '../../types/contracts.js';
import type {
  IRoomRepository,
  RoomMutation,
} from '../../application-business-rules/repositories/index.js';

/**
 * Layer 4 (Frameworks & Drivers): In-memory Room & Chat repository for local dev.
 */
export class MemoryRoomRepository implements IRoomRepository {
  private readonly roomsByGroupId = new Map<string, RoomRuntimeState>();
  private readonly groupIdByInviteCode = new Map<string, string>();
  private readonly messagesByGroupId = new Map<string, ChatMessageEntity[]>();
  private readonly seenClientMessageIds = new Map<string, ChatMessageEntity>();
  /** Tail of each room's update chain; updates of one room run one at a time. */
  private readonly roomLocks = new Map<string, Promise<void>>();

  async findByGroupId(groupId: string): Promise<RoomRuntimeState | null> {
    return this.roomsByGroupId.get(groupId) ?? null;
  }

  async findByInviteCode(inviteCode: string): Promise<RoomRuntimeState | null> {
    const groupId = this.groupIdByInviteCode.get(inviteCode.toUpperCase());
    if (!groupId) {
      return null;
    }
    return this.roomsByGroupId.get(groupId) ?? null;
  }

  async saveRoom(room: RoomRuntimeState): Promise<void> {
    this.roomsByGroupId.set(room.groupId, room);
    this.groupIdByInviteCode.set(room.inviteCode.toUpperCase(), room.groupId);
  }

  async updateRoom<T>(groupId: string, mutate: RoomMutation<T>): Promise<T> {
    return this.withRoomLock(groupId, async () => {
      const current = this.roomsByGroupId.get(groupId);
      // Mutate a copy so a throwing mutation leaves the stored room untouched.
      const { room, result } = await mutate(current ? structuredClone(current) : null);
      if (room) {
        await this.saveRoom(room);
      }
      return result;
    });
  }

  async updateParticipantCount(
    groupId: string,
    activeParticipantCount: number,
  ): Promise<RoomRuntimeState | null> {
    if (activeParticipantCount <= 0) {
      await this.deleteRoom(groupId);
      return null;
    }
    return this.updateRoom(groupId, (existing) => {
      if (!existing) {
        return { room: null, result: null };
      }
      existing.activeParticipantCount = activeParticipantCount;
      return { room: existing, result: existing };
    });
  }

  async deleteRoom(groupId: string): Promise<void> {
    const existing = this.roomsByGroupId.get(groupId);
    if (existing) {
      this.groupIdByInviteCode.delete(existing.inviteCode.toUpperCase());
      this.roomsByGroupId.delete(groupId);
    }
  }

  async reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItemDto[]> {
    return this.updateRoom(groupId, (existing) => {
      if (!existing) {
        throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
      }
      existing.queue = reorderQueueItems(existing.queue, fromIndex, toIndex);
      return { room: existing, result: existing.queue };
    });
  }

  async findMessageByClientId(clientMessageId: string): Promise<ChatMessageEntity | null> {
    return this.seenClientMessageIds.get(clientMessageId) ?? null;
  }

  async saveMessage(message: ChatMessageEntity): Promise<void> {
    if (this.seenClientMessageIds.has(message.client_message_id)) {
      return;
    }
    this.seenClientMessageIds.set(message.client_message_id, message);
    const list = this.messagesByGroupId.get(message.group_id) ?? [];
    list.push(message);
    this.messagesByGroupId.set(message.group_id, list);
  }

  async listMessages(groupId: string, limit = 100): Promise<ChatMessageEntity[]> {
    const list = this.messagesByGroupId.get(groupId) ?? [];
    return list.slice(-limit);
  }

  private async withRoomLock<T>(groupId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.roomLocks.get(groupId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => gate);
    this.roomLocks.set(groupId, tail);
    await previous;
    try {
      return await work();
    } finally {
      release();
      if (this.roomLocks.get(groupId) === tail) {
        this.roomLocks.delete(groupId);
      }
    }
  }
}
