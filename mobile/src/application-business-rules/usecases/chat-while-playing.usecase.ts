import type { ChatMessage, ChatMessageType } from "@enterprise/entities";

export interface ChatWhilePlayingSubscription {
  unsubscribe(): void;
}

export interface SendLiveChatMessageInput {
  groupId: string;
  content: string;
  msgType?: ChatMessageType;
  clientMessageId?: string;
  senderId?: string;
  senderName?: string | null;
  onOptimistic?: (pendingMessage: ChatMessage) => void;
}

/**
 * UC-09: Orchestrates real-time room chat while media plays, backed by local SQLite
 * caching (latest 100 messages/group) and idempotent client_message_id sync.
 */
export interface ChatWhilePlayingUseCase {
  loadCachedHistory(groupId: string, limit?: number): Promise<ChatMessage[]>;
  syncHistory(groupId: string, limit?: number): Promise<ChatMessage[]>;
  sendMessage(input: SendLiveChatMessageInput): Promise<ChatMessage>;
  flushPending(groupId: string): Promise<ChatMessage[]>;
  retryMessage(groupId: string, clientMessageId: string): Promise<ChatMessage | null>;
  observeMessages(
    groupId: string,
    onMessage: (message: ChatMessage) => void,
  ): ChatWhilePlayingSubscription;
}
