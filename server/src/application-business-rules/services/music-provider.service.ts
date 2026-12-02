import type { MediaItemDto } from '../../types/contracts.js';

/**
 * Layer 2 (Application Business Rules): Pluggable port for external music
 * catalog providers (e.g., Audius REST API v1, SoundCloud, etc.).
 */
export interface IMusicProvider {
  readonly providerName: string;

  /**
   * Search playable audio tracks matching a text query.
   */
  searchSongs(query: string, maxResults?: number): Promise<MediaItemDto[]>;

  /**
   * Fetch trending or suggested playable audio tracks when no query is supplied.
   */
  getTrendingSongs(maxResults?: number): Promise<MediaItemDto[]>;

  /**
   * Optional single-track lookup by media ID for cold starts or direct deep links.
   */
  getSongById?(mediaId: string): Promise<MediaItemDto | null>;
}
