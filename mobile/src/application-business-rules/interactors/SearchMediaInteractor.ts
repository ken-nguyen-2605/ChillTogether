import type { IMediaRepository, MediaDiscoveryResult } from '../repositories/interfaces';
import { SearchMediaUseCase, type SearchMediaInput } from '../usecases/SearchMediaUseCase';

/** UC-03 Interactor: Queries unified Songs & YouTube catalog for Home discovery. */
export class SearchMediaInteractor implements SearchMediaUseCase {
  constructor(private readonly mediaRepo: IMediaRepository) {}

  async execute(input: SearchMediaInput): Promise<MediaDiscoveryResult> {
    // TODO(UC-03): Add debouncing/empty-query guard and split Top Result vs Songs/YouTube shelves.
    return this.mediaRepo.searchUnifiedCatalog(input.query);
  }
}
