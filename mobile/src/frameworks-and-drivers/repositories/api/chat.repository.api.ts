import type { ChatMessage, ChatMessageType } from "@enterprise/entities";
import type { IChatRepository } from "@application/repositories";
import { mapMessageDtoToEntity, type RawMessageDto } from "@interface/mappers/dto-mappers";
import { ApiClient } from "../../network/api-client";
import { SocketManager } from "../../network/socket-manager";

/**
 * Layer 4 (Frameworks & Drivers): API + Socket.IO implementation of IChatRepository.
 */
export class ApiChatRepository implements IChatRepository {
  private readonly inMemoryCache = new Map<string, ChatMessage[]>();

  constructor(
    private readonly api: ApiClient,
    private readonly socket: SocketManager,
  ) {}

  async sendMessage(
    groupId: string,
    content: string,
    msgType: ChatMessageType = "TEXT",
  ): Promise<ChatMessage> {
    const clientMessageId = `cm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const dto = await this.api.request<RawMessageDto>(`/api/v1/groups/${groupId}/messages`, {
      method: "POST",
      body: JSON.stringify({
        client_message_id: clientMessageId,
        content,
        msg_type: msgType,
      }),
    });
    const entity = mapMessageDtoToEntity(dto);
    const existing = this.inMemoryCache.get(groupId) ?? [];
    this.inMemoryCache.set(groupId, [...existing, entity].slice(-100));
    this.socket
      .emitWithAck("chat:send", {
        group_id: groupId,
        sender_id: entity.senderId,
        client_message_id: clientMessageId,
        content,
        msg_type: msgType,
      })
      .catch(() => undefined);
    return entity;
  }

  async loadCachedMessages(groupId: string, limit = 100): Promise<ChatMessage[]> {
    const cached = this.inMemoryCache.get(groupId) ?? [];
    return cached.slice(-limit);
  }
}
