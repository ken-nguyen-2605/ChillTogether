import type { ChatMessage, ChatMessageType } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Room chat repository contract.
 */

export interface IChatRepository {
  sendMessage(groupId: string, content: string, msgType?: ChatMessageType): Promise<ChatMessage>;
  loadCachedMessages(groupId: string, limit?: number): Promise<ChatMessage[]>;
}
