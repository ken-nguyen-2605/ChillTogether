/**
 * Layer 2 (Application Business Rules): Local recent-search history repository contract.
 */
export interface ISearchHistoryRepository {
  getRecentSearches(limit?: number): Promise<string[]>;
  saveRecentSearch(query: string): Promise<void>;
  removeRecentSearch(query: string): Promise<void>;
  clearRecentSearches(): Promise<void>;
}
