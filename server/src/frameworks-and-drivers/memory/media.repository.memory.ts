import type { MediaItemDto } from '../../types/contracts.js';
import { DEFAULT_MEDIA_CATALOG } from '../../enterprise-business-rules/entities/index.js';
import type { IMediaCatalogRepository } from '../../application-business-rules/repositories/index.js';
import type { IMusicProvider } from '../../application-business-rules/services/index.js';
import { NoopMusicProvider } from '../external/audius-music.provider.js';
import { searchMergedMediaCatalog } from '../external/media-catalog-search.js';
import { fetchYoutubeSuggestions } from '../external/youtube-proxy.js';

/**
 * Layer 4 (Frameworks & Drivers): In-memory + pluggable music + YouTube Data API v3 catalog repository.
 */
export class MemoryMediaCatalogRepository implements IMediaCatalogRepository {
  private readonly registryById = new Map<string, MediaItemDto>(
    DEFAULT_MEDIA_CATALOG.map((item) => [item.id, item]),
  );

  constructor(
    private readonly youtubeApiKey: string,
    private readonly musicProvider: IMusicProvider = new NoopMusicProvider(),
  ) {}

  async searchCatalog(query: string, typeFilter?: string): Promise<MediaItemDto[]> {
    const { items, fetchedItems } = await searchMergedMediaCatalog({
      query,
      typeFilter,
      youtubeApiKey: this.youtubeApiKey,
      musicProvider: this.musicProvider,
    });

    if (fetchedItems.length > 0) {
      await this.registerItems(fetchedItems);
    }

    return items;
  }

  async getSuggestions(query: string, maxResults = 8): Promise<string[]> {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return [];
    }

    const localSuggestions = DEFAULT_MEDIA_CATALOG.filter((item) =>
      item.title.toLowerCase().includes(normalized),
    ).map((item) => item.title);

    const remoteSuggestions = await fetchYoutubeSuggestions(query, maxResults);
    const seen = new Set<string>();
    const merged: string[] = [];

    for (const candidate of [...remoteSuggestions, ...localSuggestions]) {
      const key = candidate.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        merged.push(candidate.trim());
      }
      if (merged.length >= maxResults) {
        break;
      }
    }

    return merged;
  }

  async findById(mediaId: string): Promise<MediaItemDto | null> {
    const cached = this.registryById.get(mediaId);
    if (cached) {
      return cached;
    }

    if (this.musicProvider.getSongById) {
      const fetched = await this.musicProvider.getSongById(mediaId);
      if (fetched) {
        await this.registerItems([fetched]);
        return fetched;
      }
    }

    return null;
  }

  async registerItems(items: MediaItemDto[]): Promise<void> {
    for (const item of items) {
      this.registryById.set(item.id, item);
    }
  }
}
