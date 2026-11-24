import type { ISearchHistoryRepository } from "../repositories";
import {
  RemoveRecentSearchUseCase,
  type RemoveRecentSearchInput,
} from "../usecases/remove-recent-search.usecase";

/** UC-03 Interactor: Deletes a single recent search term from local storage. */
export class RemoveRecentSearchInteractor implements RemoveRecentSearchUseCase {
  constructor(private readonly historyRepo: ISearchHistoryRepository) {}

  async execute(input: RemoveRecentSearchInput): Promise<void> {
    const trimmed = input.query.trim();
    if (!trimmed) {
      return;
    }
    await this.historyRepo.removeRecentSearch(trimmed);
  }
}
