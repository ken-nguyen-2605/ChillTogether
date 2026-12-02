import type { QueueItemDto } from '../../types/contracts.js';
import type {
  ChatMessageEntity,
  RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';

/**
 * Layer 2 (Application Business Rules): Room session & chat persistence contract.
 */
export interface IRoomRepository {
  findByGroupId(groupId: string): Promise<RoomRuntimeState | null>;
  findByInviteCode(inviteCode: string): Promise<RoomRuntimeState | null>;
  saveRoom(room: RoomRuntimeState): Promise<void>;
  updateParticipantCount(groupId: string, activeParticipantCount: number): Promise<RoomRuntimeState | null>;
  deleteRoom(groupId: string): Promise<void>;
  reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItemDto[]>;
  findMessageByClientId(clientMessageId: string): Promise<ChatMessageEntity | null>;
  saveMessage(message: ChatMessageEntity): Promise<void>;
  listMessages(groupId: string, limit?: number): Promise<ChatMessageEntity[]>;
}
