import type { ISearchHistoryRepository } from "../repositories";
import {
  GetRecentSearchesUseCase,
  type GetRecentSearchesInput,
} from "../usecases/get-recent-searches.usecase";

/** UC-03 Interactor: Retrieves persisted recent search terms for the Search tab. */
export class GetRecentSearchesInteractor implements GetRecentSearchesUseCase {
  constructor(private readonly historyRepo: ISearchHistoryRepository) {}

  async execute(input?: GetRecentSearchesInput): Promise<string[]> {
    return this.historyRepo.getRecentSearches(input?.limit);
  }
}
