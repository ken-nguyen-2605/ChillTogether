import type {
  IMediaRepository,
  MediaDiscoveryResult,
  MediaSearchType,
} from "@application/repositories";
import { mapMediaDtoToEntity, type RawMediaDto } from "@interface/mappers/dto-mappers";
import { ApiClient } from "../../network/api-client";
import { fetchYoutubeAutocomplete } from "../../network/youtube-suggest";

/**
 * Layer 4 (Frameworks & Drivers): API-backed implementation of IMediaRepository.
 */
export class ApiMediaRepository implements IMediaRepository {
  constructor(private readonly api: ApiClient) {}

  async searchUnifiedCatalog(query: string, type?: MediaSearchType): Promise<MediaDiscoveryResult> {
    const encoded = encodeURIComponent(query.trim());
    const typeParam = type ? `&type=${type}` : "";
    const dto = await this.api.request<{
      top_result: RawMediaDto | null;
      songs: RawMediaDto[];
      youtube: RawMediaDto[];
    }>(`/api/v1/media?query=${encoded}${typeParam}`);

    return {
      topResult: dto.top_result ? mapMediaDtoToEntity(dto.top_result) : null,
      songs: dto.songs.map(mapMediaDtoToEntity),
      youtube: dto.youtube.map(mapMediaDtoToEntity),
    };
  }

  async getSearchSuggestions(query: string): Promise<string[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }

    try {
      const encoded = encodeURIComponent(trimmed);
      const dto = await this.api.request<{ query: string; suggestions: string[] }>(
        `/api/v1/media/suggestions?query=${encoded}`,
      );
      if (Array.isArray(dto.suggestions)) {
        return dto.suggestions;
      }
    } catch {
      // Fall back to direct YouTube autocomplete if backend suggestions are unreachable.
    }
    return fetchYoutubeAutocomplete(trimmed);
  }
}
