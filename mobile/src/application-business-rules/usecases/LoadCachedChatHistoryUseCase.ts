import type { ChatMessage } from '@enterprise/entities';
import { UseCase } from './UseCase';

export interface LoadCachedChatHistoryInput {
  groupId: string;
  limit?: number;
}

/** UC-09: Load recent room chat history from local SQLite cache (up to 100 messages). */
export interface LoadCachedChatHistoryUseCase
  extends UseCase<LoadCachedChatHistoryInput, ChatMessage[]> {}
