import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { MediaDiscoverySkeleton } from "../components/MediaDiscoverySkeleton";
import { SearchBar } from "../components/SearchBar";
import { SearchSuggestionsPanel } from "../components/SearchSuggestionsPanel";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";
import { useSearchSuggestions } from "../hooks/useSearchSuggestions";

export interface SearchScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession) => void;
  initialQuery?: string;
  submitId?: number;
}

type FilterChip = "ALL" | "SONG" | "YOUTUBE";

export function SearchScreen({
  controller,
  onEnteredRoom,
  initialQuery,
  submitId,
}: SearchScreenProps): React.JSX.Element {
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

  const { matchingRecents, liveSuggestions, refreshRecentSearches } = useSearchSuggestions(
    controller,
    query,
    isSuggesting,
  );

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

  return (
    <ScrollView
      className="flex-1 bg-[#0B0B12]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text className="text-2xl font-bold text-white">Search</Text>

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
                  className={`px-4 py-2 rounded-full ${active ? "bg-[#7C3AED]" : "bg-[#171724]"}`}
                  onPress={() => setFilterType(chip.key)}
                >
                  <Text
                    className={`text-xs font-semibold ${active ? "text-white" : "text-[#9E9EB8]"}`}
                  >
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {statusMessage ? (
            <View className="bg-[#231D35] rounded-xl px-3.5 py-2.5">
              <Text className="text-[#E9D5FF] text-[13px]">{statusMessage}</Text>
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
