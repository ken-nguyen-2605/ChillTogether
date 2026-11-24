import type { MediaSearchResponse, MediaSuggestionsResponse } from '../../types/contracts.js';
import type { IMediaCatalogRepository } from '../repositories/index.js';

/** UC-03: Unified media catalog search returning Top Result + Songs/YouTube carousels. */
export class SearchMediaUseCase {
  constructor(private readonly mediaRepo: IMediaCatalogRepository) {}

  async execute(input: { query?: string; typeFilter?: string }): Promise<MediaSearchResponse> {
    const rawQuery = (input.query ?? '').trim();
    const query = rawQuery.toLowerCase();
    const typeFilter = (input.typeFilter ?? '').trim().toUpperCase();

    const items = await this.mediaRepo.searchCatalog(rawQuery, typeFilter);
    const songs = items.filter((item) => item.type === 'SONG' || item.type === 'AUDIO');
    const youtube = items.filter((item) => item.type === 'YOUTUBE' || item.type === 'VIDEO');

    const prefixMatch = query
      ? items.find((item) => item.title.toLowerCase().startsWith(query))
      : undefined;
    const topResult = prefixMatch ?? songs[0] ?? youtube[0] ?? null;

    return {
      top_result: topResult,
      songs,
      youtube,
      items,
      next_page: null,
    };
  }
}

/** UC-03: YouTube-style autocomplete suggestions combining catalog + YouTube suggest proxy. */
export class GetMediaSuggestionsUseCase {
  constructor(private readonly mediaRepo: IMediaCatalogRepository) {}

  async execute(input: { query?: string }): Promise<MediaSuggestionsResponse> {
    const rawQuery = (input.query ?? '').trim();
    if (!rawQuery) {
      return { query: '', suggestions: [] };
    }
    const suggestions = await this.mediaRepo.getSuggestions(rawQuery, 8);
    return { query: rawQuery, suggestions };
  }
}
