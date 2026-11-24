import type {
  ChatMessageEntity,
  RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type { IRoomRepository } from '../../application-business-rules/repositories/index.js';

/**
 * Layer 4 (Frameworks & Drivers): In-memory Room & Chat repository for local dev.
 */
export class MemoryRoomRepository implements IRoomRepository {
  private readonly roomsByGroupId = new Map<string, RoomRuntimeState>();
  private readonly groupIdByInviteCode = new Map<string, string>();
  private readonly messagesByGroupId = new Map<string, ChatMessageEntity[]>();
  private readonly seenClientMessageIds = new Map<string, ChatMessageEntity>();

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

  async findMessageByClientId(clientMessageId: string): Promise<ChatMessageEntity | null> {
    return this.seenClientMessageIds.get(clientMessageId) ?? null;
  }

  async saveMessage(message: ChatMessageEntity): Promise<void> {
    this.seenClientMessageIds.set(message.client_message_id, message);
    const list = this.messagesByGroupId.get(message.group_id) ?? [];
    list.push(message);
    this.messagesByGroupId.set(message.group_id, list);
  }

  async listMessages(groupId: string, limit = 100): Promise<ChatMessageEntity[]> {
    const list = this.messagesByGroupId.get(groupId) ?? [];
    return list.slice(-limit);
  }
}
