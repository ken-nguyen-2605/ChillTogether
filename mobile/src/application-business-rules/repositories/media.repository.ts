import type { MediaItem } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Media discovery repository contract and catalog result.
 */

export interface MediaDiscoveryResult {
  topResult: MediaItem | null;
  songs: MediaItem[];
  youtube: MediaItem[];
}

/** Limits a search to one source, e.g. a Music room never needs (quota-limited) YouTube search. */
export type MediaSearchType = "SONG" | "YOUTUBE";

export interface IMediaRepository {
  searchUnifiedCatalog(query: string, type?: MediaSearchType): Promise<MediaDiscoveryResult>;
  getSearchSuggestions(query: string): Promise<string[]>;
}
