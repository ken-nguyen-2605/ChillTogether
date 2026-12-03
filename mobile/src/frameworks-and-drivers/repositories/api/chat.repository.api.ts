import { ChatMessage, type ChatMessageType } from "@enterprise/entities";
import type { IChatRepository, SendChatMessageOptions } from "@application/repositories";
import { mapMessageDtoToEntity, type RawMessageDto } from "@interface/mappers/dto-mappers";
import { ApiClient, ApiHttpError } from "../../network/api-client";
import { SocketManager } from "../../network/socket-manager";
import { MemoryChatMessageStore, type IChatMessageStore } from "../local/chat-message.store.sqlite";

interface RawMessagesListResponse {
  messages?: RawMessageDto[];
}

function generateClientMessageId(): string {
  return `cm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function isPermanentClientError(err: unknown): boolean {
  return (
    err instanceof ApiHttpError &&
    err.status >= 400 &&
    err.status < 500 &&
    err.status !== 408 &&
    err.status !== 429
  );
}

/**
 * Layer 4 (Frameworks & Drivers): REST + Socket.IO + SQLite-backed implementation of IChatRepository.
 * - Writes via idempotent POST /api/v1/groups/:id/messages (server persists & broadcasts chat:message)
 * - Receives live messages via Socket.IO `chat:message`
 * - Persists latest 100 SENT messages + unsent PENDING/FAILED messages in local SQLite
 */
export class ApiChatRepository implements IChatRepository {
  private readonly flushInFlight = new Map<string, Promise<ChatMessage[]>>();

  constructor(
    private readonly api: ApiClient,
    private readonly socket: SocketManager,
    private readonly store: IChatMessageStore = new MemoryChatMessageStore(),
  ) {}

  async sendMessage(
    groupId: string,
    content: string,
    msgType: ChatMessageType = "TEXT",
    options: SendChatMessageOptions = {},
  ): Promise<ChatMessage> {
    const clientMessageId = options.clientMessageId?.trim() || generateClientMessageId();
    const pendingMessage = new ChatMessage({
      id: `local_${clientMessageId}`,
      clientMessageId,
      groupId,
      senderId: options.senderId ?? "usr_local",
      senderName: options.senderName ?? null,
      content,
      msgType,
      createdAt: new Date().toISOString(),
      syncStatus: "PENDING",
    });

    await this.store.upsertMessage(pendingMessage);
    options.onOptimistic?.(pendingMessage);

    return this.deliverMessage(pendingMessage);
  }

  private async deliverMessage(message: ChatMessage): Promise<ChatMessage> {
    try {
      const dto = await this.api.request<RawMessageDto>(
        `/api/v1/groups/${encodeURIComponent(message.groupId)}/messages`,
        {
          method: "POST",
          body: JSON.stringify({
            client_message_id: message.clientMessageId,
            content: message.content,
            msg_type: message.msgType,
            ...(message.senderName ? { sender_name: message.senderName } : {}),
          }),
        },
      );
      const sent = mapMessageDtoToEntity(dto);
      await this.store.upsertMessage(sent);
      return sent;
    } catch (err) {
      if (isPermanentClientError(err)) {
        const failed =
          (await this.store.updateSyncStatus(message.groupId, message.clientMessageId, "FAILED")) ??
          message.withSyncStatus("FAILED");
        return failed;
      }
      // Network/offline/5xx: leave PENDING in SQLite so reconnect flushes idempotently
      return message.withSyncStatus("PENDING");
    }
  }

  async loadCachedMessages(groupId: string, limit = 100): Promise<ChatMessage[]> {
    return this.store.listMessages(groupId, limit);
  }

  async syncMessages(groupId: string, limit = 100): Promise<ChatMessage[]> {
    try {
      const res = await this.api.request<RawMessagesListResponse>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/messages?limit=${Math.min(100, Math.max(1, Math.floor(limit)))}`,
      );
      const serverMessages = (res.messages ?? []).map(mapMessageDtoToEntity);
      if (serverMessages.length > 0) {
        await this.store.upsertMessages(groupId, serverMessages);
      }
    } catch {
      // Offline: fall back seamlessly to locally cached SQLite messages
    }
    return this.store.listMessages(groupId, limit);
  }

  async flushPendingMessages(groupId: string): Promise<ChatMessage[]> {
    const existing = this.flushInFlight.get(groupId);
    if (existing) {
      return existing;
    }

    const task = (async () => {
      const pending = await this.store.listPendingMessages(groupId);
      for (const msg of pending) {
        const delivered = await this.deliverMessage(msg);
        if (delivered.syncStatus === "PENDING") {
          // Still offline; stop draining remaining queue until next reconnect
          break;
        }
      }
      return this.store.listMessages(groupId, 100);
    })().finally(() => {
      this.flushInFlight.delete(groupId);
    });

    this.flushInFlight.set(groupId, task);
    return task;
  }

  async retryMessage(groupId: string, clientMessageId: string): Promise<ChatMessage | null> {
    const cached = await this.store.findByClientMessageId(groupId, clientMessageId);
    if (!cached) {
      return null;
    }
    if (cached.syncStatus === "SENT") {
      return cached;
    }
    const pending =
      (await this.store.updateSyncStatus(groupId, clientMessageId, "PENDING")) ??
      cached.withSyncStatus("PENDING");
    return this.deliverMessage(pending);
  }

  subscribeMessages(groupId: string, listener: (message: ChatMessage) => void): () => void {
    return this.socket.on<RawMessageDto>("chat:message", (raw) => {
      if (!raw || raw.group_id !== groupId) {
        return;
      }
      let entity: ChatMessage;
      try {
        entity = mapMessageDtoToEntity(raw);
      } catch {
        return;
      }
      void this.store.upsertMessage(entity).catch(() => {});
      listener(entity);
    });
  }
}
