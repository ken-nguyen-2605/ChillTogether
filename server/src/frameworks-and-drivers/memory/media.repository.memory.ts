import type { MediaItemDto } from '../../types/contracts.js';
import { DEFAULT_MEDIA_CATALOG } from '../../enterprise-business-rules/entities/index.js';
import type { IMediaCatalogRepository } from '../../application-business-rules/repositories/index.js';
import { fetchYoutubeSuggestions, searchYoutubeVideos } from '../external/youtube-proxy.js';

/**
 * Layer 4 (Frameworks & Drivers): In-memory + YouTube Data API v3 catalog repository.
 */
export class MemoryMediaCatalogRepository implements IMediaCatalogRepository {
  private readonly registryById = new Map<string, MediaItemDto>(
    DEFAULT_MEDIA_CATALOG.map((item) => [item.id, item]),
  );

  constructor(private readonly youtubeApiKey: string) {}

  async searchCatalog(query: string, typeFilter?: string): Promise<MediaItemDto[]> {
    const rawQuery = query.trim();
    const normalized = rawQuery.toLowerCase();
    const filterType = (typeFilter ?? '').trim().toUpperCase();

    const localFiltered = DEFAULT_MEDIA_CATALOG.filter((item) => {
      const matchesQuery = !normalized || item.title.toLowerCase().includes(normalized);
      const matchesType = !filterType || item.type === filterType;
      return matchesQuery && matchesType;
    });

    const songs = localFiltered.filter((item) => item.type === 'SONG' || item.type === 'AUDIO');
    const localYoutube = localFiltered.filter(
      (item) => item.type === 'YOUTUBE' || item.type === 'VIDEO',
    );

    let liveYoutube: MediaItemDto[] = [];
    if (rawQuery && this.youtubeApiKey && filterType !== 'SONG' && filterType !== 'AUDIO') {
      liveYoutube = await searchYoutubeVideos(rawQuery, this.youtubeApiKey);
      await this.registerItems(liveYoutube);
    }

    const seenIds = new Set(liveYoutube.map((item) => item.id));
    const youtube = [...liveYoutube, ...localYoutube.filter((item) => !seenIds.has(item.id))];
    return [...songs, ...youtube];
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
    return this.registryById.get(mediaId) ?? null;
  }

  async registerItems(items: MediaItemDto[]): Promise<void> {
    for (const item of items) {
      this.registryById.set(item.id, item);
    }
  }
}
