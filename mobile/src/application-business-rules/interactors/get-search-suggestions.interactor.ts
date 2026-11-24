import type { IMediaRepository } from "../repositories";
import {
  GetSearchSuggestionsUseCase,
  type GetSearchSuggestionsInput,
} from "../usecases/get-search-suggestions.usecase";

/** UC-03 Interactor: Returns autocomplete query suggestions without running full catalog search. */
export class GetSearchSuggestionsInteractor implements GetSearchSuggestionsUseCase {
  constructor(private readonly mediaRepo: IMediaRepository) {}

  async execute(input: GetSearchSuggestionsInput): Promise<string[]> {
    const trimmed = input.query.trim();
    if (!trimmed) {
      return [];
    }
    return this.mediaRepo.getSearchSuggestions(trimmed);
  }
}
