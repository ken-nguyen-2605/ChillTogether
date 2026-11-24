import type { MediaItem } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Media discovery repository contract and catalog result.
 */

export interface MediaDiscoveryResult {
  topResult: MediaItem | null;
  songs: MediaItem[];
  youtube: MediaItem[];
}

export interface IMediaRepository {
  searchUnifiedCatalog(query: string): Promise<MediaDiscoveryResult>;
  getSearchSuggestions(query: string): Promise<string[]>;
}
