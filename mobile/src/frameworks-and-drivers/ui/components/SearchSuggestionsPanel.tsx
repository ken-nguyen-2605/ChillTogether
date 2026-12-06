import React, { useRef } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";
import { Ionicons } from "@expo/vector-icons";
import { normalizeForSearch } from "../utils/text-normalize";
import { useTheme } from "../theme/ThemeProvider";

export interface SearchSuggestionsPanelProps {
  query: string;
  matchingRecents: string[];
  liveSuggestions: string[];
  onSelectSuggestion: (term: string) => void;
  onFillSuggestion: (term: string) => void;
  onRemoveRecent?: (term: string) => void;
  onClearRecents?: () => void;
  /** Row background; must be opaque so swiped rows don't show the delete action through. */
  rowBgClassName?: string;
  /** Hint shown when there is no query and no history yet. */
  idleSubtitle?: string;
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
      <Text className="flex-1 text-[15px] text-fg-muted" numberOfLines={1}>
        {prefix}
        <Text className="text-fg font-semibold">{suffix}</Text>
      </Text>
    );
  }
  return (
    <Text className="flex-1 text-[15px] text-fg" numberOfLines={1}>
      {nfcSuggestion}
    </Text>
  );
}

interface SuggestionRowProps {
  term: string;
  rowBgClassName: string;
  query: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  onSelect: (term: string) => void;
  onFill: (term: string) => void;
  onLongPress?: () => void;
}

/** Whole row is the tap target (min 52px tall); the fill arrow gets its own 44px button. */
function SuggestionRow({
  term,
  rowBgClassName,
  query,
  icon,
  onSelect,
  onFill,
  onLongPress,
}: SuggestionRowProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  return (
    <View className={`flex-row items-center border-b border-line ${rowBgClassName}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Search for ${term}`}
        accessibilityHint={onLongPress ? "Long press to remove from history" : undefined}
        className="flex-1 min-h-[52px] flex-row items-center gap-3.5 pl-1 active:bg-surface"
        delayLongPress={400}
        onPress={() => onSelect(term)}
        onLongPress={onLongPress}
      >
        <Ionicons name={icon} size={20} color={theme.fgSubtle} />
        <HighlightedSuggestionText suggestion={term} query={query} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Fill search with ${term}`}
        className="w-11 h-11 items-center justify-center rounded-full active:bg-surface-2"
        onPress={() => onFill(term)}
      >
        <View style={{ transform: [{ rotate: "-45deg" }] }}>
          <Ionicons name="arrow-up-outline" size={20} color={theme.fgSubtle} />
        </View>
      </Pressable>
    </View>
  );
}

function RecentSearchRow({
  term,
  rowBgClassName,
  query,
  onSelect,
  onFill,
  onRemove,
}: {
  term: string;
  rowBgClassName: string;
  query: string;
  onSelect: (term: string) => void;
  onFill: (term: string) => void;
  onRemove?: (term: string) => void;
}): React.JSX.Element {
  const swipeRef = useRef<SwipeableMethods | null>(null);

  const row = (
    <SuggestionRow
      term={term}
      rowBgClassName={rowBgClassName}
      query={query}
      icon="time-outline"
      onSelect={onSelect}
      onFill={onFill}
      onLongPress={
        onRemove
          ? () =>
              Alert.alert(term, "Remove from search history?", [
                { text: "Cancel", style: "cancel" },
                { text: "Remove", style: "destructive", onPress: () => onRemove(term) },
              ])
          : undefined
      }
    />
  );

  if (!onRemove) {
    return row;
  }

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={1.5}
      rightThreshold={40}
      overshootRight={false}
      renderRightActions={() => (
        <Pressable
          testID={`remove-recent-${term}`}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${term} from search history`}
          className="w-[88px] bg-[#DC2626] items-center justify-center gap-0.5 active:opacity-90"
          onPress={() => {
            swipeRef.current?.close();
            onRemove(term);
          }}
        >
          <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
          <Text className="text-xs font-semibold text-white">Delete</Text>
        </Pressable>
      )}
    >
      {row}
    </ReanimatedSwipeable>
  );
}

/**
 * Shared recent-search and live-autocomplete panel. Recent searches can be removed by
 * swiping left (then tapping Delete) or long-pressing the row.
 */
export function SearchSuggestionsPanel({
  query,
  matchingRecents,
  liveSuggestions,
  onSelectSuggestion,
  onFillSuggestion,
  onRemoveRecent,
  onClearRecents,
  rowBgClassName = "bg-background",
  idleSubtitle = "Type a song title or YouTube keyword and press Enter.",
}: SearchSuggestionsPanelProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const hasSuggestions = matchingRecents.length > 0 || liveSuggestions.length > 0;

  return (
    <View>
      {hasSuggestions ? (
        <>
          {matchingRecents.length > 0 ? (
            <View className="flex-row items-center justify-between pb-1">
              <Text className="text-xs font-semibold text-fg-subtle">Recent</Text>
              {onClearRecents ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear recent searches"
                  className="min-h-[36px] px-2 -mr-2 justify-center"
                  hitSlop={6}
                  onPress={onClearRecents}
                >
                  <Text className="text-xs font-semibold text-fg-muted">Clear</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {matchingRecents.map((term) => (
            <RecentSearchRow
              key={`recent_${term.toLowerCase()}`}
              term={term}
              rowBgClassName={rowBgClassName}
              query={query}
              onSelect={onSelectSuggestion}
              onFill={onFillSuggestion}
              onRemove={onRemoveRecent}
            />
          ))}

          {liveSuggestions.map((term) => (
            <SuggestionRow
              key={`suggest_${term.toLowerCase()}`}
              term={term}
              rowBgClassName={rowBgClassName}
              query={query}
              icon="search-outline"
              onSelect={onSelectSuggestion}
              onFill={onFillSuggestion}
            />
          ))}
        </>
      ) : (
        <View className="py-8 items-center gap-1.5">
          <Ionicons name="search-outline" size={24} color={theme.fgFaint} />
          <Text className="text-fg font-semibold text-sm">
            {query.trim().length > 0 ? "Press Search to find media" : "No recent searches yet"}
          </Text>
          <Text className="text-fg-subtle text-xs text-center">
            {query.trim().length > 0
              ? `Tap Enter on your keyboard to search for "${query.trim()}".`
              : idleSubtitle}
          </Text>
        </View>
      )}
    </View>
  );
}
