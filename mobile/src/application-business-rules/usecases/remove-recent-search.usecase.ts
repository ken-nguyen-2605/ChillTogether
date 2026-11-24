import { UseCase } from "./usecase";

export interface RemoveRecentSearchInput {
  query: string;
}

/** UC-03: Remove a single query from local recent search history. */
export type RemoveRecentSearchUseCase = UseCase<RemoveRecentSearchInput, void>;
