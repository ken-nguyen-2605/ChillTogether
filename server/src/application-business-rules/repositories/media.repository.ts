import type { MediaItemDto } from '../../types/contracts.js';

/**
 * Layer 2 (Application Business Rules): Media catalog + suggestion lookup contract.
 */
export interface IMediaCatalogRepository {
  searchCatalog(query: string, typeFilter?: string): Promise<MediaItemDto[]>;
  getSuggestions(query: string, maxResults?: number): Promise<string[]>;
  findById(mediaId: string): Promise<MediaItemDto | null>;
  registerItems(items: MediaItemDto[]): Promise<void>;
}
