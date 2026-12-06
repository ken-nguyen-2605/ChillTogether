import { useCallback, useEffect, useMemo, useState } from "react";
import { normalizeForSearch } from "../utils/text-normalize";

/** What the hook needs from the controller (RoomController satisfies it). */
export interface SearchSuggestionSource {
  getSearchSuggestions(query: string): Promise<string[]>;
  getRecentSearches(limit?: number): Promise<string[]>;
  removeRecentSearch(query: string): Promise<void>;
}

interface AutocompleteState {
  query: string;
  items: string[];
}

/**
 * Manages persisted recent searches and debounced YouTube-style typing suggestions
 * without triggering full catalog searches.
 */
export function useSearchSuggestions(
  controller: SearchSuggestionSource,
  query: string,
  enabled: boolean,
) {
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [autocomplete, setAutocomplete] = useState<AutocompleteState>({ query: "", items: [] });

  const refreshRecentSearches = useCallback(async (): Promise<void> => {
    try {
      const items = await controller.getRecentSearches(10);
      setRecentSearches(items);
    } catch {
      // Keep UI responsive if local storage read fails.
    }
  }, [controller]);

  useEffect(() => {
    let active = true;
    controller
      .getRecentSearches(10)
      .then((items) => {
        if (active) {
          setRecentSearches(items);
        }
      })
      .catch(() => {
        // Keep UI responsive if local storage read fails.
      });
    return () => {
      active = false;
    };
  }, [controller]);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!enabled || !trimmedQuery) {
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      controller
        .getSearchSuggestions(trimmedQuery)
        .then((items) => {
          if (active) {
            setAutocomplete({ query: trimmedQuery, items });
          }
        })
        .catch(() => {
          if (active) {
            setAutocomplete({ query: trimmedQuery, items: [] });
          }
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [controller, enabled, trimmedQuery]);

  const removeRecentSearch = useCallback(
    async (term: string): Promise<void> => {
      setRecentSearches((prev) => prev.filter((item) => item.toLowerCase() !== term.toLowerCase()));
      try {
        await controller.removeRecentSearch(term);
      } catch {
        // Optimistic removal already updated UI.
      }
    },
    [controller],
  );

  const matchingRecents = useMemo(() => {
    const normalizedQuery = normalizeForSearch(trimmedQuery);
    if (!normalizedQuery) {
      return recentSearches;
    }
    return recentSearches.filter((item) => normalizeForSearch(item).includes(normalizedQuery));
  }, [recentSearches, trimmedQuery]);

  const liveSuggestions = useMemo(() => {
    if (!enabled || !trimmedQuery) {
      return [];
    }
    const items =
      normalizeForSearch(autocomplete.query) === normalizeForSearch(trimmedQuery)
        ? autocomplete.items
        : [];
    const seen = new Set(matchingRecents.map((item) => item.toLowerCase()));
    return items.filter((item) => !seen.has(item.toLowerCase()));
  }, [autocomplete, enabled, matchingRecents, trimmedQuery]);

  return {
    matchingRecents,
    liveSuggestions,
    refreshRecentSearches,
    removeRecentSearch,
  };
}
