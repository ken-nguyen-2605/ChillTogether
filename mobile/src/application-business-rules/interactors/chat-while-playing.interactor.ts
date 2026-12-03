import { MAX_CHAT_MESSAGE_LENGTH, type ChatMessage } from "@enterprise/entities";
import type { IChatRepository } from "../repositories";
import type {
  ChatWhilePlayingSubscription,
  ChatWhilePlayingUseCase,
  SendLiveChatMessageInput,
} from "../usecases/chat-while-playing.usecase";

function createClientMessageId(): string {
  return `cm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * UC-09 Interactor: Coordinates real-time chat while playing media,
 * local SQLite offline caching (latest 100 messages/group), and idempotent
 * client_message_id delivery & reconnect flushing.
 */
export class ChatWhilePlayingInteractor implements ChatWhilePlayingUseCase {
  constructor(private readonly chatRepo: IChatRepository) {}

  async loadCachedHistory(groupId: string, limit = 100): Promise<ChatMessage[]> {
    return this.chatRepo.loadCachedMessages(groupId, limit);
  }

  async syncHistory(groupId: string, limit = 100): Promise<ChatMessage[]> {
    if (this.chatRepo.syncMessages) {
      return this.chatRepo.syncMessages(groupId, limit);
    }
    return this.chatRepo.loadCachedMessages(groupId, limit);
  }

  async sendMessage(input: SendLiveChatMessageInput): Promise<ChatMessage> {
    const trimmed = input.content.trim();
    if (!trimmed) {
      throw new Error("Message content cannot be empty.");
    }
    if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
      throw new Error(`Message cannot exceed ${MAX_CHAT_MESSAGE_LENGTH} characters.`);
    }

    const clientMessageId = input.clientMessageId?.trim() || createClientMessageId();
    return this.chatRepo.sendMessage(input.groupId, trimmed, input.msgType ?? "TEXT", {
      clientMessageId,
      senderId: input.senderId,
      senderName: input.senderName,
      onOptimistic: input.onOptimistic,
    });
  }

  async flushPending(groupId: string): Promise<ChatMessage[]> {
    if (this.chatRepo.flushPendingMessages) {
      return this.chatRepo.flushPendingMessages(groupId);
    }
    return this.chatRepo.loadCachedMessages(groupId, 100);
  }

  async retryMessage(groupId: string, clientMessageId: string): Promise<ChatMessage | null> {
    if (this.chatRepo.retryMessage) {
      return this.chatRepo.retryMessage(groupId, clientMessageId);
    }
    return null;
  }

  observeMessages(
    groupId: string,
    onMessage: (message: ChatMessage) => void,
  ): ChatWhilePlayingSubscription {
    const unsubscribe = this.chatRepo.subscribeMessages
      ? this.chatRepo.subscribeMessages(groupId, onMessage)
      : () => {};
    return { unsubscribe };
  }
}
