import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MediaItem, QueueItem, RoomMode } from "@enterprise/entities";
import { DraggableQueueList } from "./DraggableQueueList";
import { formatDuration } from "./MediaDiscoverySections";
import { QueueSearchSkeleton } from "./MediaDiscoverySkeleton";
import { SearchBar } from "./SearchBar";
import { SearchSuggestionsPanel } from "./SearchSuggestionsPanel";
import { segmentStyles } from "./segment-style";
import { useSearchSuggestions, type SearchSuggestionSource } from "../hooks/useSearchSuggestions";
import { useTheme } from "../theme/ThemeProvider";

/**
 * Layer 4 (Frameworks & Drivers): "Up Next" shared queue drawer for both room modes (songs in
 * Music rooms, YouTube videos in Watch Parties) with live ordered queue display and a
 * search/add workflow (UC-07 / FR-05).
 *
 * Search flow: typing only shows free autocomplete suggestions and recent searches; the catalog
 * search (which costs YouTube API quota in a Watch Party) runs once when the user submits a query
 * or taps a suggestion. Results are cached per mode + query while the drawer stays mounted.
 */

export type QueueDrawerTab = "QUEUE" | "ADD";

export interface SharedQueueDrawerProps {
  visible: boolean;
  mode: RoomMode;
  /** Nothing is playing: the next added item starts immediately instead of queueing. */
  isStageEmpty?: boolean;
  activeTab: QueueDrawerTab;
  onChangeTab: (tab: QueueDrawerTab) => void;
  queue: QueueItem[];
  currentUserId: string;
  onClose: () => void;
  /** Full catalog search for this room's mode; "" returns trending items. */
  onSearch: (query: string) => Promise<MediaItem[]>;
  onAdd: (media: MediaItem) => Promise<void>;
  onReorderQueue?: (fromIndex: number, toIndex: number) => Promise<void>;
  /** Autocomplete + recent searches; without it the search box simply submits on Enter. */
  suggestionSource?: SearchSuggestionSource;
}

const RESULT_CACHE_TTL_MS = 5 * 60_000;
/** Space between the status bar and the sheet's top edge. */
const SHEET_TOP_GAP = 16;

/**
 * Both tabs (and the suggestions / results lists) stay mounted and are shown or hidden, so the
 * search text and scroll positions survive switching tabs.
 */
function paneProps(isShown: boolean) {
  return {
    style: [StyleSheet.absoluteFill, isShown ? null : HIDDEN_PANE],
    pointerEvents: isShown ? ("auto" as const) : ("none" as const),
    accessibilityElementsHidden: !isShown,
    importantForAccessibility: isShown ? ("auto" as const) : ("no-hide-descendants" as const),
  };
}

const HIDDEN_PANE = { opacity: 0 };

/** Gesture Handler needs its own root inside a Modal on Android; on iOS the app root covers it. */
const ModalGestureRoot = Platform.OS === "android" ? GestureHandlerRootView : View;

const NO_SUGGESTIONS: SearchSuggestionSource = {
  getSearchSuggestions: async () => [],
  getRecentSearches: async () => [],
  removeRecentSearch: async () => {},
};

