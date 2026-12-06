import type { MediaDiscoveryResult, MediaSearchType } from "../repositories";
import { UseCase } from "./usecase";

export interface SearchMediaInput {
  query: string;
  /** Search only songs or only YouTube; omitted = both. */
  type?: MediaSearchType;
}

/** UC-03: Search unified catalog (Top Result Hero Card + Songs/YouTube carousels). */
export type SearchMediaUseCase = UseCase<SearchMediaInput, MediaDiscoveryResult>;
