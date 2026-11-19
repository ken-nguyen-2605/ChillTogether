import type { MediaDiscoveryResult } from '../repositories';
import { UseCase } from './usecase';

export interface SearchMediaInput {
  query: string;
}

/** UC-03: Search unified catalog (Top Result Hero Card + Songs/YouTube carousels). */
export interface SearchMediaUseCase
  extends UseCase<SearchMediaInput, MediaDiscoveryResult> {}
