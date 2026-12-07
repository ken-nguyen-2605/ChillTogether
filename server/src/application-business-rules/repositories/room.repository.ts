import type { QueueItemDto } from '../../types/contracts.js';
import type {
  ChatMessageEntity,
  RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';

/** Outcome of one room mutation: the room to store (`null` stores nothing) and a value for the caller. */
export interface RoomUpdate<T> {
  room: RoomRuntimeState | null;
  result: T;
}

export type RoomMutation<T> = (
  room: RoomRuntimeState | null,
) => RoomUpdate<T> | Promise<RoomUpdate<T>>;

/**
 * Layer 2 (Application Business Rules): Room session & chat persistence contract.
 */
export interface IRoomRepository {
  findByGroupId(groupId: string): Promise<RoomRuntimeState | null>;
  findByInviteCode(inviteCode: string): Promise<RoomRuntimeState | null>;
  /** Unconditional write. Use `updateRoom` for read-modify-write changes. */
  saveRoom(room: RoomRuntimeState): Promise<void>;
  /**
   * Atomic read-modify-write of one room. `mutate` receives the current room (`null` when it does
   * not exist) and returns the room to store. Concurrent updates of the same room never overwrite
   * each other: drivers either lock the room (memory, PostgreSQL) or check a version and re-run
   * `mutate` on the fresh state after a conflict (DynamoDB). `mutate` may therefore run more than
   * once, so it must not have side effects such as broadcasting; it may modify the room it receives.
   * It must not call `updateRoom` for the same room (the lock is not re-entrant).
   */
  updateRoom<T>(groupId: string, mutate: RoomMutation<T>): Promise<T>;
  updateParticipantCount(groupId: string, activeParticipantCount: number): Promise<RoomRuntimeState | null>;
  deleteRoom(groupId: string): Promise<void>;
  reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItemDto[]>;
  findMessageByClientId(clientMessageId: string): Promise<ChatMessageEntity | null>;
  saveMessage(message: ChatMessageEntity): Promise<void>;
  listMessages(groupId: string, limit?: number): Promise<ChatMessageEntity[]>;
}