export function SharedQueueDrawer({
  visible,
  mode,
  isStageEmpty = false,
  activeTab,
  onChangeTab,
  queue,
  currentUserId,
  onClose,
  onSearch,
  onAdd,
  onReorderQueue,
  suggestionSource,
}: SharedQueueDrawerProps): React.JSX.Element {
  const { colors: theme, scheme } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const inputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const resultCacheRef = useRef(new Map<string, { items: MediaItem[]; expiresAtMs: number }>());
  const [query, setQuery] = useState("");
  // "" means "nothing searched yet": show trending items for this mode.
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [results, setResults] = useState<{ key: string; items: MediaItem[] } | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [addingMediaId, setAddingMediaId] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [isDraggingQueue, setIsDraggingQueue] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previousMode, setPreviousMode] = useState(mode);
  const [previousVisible, setPreviousVisible] = useState(visible);
  const copy = QUEUE_COPY[mode];

  // A new mode means a different catalog: start the Add tab over.
  if (previousMode !== mode) {
    setPreviousMode(mode);
    setQuery("");
    setSubmittedQuery("");
    setIsSuggesting(false);
    setResults(null);
    setErrorMessage(null);
  }

  // Reopening the drawer shows the last results again, not a suggestion list without a keyboard.
  if (previousVisible !== visible) {
    setPreviousVisible(visible);
    if (visible) {
      setIsSuggesting(false);
      setQuery(submittedQuery);
      setErrorMessage(null);
    }
  }

  const { matchingRecents, liveSuggestions, refreshRecentSearches, removeRecentSearch } =
    useSearchSuggestions(suggestionSource ?? NO_SUGGESTIONS, query, isSuggesting);

  const resultKey = `${mode}|${submittedQuery.toLowerCase()}`;

  // Run the catalog search only for submitted queries (never per keystroke).
  useEffect(() => {
    if (!visible || activeTab !== "ADD" || isSuggesting) {
      return;
    }
    if (results?.key === resultKey) {
      return;
    }

    const cached = resultCacheRef.current.get(resultKey);
    let cancelled = false;
    let started = false;
    const timer = setTimeout(() => {
      if (cached && cached.expiresAtMs > Date.now()) {
        setResults({ key: resultKey, items: cached.items });
        return;
      }
      started = true;
      setIsSearching(true);
      setErrorMessage(null);
      void onSearch(submittedQuery)
        .then((items) => {
          // Empty results are not cached: the server returns [] when YouTube times out.
          if (items.length > 0) {
            resultCacheRef.current.set(resultKey, {
              items,
              expiresAtMs: Date.now() + RESULT_CACHE_TTL_MS,
            });
          }
          if (!cancelled) {
            setResults({ key: resultKey, items });
          }
          if (submittedQuery) {
            void refreshRecentSearches();
          }
        })
        .catch(() => {
          // Not cached: submitting the same query again retries.
          if (!cancelled) {
            setResults(null);
            setErrorMessage(`Could not load ${copy.plural} right now.`);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsSearching(false);
          }
        });
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (started) {
        setIsSearching(false);
      }
    };
  }, [
    visible,
    activeTab,
    isSuggesting,
    results?.key,
    resultKey,
    submittedQuery,
    onSearch,
    refreshRecentSearches,
    copy.plural,
  ]);

  const submitSearch = useCallback((rawQuery: string): void => {
    const trimmed = rawQuery.trim().replace(/\s+/g, " ");
    setQuery(trimmed);
    setSubmittedQuery(trimmed);
    setIsSuggesting(false);
    Keyboard.dismiss();
  }, []);

  function handleChangeTab(tab: QueueDrawerTab): void {
    if (isSuggesting) {
      setIsSuggesting(false);
      setQuery(submittedQuery);
      Keyboard.dismiss();
    }
    onChangeTab(tab);
  }

  // Same as the Search screen: the cross clears the text; on an empty box it closes the suggestions.
  function handleClearSearch(): void {
    if (query.length > 0) {
      setQuery("");
      setIsSuggesting(true);
      inputRef.current?.focus();
      return;
    }
    setQuery(submittedQuery);
    setIsSuggesting(false);
    Keyboard.dismiss();
  }

  const handleClearRecents = useCallback(() => {
    void Promise.all(matchingRecents.map((term) => removeRecentSearch(term))).catch(() => {});
  }, [matchingRecents, removeRecentSearch]);

  const queuedMediaIds = useMemo(() => new Set(queue.map((item) => item.mediaId)), [queue]);

  async function handleAddPress(item: MediaItem): Promise<void> {
    if (addingMediaId) {
      return;
    }
    setAddingMediaId(item.id);
    setErrorMessage(null);
    try {
      await onAdd(item);
      setRecentlyAddedId(item.id);
      setTimeout(() => {
        setRecentlyAddedId((prev) => (prev === item.id ? null : prev));
      }, 1500);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Failed to add ${copy.singular} to queue.`,
      );
    } finally {
      setAddingMediaId(null);
    }
  }

  async function handleReorder(fromIndex: number, toIndex: number): Promise<void> {
    if (!onReorderQueue) {
      return;
    }
    setErrorMessage(null);
    try {
      await onReorderQueue(fromIndex, toIndex);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to reorder queue.");
    }
  }

  // Near-full-height sheet whose top edge never moves: the backdrop's minHeight equals the gap it
  // gets without the keyboard, so opening / closing the keyboard only shortens the list area
  // instead of sliding the sheet up and back down.
  const sheetTopGap = insets.top + SHEET_TOP_GAP;
  const sheetHeight = windowHeight - sheetTopGap;
  const resultItems = results?.key === resultKey ? results.items : [];
  const showResultsLoading = isSearching || (results?.key !== resultKey && !errorMessage);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <ModalGestureRoot style={{ flex: 1 }}>
        <KeyboardAvoidingView
          className="flex-1 justify-end"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable
            className="flex-1 bg-black/65"
            style={{ minHeight: sheetTopGap }}
            onPress={onClose}
          />

          <View
            className="bg-surface rounded-t-3xl px-4 pt-2.5 pb-6"
            style={{ height: sheetHeight, flexShrink: 1 }}
          >
            {/* Drag Handle */}
            <View className="items-center pb-3">
              <View className="w-10 h-1 rounded-full bg-surface-3" />
            </View>

            {/* Header */}
            <View className="flex-row items-center justify-between pb-3">
              <View className="flex-1 gap-0.5 pr-3">
                <Text className="text-lg font-bold text-fg">
                  {activeTab === "QUEUE" ? "Up Next" : `Add ${copy.plural}`}
                </Text>
                <Text className="text-xs text-fg-subtle" numberOfLines={1}>
                  {activeTab === "QUEUE"
                    ? `${queue.length} ${queue.length === 1 ? copy.singular : copy.plural}${
                        queue.length > 1 && onReorderQueue ? " · Drag to reorder" : ""
                      }`
                    : isStageEmpty
                      ? `Pick a ${copy.singular} to start playing for everyone.`
                      : `${copy.Plural} you add play next for everyone.`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close"
                className="w-9 h-9 rounded-full bg-surface-2 items-center justify-center"
                hitSlop={8}
                onPress={onClose}
              >
                <Ionicons name="close" size={18} color={theme.fg} />
              </Pressable>
            </View>

            {/* Segmented Tab Switcher */}
            <View className="flex-row bg-surface-2 p-[3px] rounded-[10px] mb-3">
              {(
                [
                  { tab: "QUEUE", label: `Up Next (${queue.length})` },
                  { tab: "ADD", label: `Add ${copy.Singular}` },
                ] as const
              ).map(({ tab, label }) => {
                const selected = activeTab === tab;
                const segment = segmentStyles(selected, scheme, theme);
                return (
                  <Pressable
                    key={tab}
                    testID={`queue-tab-${tab.toLowerCase()}`}
                    accessibilityRole="button"
                    accessibilityLabel={selected ? `${label}, selected` : label}
                    className="flex-1 h-10 rounded-lg items-center justify-center"
                    style={segment.container}
                    onPress={() => handleChangeTab(tab)}
                  >
                    <Text className="text-[14px] font-semibold" style={segment.text}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View className="flex-1">
              {errorMessage ? (
                <View className="mb-3 bg-danger-surface border border-danger-line rounded-xl px-3 py-2">
                  <Text className="text-xs text-danger">{errorMessage}</Text>
                </View>
              ) : null}

              <View className="flex-1">
                <View {...paneProps(activeTab === "QUEUE")}>
                  <ScrollView
                    className="flex-1"
                    contentContainerClassName="pb-2"
                    scrollEnabled={!isDraggingQueue}
                    showsVerticalScrollIndicator={false}
                    bounces={false}
                    overScrollMode="never"
                  >
                    {queue.length === 0 ? (
                      <View className="py-10 px-4 items-center gap-2">
                        <Ionicons name={copy.emptyIcon} size={26} color={theme.fgSubtle} />
                        <Text className="text-sm font-bold text-fg">Nothing queued yet</Text>
                        <Text className="text-xs text-fg-subtle text-center">
                          {copy.Plural} you add play next for everyone in the room.
                        </Text>
                        <Pressable
                          className="mt-2 min-h-[40px] px-4 rounded-xl bg-primary flex-row items-center gap-1.5 active:opacity-90"
                          onPress={() => handleChangeTab("ADD")}
                        >
                          <Ionicons name="search" size={15} color={theme.primaryForeground} />
                          <Text className="text-xs font-bold text-primary-foreground">
                            Search for a {copy.singular}
                          </Text>
                        </Pressable>
                      </View>
                    ) : (
                      <>
                        <DraggableQueueList
                          queue={queue}
                          mode={mode}
                          currentUserId={currentUserId}
                          canReorder={Boolean(onReorderQueue)}
                          onDraggingChange={setIsDraggingQueue}
                          onReorder={(fromIndex, toIndex) => {
                            void handleReorder(fromIndex, toIndex);
                          }}
                        />

                        <Pressable
                          className="mt-3 min-h-[44px] rounded-xl bg-surface-2 flex-row items-center justify-center gap-1.5 active:bg-surface-3"
                          onPress={() => handleChangeTab("ADD")}
                        >
                          <Ionicons name="add" size={16} color={theme.primary} />
                          <Text className="text-xs font-bold text-fg-soft">
                            Add Another {copy.Singular}
                          </Text>
                        </Pressable>
                      </>
                    )}
                  </ScrollView>
                </View>
                <View {...paneProps(activeTab === "ADD")}>
                  <View className="flex-1 gap-2">
                    <SearchBar
                      inputRef={inputRef}
                      testID="queue-search-input"
                      bgClassName="bg-surface-2"
                      placeholder={copy.placeholder}
                      value={query}
                      showClear={isSuggesting}
                      onFocus={() => {
                        setIsSuggesting(true);
                        void refreshRecentSearches();
                      }}
                      onChangeText={(text) => {
                        setQuery(text);
                        setIsSuggesting(true);
                      }}
                      onSubmit={() => submitSearch(query)}
                      onClear={handleClearSearch}
                    />

                    <View className="flex-1">
                      <View {...paneProps(isSuggesting)}>
                        <ScrollView
                          className="flex-1"
                          keyboardShouldPersistTaps="handled"
                          showsVerticalScrollIndicator={false}
                          bounces={false}
                          overScrollMode="never"
                        >
                          <SearchSuggestionsPanel
                            query={query}
                            matchingRecents={matchingRecents}
                            liveSuggestions={liveSuggestions}
                            rowBgClassName="bg-surface"
                            idleSubtitle={copy.idleHint}
                            onSelectSuggestion={submitSearch}
                            onFillSuggestion={(term) => {
                              setQuery(term);
                              inputRef.current?.focus();
                            }}
                            onClearRecents={
                              matchingRecents.length > 0 ? handleClearRecents : undefined
                            }
                          />
                        </ScrollView>
                      </View>
                      <View {...paneProps(!isSuggesting)}>
                        <ScrollView
                          className="flex-1"
                          keyboardShouldPersistTaps="handled"
                          showsVerticalScrollIndicator={false}
                          bounces={false}
                          overScrollMode="never"
                        >
                          <Text
                            className="text-xs font-semibold text-fg-subtle pb-1"
                            numberOfLines={1}
                          >
                            {submittedQuery
                              ? `Results for “${submittedQuery}”`
                              : copy.trendingTitle}
                          </Text>
                          {showResultsLoading ? (
                            <QueueSearchSkeleton />
                          ) : resultItems.length === 0 ? (
                            errorMessage ? null : (
                              <View className="py-8 items-center gap-1">
                                <Text className="text-sm font-semibold text-fg">
                                  No {copy.plural} found
                                </Text>
                                <Text className="text-xs text-fg-subtle text-center">
                                  Try a different title or artist.
                                </Text>
                              </View>
                            )
                          ) : (
                            resultItems.map((item) => (
                              <ResultRow
                                key={item.id}
                                item={item}
                                mode={mode}
                                isAdding={addingMediaId === item.id}
                                justAdded={recentlyAddedId === item.id}
                                isInQueue={queuedMediaIds.has(item.id)}
                                isStageEmpty={isStageEmpty}
                                onAdd={() => {
                                  void handleAddPress(item);
                                }}
                              />
                            ))
                          )}
                        </ScrollView>
                      </View>
                    </View>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
      </ModalGestureRoot>
    </Modal>
  );
}

function ResultRow({
  item,
  mode,
  isAdding,
  justAdded,
  isInQueue,
  isStageEmpty,
  onAdd,
}: {
  item: MediaItem;
  mode: RoomMode;
  isAdding: boolean;
  /** Flashes a check for a moment after adding; the same item can be added again. */
  justAdded: boolean;
  isInQueue: boolean;
  isStageEmpty: boolean;
  onAdd: () => void;
}): React.JSX.Element {
  const { colors: theme } = useTheme();
  const copy = QUEUE_COPY[mode];
  const isVideo = mode === "YOUTUBE";
  const actionLabel = justAdded
    ? `${item.title} added to the queue`
    : isStageEmpty
      ? `Play ${item.title} now`
      : `Add ${item.title} to queue`;

  return (
    <View className="flex-row items-center gap-3 py-2 border-b border-line">
      <View
        className={`${
          isVideo ? "w-[88px] h-[50px]" : "w-12 h-12"
        } rounded-lg bg-surface-2 overflow-hidden items-center justify-center`}
      >
        {item.thumbnailUrl ? (
          <Image source={{ uri: item.thumbnailUrl }} className="w-full h-full" resizeMode="cover" />
        ) : (
          <Ionicons name={copy.itemIcon} size={18} color={theme.fgSubtle} />
        )}
      </View>
      <View className="flex-1 gap-0.5">
        <Text
          className="text-[14px] leading-[19px] font-semibold text-fg"
          numberOfLines={isVideo ? 2 : 1}
        >
          {item.title}
        </Text>
        <Text className="text-xs text-fg-subtle">
          {[
            isInQueue ? "In queue" : null,
            item.durationMs > 0 ? formatDuration(item.durationMs) : null,
          ]
            .filter(Boolean)
            .join(" · ") || copy.Singular}
        </Text>
      </View>
      <Pressable
        testID={`queue-add-${item.id}`}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        disabled={isAdding}
        hitSlop={8}
        className="w-9 h-9 rounded-full items-center justify-center active:opacity-80"
        // Background via style, not a toggled class (see segment-style.ts).
        style={{
          backgroundColor: justAdded
            ? theme.successSurface
            : isStageEmpty
              ? theme.primary
              : theme.surface2,
        }}
        onPress={onAdd}
      >
        {isAdding ? (
          <ActivityIndicator
            size="small"
            color={isStageEmpty ? theme.primaryForeground : theme.fg}
          />
        ) : (
          <Ionicons
            name={justAdded ? "checkmark" : isStageEmpty ? "play" : "add"}
            size={justAdded || isStageEmpty ? 16 : 20}
            color={justAdded ? theme.success : isStageEmpty ? theme.primaryForeground : theme.fg}
            style={isStageEmpty && !justAdded ? { marginLeft: 2 } : undefined}
          />
        )}
      </Pressable>
    </View>
  );
}

const QUEUE_COPY: Record<
  RoomMode,
  {
    singular: string;
    plural: string;
    Singular: string;
    Plural: string;
    placeholder: string;
    trendingTitle: string;
    idleHint: string;
    emptyIcon: React.ComponentProps<typeof Ionicons>["name"];
    itemIcon: React.ComponentProps<typeof Ionicons>["name"];
  }
> = {
  MUSIC: {
    singular: "song",
    plural: "songs",
    Singular: "Song",
    Plural: "Songs",
    placeholder: "Search songs or artists",
    trendingTitle: "Trending songs",
    idleHint: "Type a song or artist, then press Search.",
    emptyIcon: "musical-notes-outline",
    itemIcon: "musical-notes",
  },
  YOUTUBE: {
    singular: "video",
    plural: "videos",
    Singular: "Video",
    Plural: "Videos",
    placeholder: "Search YouTube",
    trendingTitle: "Trending on YouTube",
    idleHint: "Type what you want to watch, then press Search.",
    emptyIcon: "logo-youtube",
    itemIcon: "logo-youtube",
  },
};
