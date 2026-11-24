import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { SearchBar } from "../components/SearchBar";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";
import { useSearchSuggestions } from "../hooks/useSearchSuggestions";

export interface SearchScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession) => void;
  initialQuery?: string;
  submitId?: number;
}

type FilterChip = "ALL" | "SONG" | "YOUTUBE";

function HighlightedSuggestionText({
  suggestion,
  query,
}: {
  suggestion: string;
  query: string;
}): React.JSX.Element {
  const trimmed = query.trim();
  if (trimmed && suggestion.toLowerCase().startsWith(trimmed.toLowerCase())) {
    const prefix = suggestion.slice(0, trimmed.length);
    const suffix = suggestion.slice(trimmed.length);
    return (
      <Text className="flex-1 text-sm text-[#A1A1B5]" numberOfLines={1}>
        {prefix}
        <Text className="text-white font-semibold">{suffix}</Text>
      </Text>
    );
  }
  return (
    <Text className="flex-1 text-sm text-white" numberOfLines={1}>
      {suggestion}
    </Text>
  );
}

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
    setQuery("");
    setIsSuggesting(true);
    inputRef.current?.focus();
  }

  const hasSuggestions = matchingRecents.length > 0 || liveSuggestions.length > 0;

  return (
    <ScrollView
      className="flex-1 bg-[#0B0B12]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text className="text-2xl font-bold text-white">Search</Text>

      <View className="flex-row items-center gap-2.5">
        <View className="flex-1">
          <SearchBar
            inputRef={inputRef}
            value={query}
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
        </View>
        {isSuggesting && submittedQuery.length > 0 ? (
          <Pressable
            className="px-2.5 py-2"
            onPress={() => {
              setIsSuggesting(false);
              Keyboard.dismiss();
            }}
          >
            <Text className="text-xs font-semibold text-[#A78BFA]">Cancel</Text>
          </Pressable>
        ) : null}
      </View>

      {isSuggesting ? (
        <View className="bg-[#13131F] rounded-2xl overflow-hidden border border-[#222234]">
          {hasSuggestions ? (
            <>
              {matchingRecents.map((term) => (
                <View
                  key={`recent_${term.toLowerCase()}`}
                  className="flex-row items-center px-3.5 py-3 border-b border-[#1E1E2E] gap-3"
                >
                  <Pressable
                    className="flex-1 flex-row items-center gap-3"
                    onPress={() => {
                      void executeSearch(term);
                    }}
                  >
                    <Ionicons name="time-outline" size={18} color="#8E8EA8" />
                    <HighlightedSuggestionText suggestion={term} query={query} />
                  </Pressable>
                  <Pressable className="p-1" hitSlop={8} onPress={() => handleFillSuggestion(term)}>
                    <View style={{ transform: [{ rotate: "-45deg" }] }}>
                      <Ionicons name="arrow-up-outline" size={18} color="#8E8EA8" />
                    </View>
                  </Pressable>
                  <Pressable
                    className="p-1"
                    hitSlop={8}
                    onPress={() => {
                      void removeRecentSearch(term);
                    }}
                  >
                    <Ionicons name="close" size={17} color="#6E6E85" />
                  </Pressable>
                </View>
              ))}

              {liveSuggestions.map((term) => (
                <View
                  key={`suggest_${term.toLowerCase()}`}
                  className="flex-row items-center px-3.5 py-3 border-b border-[#1E1E2E] gap-3"
                >
                  <Pressable
                    className="flex-1 flex-row items-center gap-3"
                    onPress={() => {
                      void executeSearch(term);
                    }}
                  >
                    <Ionicons name="search-outline" size={18} color="#8B5CF6" />
                    <HighlightedSuggestionText suggestion={term} query={query} />
                  </Pressable>
                  <Pressable className="p-1" hitSlop={8} onPress={() => handleFillSuggestion(term)}>
                    <View style={{ transform: [{ rotate: "-45deg" }] }}>
                      <Ionicons name="arrow-up-outline" size={18} color="#8E8EA8" />
                    </View>
                  </Pressable>
                </View>
              ))}
            </>
          ) : (
            <View className="p-5 items-center gap-1.5">
              <Ionicons name="search-outline" size={24} color="#6E6E85" />
              <Text className="text-white font-semibold text-sm">
                {query.trim().length > 0 ? "Press Search to find media" : "No recent searches yet"}
              </Text>
              <Text className="text-[#8E8EA8] text-xs text-center">
                {query.trim().length > 0
                  ? `Tap Enter on your keyboard to search for "${query.trim()}".`
                  : "Type a song title or YouTube keyword and press Enter."}
              </Text>
            </View>
          )}
        </View>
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
            <View className="py-2 items-center justify-center">
              <ActivityIndicator size="small" color="#8B5CF6" />
            </View>
          ) : null}

          <MediaDiscoverySections
            catalog={catalog}
            isSearchActive={submittedQuery.length > 0}
            filterType={filterType}
            onSelectMedia={(media) => {
              void selectMediaAndStartRoom(media);
            }}
          />
        </>
      )}
    </ScrollView>
  );
}
