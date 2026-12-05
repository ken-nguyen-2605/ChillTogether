import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { normalizeForSearch } from "../utils/text-normalize";

export interface SearchSuggestionsPanelProps {
  query: string;
  matchingRecents: string[];
  liveSuggestions: string[];
  onSelectSuggestion: (term: string) => void;
  onFillSuggestion: (term: string) => void;
  onClearRecents?: () => void;
}

function HighlightedSuggestionText({
  suggestion,
  query,
}: {
  suggestion: string;
  query: string;
}): React.JSX.Element {
  const nfcSuggestion = suggestion.normalize("NFC");
  const nfcQuery = query.trim().normalize("NFC");
  const normSuggestion = normalizeForSearch(nfcSuggestion);
  const normQuery = normalizeForSearch(nfcQuery);

  if (normQuery && normSuggestion.startsWith(normQuery)) {
    const prefix = nfcSuggestion.slice(0, nfcQuery.length);
    const suffix = nfcSuggestion.slice(nfcQuery.length);
    return (
      <Text className="flex-1 text-sm text-[#A3A3A3]" numberOfLines={1}>
        {prefix}
        <Text className="text-white font-semibold">{suffix}</Text>
      </Text>
    );
  }
  return (
    <Text className="flex-1 text-sm text-white" numberOfLines={1}>
      {nfcSuggestion}
    </Text>
  );
}

/**
 * Shared recent-search and live-autocomplete panel used on both Home and Search screens.
 */
export function SearchSuggestionsPanel({
  query,
  matchingRecents,
  liveSuggestions,
  onSelectSuggestion,
  onFillSuggestion,
  onClearRecents,
}: SearchSuggestionsPanelProps): React.JSX.Element {
  const hasSuggestions = matchingRecents.length > 0 || liveSuggestions.length > 0;

  return (
    <View>
      {hasSuggestions ? (
        <>
          {matchingRecents.length > 0 ? (
            <View className="flex-row items-center justify-between pt-1 pb-2">
              <Text className="text-xs font-semibold text-[#737373]">Recent</Text>
              {onClearRecents ? (
                <Pressable hitSlop={8} onPress={onClearRecents}>
                  <Text className="text-xs font-semibold text-[#A3A3A3]">Clear</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {matchingRecents.map((term) => (
            <View
              key={`recent_${term.toLowerCase()}`}
              className="flex-row items-center py-3 border-b border-[#1A1A1A] gap-3"
            >
              <Pressable
                className="flex-1 flex-row items-center gap-3"
                onPress={() => onSelectSuggestion(term)}
              >
                <Ionicons name="time-outline" size={18} color="#737373" />
                <HighlightedSuggestionText suggestion={term} query={query} />
              </Pressable>
              <Pressable className="p-1" hitSlop={8} onPress={() => onFillSuggestion(term)}>
                <View style={{ transform: [{ rotate: "-45deg" }] }}>
                  <Ionicons name="arrow-up-outline" size={18} color="#737373" />
                </View>
              </Pressable>
            </View>
          ))}

          {liveSuggestions.map((term) => (
            <View
              key={`suggest_${term.toLowerCase()}`}
              className="flex-row items-center py-3 border-b border-[#1A1A1A] gap-3"
            >
              <Pressable
                className="flex-1 flex-row items-center gap-3"
                onPress={() => onSelectSuggestion(term)}
              >
                <Ionicons name="search-outline" size={18} color="#A3A3A3" />
                <HighlightedSuggestionText suggestion={term} query={query} />
              </Pressable>
              <Pressable className="p-1" hitSlop={8} onPress={() => onFillSuggestion(term)}>
                <View style={{ transform: [{ rotate: "-45deg" }] }}>
                  <Ionicons name="arrow-up-outline" size={18} color="#737373" />
                </View>
              </Pressable>
            </View>
          ))}
        </>
      ) : (
        <View className="py-8 items-center gap-1.5">
          <Ionicons name="search-outline" size={24} color="#525252" />
          <Text className="text-white font-semibold text-sm">
            {query.trim().length > 0 ? "Press Search to find media" : "No recent searches yet"}
          </Text>
          <Text className="text-[#737373] text-xs text-center">
            {query.trim().length > 0
              ? `Tap Enter on your keyboard to search for "${query.trim()}".`
              : "Type a song title or YouTube keyword and press Enter."}
          </Text>
        </View>
      )}
    </View>
  );
}
