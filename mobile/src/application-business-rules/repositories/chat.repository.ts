import type { ChatMessage, ChatMessageType } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Room chat repository contract.
 */

export interface SendChatMessageOptions {
  clientMessageId?: string;
  senderId?: string;
  senderName?: string | null;
  onOptimistic?: (pendingMessage: ChatMessage) => void;
}

export interface IChatRepository {
  sendMessage(
    groupId: string,
    content: string,
    msgType?: ChatMessageType,
    options?: SendChatMessageOptions,
  ): Promise<ChatMessage>;
  loadCachedMessages(groupId: string, limit?: number): Promise<ChatMessage[]>;
  syncMessages?(groupId: string, limit?: number): Promise<ChatMessage[]>;
  flushPendingMessages?(groupId: string): Promise<ChatMessage[]>;
  retryMessage?(groupId: string, clientMessageId: string): Promise<ChatMessage | null>;
  subscribeMessages?(groupId: string, listener: (message: ChatMessage) => void): () => void;
}
