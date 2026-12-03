import { ChatMessage, type ChatMessageType } from "@enterprise/entities";
import type { IChatRepository } from "@application/repositories";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of IChatRepository
 * storing seeded and newly sent room chat messages.
 */
export class MockChatRepository implements IChatRepository {
  private readonly messagesByGroup = new Map<string, ChatMessage[]>();

  constructor(private readonly guestId = "guest_mock_local") {}

  async sendMessage(
    groupId: string,
    content: string,
    msgType: ChatMessageType = "TEXT",
  ): Promise<ChatMessage> {
    const history = this.getOrSeedMessages(groupId);
    const message = new ChatMessage({
      id: `msg_${Date.now()}`,
      clientMessageId: `client_${Date.now()}`,
      groupId,
      senderId: this.guestId,
      content,
      msgType,
      createdAt: new Date().toISOString(),
      syncStatus: "SENT",
    });
    this.messagesByGroup.set(groupId, [...history, message]);
    return message;
  }

  async loadCachedMessages(groupId: string, limit = 50): Promise<ChatMessage[]> {
    const history = this.getOrSeedMessages(groupId);
    return history.slice(-limit);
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
