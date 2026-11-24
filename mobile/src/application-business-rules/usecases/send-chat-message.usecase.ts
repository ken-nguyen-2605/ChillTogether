import type { ChatMessage, ChatMessageType } from "@enterprise/entities";
import { UseCase } from "./usecase";

export interface SendChatMessageInput {
  groupId: string;
  content: string;
  msgType?: ChatMessageType;
}

/** UC-09: Send a real-time chat message while media plays in a room. */
export type SendChatMessageUseCase = UseCase<SendChatMessageInput, ChatMessage>;
