import type { ChatMessage } from '@enterprise/entities';
import type { IChatRepository } from '../repositories/interfaces';
import {
  LoadCachedChatHistoryUseCase,
  type LoadCachedChatHistoryInput,
} from '../usecases/LoadCachedChatHistoryUseCase';

/** UC-09 Interactor: Loads up to 100 cached messages per group for offline/cold start. */
export class LoadCachedChatHistoryInteractor implements LoadCachedChatHistoryUseCase {
  constructor(private readonly chatRepo: IChatRepository) {}

  async execute(input: LoadCachedChatHistoryInput): Promise<ChatMessage[]> {
    // TODO(UC-09): Read latest 100 messages from SQLite and merge newer server deltas.
    return this.chatRepo.loadCachedMessages(input.groupId, input.limit ?? 100);
  }
}
