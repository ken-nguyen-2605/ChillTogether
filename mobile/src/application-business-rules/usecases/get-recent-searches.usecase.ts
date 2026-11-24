import { UseCase } from "./usecase";

export interface GetRecentSearchesInput {
  limit?: number;
}

/** UC-03: Load recent search queries persisted locally on the device. */
export type GetRecentSearchesUseCase = UseCase<GetRecentSearchesInput | void, string[]>;
