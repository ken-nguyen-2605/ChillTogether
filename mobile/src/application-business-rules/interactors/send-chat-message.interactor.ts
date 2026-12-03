import { MAX_CHAT_MESSAGE_LENGTH, type ChatMessage } from "@enterprise/entities";
import type { IChatRepository } from "../repositories";
import {
  SendChatMessageUseCase,
  type SendChatMessageInput,
} from "../usecases/send-chat-message.usecase";

/** UC-09 Interactor: Sends a live room chat message with idempotent retry support. */
export class SendChatMessageInteractor implements SendChatMessageUseCase {
  constructor(private readonly chatRepo: IChatRepository) {}

  async execute(input: SendChatMessageInput): Promise<ChatMessage> {
    const trimmed = input.content.trim();
    if (!trimmed) {
      throw new Error("Message content cannot be empty.");
    }
    if (trimmed.length > MAX_CHAT_MESSAGE_LENGTH) {
      throw new Error(`Message cannot exceed ${MAX_CHAT_MESSAGE_LENGTH} characters.`);
    }
    return this.chatRepo.sendMessage(input.groupId, trimmed, input.msgType ?? "TEXT");
  }
}
