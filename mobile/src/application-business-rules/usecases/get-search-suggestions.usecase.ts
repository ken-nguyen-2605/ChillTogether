import { UseCase } from "./usecase";

export interface GetSearchSuggestionsInput {
  query: string;
}

/** UC-03: Fetch YouTube-style autocomplete suggestions for the search input. */
export type GetSearchSuggestionsUseCase = UseCase<GetSearchSuggestionsInput, string[]>;
