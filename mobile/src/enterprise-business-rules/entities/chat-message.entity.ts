/**
 * Layer 1 (Enterprise Business Rules): Chronological group chat message entity.
 */

export type ChatMessageType = "TEXT" | "SYSTEM" | "REACTION";
export type MessageSyncStatus = "PENDING" | "SENT" | "FAILED";
export const MAX_CHAT_MESSAGE_LENGTH = 1000;

export interface ChatMessageProps {
  id: string;
  clientMessageId: string;
  groupId: string;
  senderId: string;
  senderName?: string | null;
  content: string;
  msgType: ChatMessageType;
  createdAt: string;
  syncStatus?: MessageSyncStatus;
}

export class ChatMessage {
  public readonly id: string;
  public readonly clientMessageId: string;
  public readonly groupId: string;
  public readonly senderId: string;
  public readonly senderName: string | null;
  public readonly content: string;
  public readonly msgType: ChatMessageType;
  public readonly createdAt: string;
  public readonly syncStatus: MessageSyncStatus;

  constructor(props: ChatMessageProps) {
    const trimmed = props.content.trim();
    if (!trimmed) {
      throw new Error("ChatMessage content cannot be empty.");
    }
    if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
      throw new Error(`ChatMessage content cannot exceed ${MAX_CHAT_MESSAGE_LENGTH} characters.`);
    }
    this.id = props.id;
    this.clientMessageId = props.clientMessageId;
    this.groupId = props.groupId;
    this.senderId = props.senderId;
    this.senderName = props.senderName?.trim() || null;
    this.content = trimmed;
    this.msgType = props.msgType;
    this.createdAt = props.createdAt;
    this.syncStatus = props.syncStatus ?? "SENT";
  }

  withSyncStatus(syncStatus: MessageSyncStatus): ChatMessage {
    return new ChatMessage({
      id: this.id,
      clientMessageId: this.clientMessageId,
      groupId: this.groupId,
      senderId: this.senderId,
      senderName: this.senderName,
      content: this.content,
      msgType: this.msgType,
      createdAt: this.createdAt,
      syncStatus,
    });
  }

  /**
   * Merges cached, optimistic, and server-confirmed messages chronologically,
   * deduplicating by clientMessageId (and server id) while capping SENT messages
   * to maxSent and preserving all unsent PENDING/FAILED messages.
   */
  static merge(
    existing: readonly ChatMessage[],
    incoming: readonly ChatMessage[],
    maxSent = 100,
  ): ChatMessage[] {
    const byClientId = new Map<string, ChatMessage>();
    const clientIdByServerId = new Map<string, string>();

    const upsert = (msg: ChatMessage) => {
      let key = msg.clientMessageId;
      if (!byClientId.has(key) && msg.syncStatus === "SENT") {
        const existingKeyForId = clientIdByServerId.get(msg.id);
        if (existingKeyForId) {
          key = existingKeyForId;
        }
      }
      const prev = byClientId.get(key);
      if (prev && prev.syncStatus === "SENT" && msg.syncStatus !== "SENT") {
        return;
      }
      byClientId.set(key, msg);
      if (msg.syncStatus === "SENT") {
        clientIdByServerId.set(msg.id, key);
      }
    };

    for (const msg of existing) {
      upsert(msg);
    }
    for (const msg of incoming) {
      upsert(msg);
    }

    const compare = (a: ChatMessage, b: ChatMessage): number => {
      const timeDiff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
      if (Number.isFinite(timeDiff) && timeDiff !== 0) {
        return timeDiff;
      }
      return a.clientMessageId.localeCompare(b.clientMessageId);
    };

    const all = Array.from(byClientId.values()).sort(compare);
    const sent = all.filter((m) => m.syncStatus === "SENT");
    const unsent = all.filter((m) => m.syncStatus !== "SENT");
    const keptSent = maxSent > 0 ? sent.slice(-maxSent) : [];
    return [...keptSent, ...unsent].sort(compare);
  }
}
