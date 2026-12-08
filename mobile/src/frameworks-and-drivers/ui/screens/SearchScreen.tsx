import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { MediaDiscoverySkeleton } from "../components/MediaDiscoverySkeleton";
import { SearchBar } from "../components/SearchBar";
import { SearchSuggestionsPanel } from "../components/SearchSuggestionsPanel";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";
import { useSearchSuggestions } from "../hooks/useSearchSuggestions";
import { useTheme } from "../theme/ThemeProvider";

export interface SearchScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession) => void;
  initialQuery?: string;
  submitId?: number;
  focusId?: number;
  onBack?: () => void;
}

type FilterChip = "ALL" | "SONG" | "YOUTUBE";

export function SearchScreen({
  controller,
  onEnteredRoom,
  initialQuery,
  submitId,
  focusId,
  onBack,
}: SearchScreenProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const inputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const [query, setQuery] = useState(initialQuery ?? "");
  const [isSuggesting, setIsSuggesting] = useState(!submitId);
  const [filterType, setFilterType] = useState<FilterChip>("ALL");
  const [prevSubmitId, setPrevSubmitId] = useState<number | undefined>(undefined);
  const [pendingNavSearch, setPendingNavSearch] = useState<{ query: string; id: number } | null>(
    null,
  );

  if (submitId && submitId !== prevSubmitId) {
    setPrevSubmitId(submitId);
    const trimmedIncoming = (initialQuery ?? "").trim();
    setQuery(trimmedIncoming);
    setIsSuggesting(!trimmedIncoming);
    if (trimmedIncoming) {
      setPendingNavSearch({ query: trimmedIncoming, id: submitId });
    }
  }

  const { submittedQuery, catalog, isLoading, statusMessage, runSearch, selectMediaAndStartRoom } =
    useMediaDiscovery(controller, onEnteredRoom, { autoLoadInitialFeed: !submitId });

  const { matchingRecents, liveSuggestions, refreshRecentSearches, removeRecentSearch } =
    useSearchSuggestions(controller, query, isSuggesting);

  const executeSearch = useCallback(
    async (rawQuery: string): Promise<void> => {
      const trimmed = rawQuery.trim();
      setQuery(trimmed);
      setIsSuggesting(false);
      Keyboard.dismiss();
      await runSearch(trimmed);
      await refreshRecentSearches();
    },
    [refreshRecentSearches, runSearch],
  );

  useEffect(() => {
    if (!pendingNavSearch) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      if (!active) {
        return;
      }
      void runSearch(pendingNavSearch.query).then(() => {
        if (active) {
          void refreshRecentSearches();
        }
      });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [pendingNavSearch, refreshRecentSearches, runSearch]);

  // Opened from the Feed header icon: put the cursor straight into the search field.
  useEffect(() => {
    if (!focusId) {
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [focusId]);

  function handleQueryChange(nextText: string): void {
    setQuery(nextText);
    setIsSuggesting(true);
  }

  function handleFillSuggestion(term: string): void {
    setQuery(term);
    setIsSuggesting(true);
    inputRef.current?.focus();
  }

  function handleClear(): void {
    if (query.length > 0) {
      setQuery("");
      setIsSuggesting(true);
      inputRef.current?.focus();
    } else if (isSuggesting && submittedQuery.length > 0) {
      setIsSuggesting(false);
      Keyboard.dismiss();
    } else {
      Keyboard.dismiss();
    }
  }

  const handleClearRecents = useCallback(() => {
    void Promise.all(matchingRecents.map((term) => controller.removeRecentSearch(term)))
      .then(() => refreshRecentSearches())
      .catch(() => {});
  }, [controller, matchingRecents, refreshRecentSearches]);

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-center gap-2">
        {onBack ? (
          <Pressable
            testID="search-back-button"
            accessibilityRole="button"
            accessibilityLabel="Back to Feed"
            className="w-10 h-10 -ml-2 rounded-full items-center justify-center active:bg-surface"
            onPress={() => {
              Keyboard.dismiss();
              onBack();
            }}
          >
            <Ionicons name="arrow-back" size={22} color={theme.fg} />
          </Pressable>
        ) : null}
        <Text className="text-2xl font-bold text-fg">Search</Text>
      </View>

      <SearchBar
        inputRef={inputRef}
        value={query}
        showClear={isSuggesting}
        onChangeText={handleQueryChange}
        onFocus={() => {
          setIsSuggesting(true);
          void refreshRecentSearches();
        }}
        onSubmit={() => {
          void executeSearch(query);
        }}
        onClear={handleClear}
      />

      {isSuggesting ? (
        <SearchSuggestionsPanel
          query={query}
          matchingRecents={matchingRecents}
          liveSuggestions={liveSuggestions}
          onSelectSuggestion={(term) => {
            void executeSearch(term);
          }}
          onFillSuggestion={handleFillSuggestion}
          onRemoveRecent={(term) => {
            void removeRecentSearch(term);
          }}
          onClearRecents={matchingRecents.length > 0 ? handleClearRecents : undefined}
        />
      ) : (
        <>
          <View className="flex-row gap-2">
            {(
              [
                { key: "ALL", label: "All" },
                { key: "SONG", label: "Songs" },
                { key: "YOUTUBE", label: "YouTube" },
              ] as const
            ).map((chip) => {
              const active = filterType === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  className={`h-11 px-4 rounded-full items-center justify-center ${active ? "bg-fg" : "bg-surface"}`}
                  onPress={() => setFilterType(chip.key)}
                >
                  <Text
                    className={`text-[13px] font-semibold ${active ? "text-background" : "text-fg-muted"}`}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {statusMessage ? (
            <View className="bg-surface-2 rounded-xl px-3.5 py-2.5">
              <Text className="text-fg-soft text-[13px]">{statusMessage}</Text>
            </View>
          ) : null}

          {isLoading ? (
            <MediaDiscoverySkeleton filterType={filterType} />
          ) : (
            <MediaDiscoverySections
              catalog={catalog}
              isSearchActive={submittedQuery.length > 0}
              filterType={filterType}
              onSelectMedia={(media) => {
                void selectMediaAndStartRoom(media);
              }}
            />
          )}
        </>
      )}
    </ScrollView>
  );
}
