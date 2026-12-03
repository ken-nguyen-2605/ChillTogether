import { ChatMessage, type ChatMessageType } from "@enterprise/entities";
import type { IChatRepository, SendChatMessageOptions } from "@application/repositories";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of IChatRepository
 * storing seeded and newly sent room chat messages.
 */
export class MockChatRepository implements IChatRepository {
  private readonly messagesByGroup = new Map<string, ChatMessage[]>();
  private readonly listeners = new Map<string, Set<(message: ChatMessage) => void>>();

  constructor(private readonly guestId = "guest_mock_local") {}

  async sendMessage(
    groupId: string,
    content: string,
    msgType: ChatMessageType = "TEXT",
    options: SendChatMessageOptions = {},
  ): Promise<ChatMessage> {
    const history = this.getOrSeedMessages(groupId);
    const clientMessageId =
      options.clientMessageId?.trim() ||
      `client_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const existing = history.find((m) => m.clientMessageId === clientMessageId);
    if (existing) {
      return existing;
    }

    const message = new ChatMessage({
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      clientMessageId,
      groupId,
      senderId: options.senderId ?? this.guestId,
      senderName: options.senderName ?? "You",
      content,
      msgType,
      createdAt: new Date().toISOString(),
      syncStatus: "SENT",
    });
    const next = ChatMessage.merge(history, [message], 100);
    this.messagesByGroup.set(groupId, next);
    const subs = this.listeners.get(groupId);
    if (subs) {
      for (const listener of subs) {
        listener(message);
      }
    }
    return message;
  }

  async loadCachedMessages(groupId: string, limit = 100): Promise<ChatMessage[]> {
    const history = this.getOrSeedMessages(groupId);
    return history.slice(-limit);
  }

  async syncMessages(groupId: string, limit = 100): Promise<ChatMessage[]> {
    return this.loadCachedMessages(groupId, limit);
  }

  async flushPendingMessages(groupId: string): Promise<ChatMessage[]> {
    return this.loadCachedMessages(groupId, 100);
  }

  async retryMessage(groupId: string, clientMessageId: string): Promise<ChatMessage | null> {
    const history = this.getOrSeedMessages(groupId);
    return history.find((m) => m.clientMessageId === clientMessageId) ?? null;
  }

  subscribeMessages(groupId: string, listener: (message: ChatMessage) => void): () => void {
    let set = this.listeners.get(groupId);
    if (!set) {
      set = new Set();
      this.listeners.set(groupId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.listeners.delete(groupId);
      }
    };
  }

  private getOrSeedMessages(groupId: string): ChatMessage[] {
    const existing = this.messagesByGroup.get(groupId);
    if (existing) {
      return existing;
    }
    const now = Date.now();
    const seeded = [
      new ChatMessage({
        id: "msg_seed_1",
        clientMessageId: "client_seed_1",
        groupId,
        senderId: "system",
        senderName: "System",
        content: "Welcome to the ChillTogether mock room!",
        msgType: "SYSTEM",
        createdAt: new Date(now - 60_000).toISOString(),
        syncStatus: "SENT",
      }),
      new ChatMessage({
        id: "msg_seed_2",
        clientMessageId: "client_seed_2",
        groupId,
        senderId: "user_mock_2",
        senderName: "Minh",
        content: "This track sounds super chill.",
        msgType: "TEXT",
        createdAt: new Date(now - 30_000).toISOString(),
        syncStatus: "SENT",
      }),
    ];
    this.messagesByGroup.set(groupId, seeded);
    return seeded;
  }
}
