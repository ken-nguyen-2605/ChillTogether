import type { ChatMessage } from "@enterprise/entities";
import { UseCase } from "./usecase";

export interface LoadCachedChatHistoryInput {
  groupId: string;
  limit?: number;
}

/** UC-09: Load recent room chat history from local SQLite cache (up to 100 messages). */
export type LoadCachedChatHistoryUseCase = UseCase<LoadCachedChatHistoryInput, ChatMessage[]>;
