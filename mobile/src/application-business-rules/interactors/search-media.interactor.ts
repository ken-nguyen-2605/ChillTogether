import type {
  IMediaRepository,
  ISearchHistoryRepository,
  MediaDiscoveryResult,
} from "../repositories";
import { SearchMediaUseCase, type SearchMediaInput } from "../usecases/search-media.usecase";

/** UC-03 Interactor: Queries unified Songs & YouTube catalog and records non-empty searches. */
export class SearchMediaInteractor implements SearchMediaUseCase {
  constructor(
    private readonly mediaRepo: IMediaRepository,
    private readonly historyRepo?: ISearchHistoryRepository,
  ) {}

  async execute(input: SearchMediaInput): Promise<MediaDiscoveryResult> {
    const trimmed = input.query.trim();
    if (trimmed.length > 0 && this.historyRepo) {
      try {
        await this.historyRepo.saveRecentSearch(trimmed);
      } catch {
        // History persistence should never block catalog search.
      }
    }
    return this.mediaRepo.searchUnifiedCatalog(trimmed, input.type);
  }
}
