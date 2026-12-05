import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import type { MediaItem, QueueItem, RoomMode } from "@enterprise/entities";
import { DraggableQueueList } from "./DraggableQueueList";
import { formatDuration } from "./MediaDiscoverySections";
import { QueueSearchSkeleton } from "./MediaDiscoverySkeleton";
import { colors } from "@frameworks/ui/theme/colors";
import { useTheme } from "../theme/ThemeProvider";

/**
 * Layer 4 (Frameworks & Drivers): "Up Next" shared queue drawer for both room modes (songs in
 * Music rooms, YouTube videos in Watch Parties) with live ordered queue display and a
 * search/add workflow (UC-07 / FR-05).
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
  onSearch: (query: string) => Promise<MediaItem[]>;
  onAdd: (media: MediaItem) => Promise<void>;
  onReorderQueue?: (fromIndex: number, toIndex: number) => Promise<void>;
}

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
}: SharedQueueDrawerProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [addingMediaId, setAddingMediaId] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [isDraggingQueue, setIsDraggingQueue] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const copy = QUEUE_COPY[mode];

  // Fetch queueable media whenever the drawer is open on the Add tab (debounced on typing).
  useEffect(() => {
    if (!visible || activeTab !== "ADD") {
      return;
    }

    let cancelled = false;
    const delayMs = searchQuery.trim().length === 0 ? 0 : 220;
    const timer = setTimeout(() => {
      setIsSearching(true);
      setErrorMessage(null);
      void onSearch(searchQuery.trim())
        .then((items) => {
          if (!cancelled) {
            setResults(items);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
            setErrorMessage(`Could not load ${copy.plural} right now.`);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsSearching(false);
          }
        });
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [visible, activeTab, searchQuery, onSearch, copy.plural]);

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

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          className="flex-1 justify-end"
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <Pressable className="flex-1 bg-black/65" onPress={onClose} />

          <View className="bg-surface border-t border-line rounded-t-3xl px-4 pt-2.5 pb-6 max-h-[82%]">
            {/* Drag Handle */}
            <View className="items-center pb-3">
              <View className="w-10 h-1 rounded-full bg-surface-3" />
            </View>

            {/* Header */}
            <View className="flex-row items-center justify-between pb-3">
              <View className="gap-0.5">
                <Text className="text-lg font-bold text-fg">Up Next</Text>
                <Text className="text-xs text-fg-subtle">
                  {queue.length} {queue.length === 1 ? copy.singular : copy.plural}
                  {queue.length > 1 && onReorderQueue ? " · Drag to reorder" : ""}
                </Text>
              </View>
              <Pressable
                className="w-9 h-9 rounded-full bg-surface-2 items-center justify-center"
                hitSlop={8}
                onPress={onClose}
              >
                <Ionicons name="close" size={18} color={theme.fg} />
              </Pressable>
            </View>

            {/* Segmented Tab Switcher */}
            <View className="flex-row bg-surface-2 p-1 rounded-xl border border-line mb-3.5">
              <Pressable
                className={`flex-1 py-2 rounded-lg items-center ${
                  activeTab === "QUEUE" ? "bg-surface-3" : ""
                }`}
                onPress={() => onChangeTab("QUEUE")}
              >
                <Text
                  className={`text-xs font-bold ${
                    activeTab === "QUEUE" ? "text-fg" : "text-fg-muted"
                  }`}
                >
                  Up Next ({queue.length})
                </Text>
              </Pressable>
              <Pressable
                className={`flex-1 py-2 rounded-lg items-center flex-row justify-center gap-1.5 ${
                  activeTab === "ADD" ? "bg-surface-3" : ""
                }`}
                onPress={() => onChangeTab("ADD")}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={14}
                  color={activeTab === "ADD" ? theme.fg : theme.fgMuted}
                />
                <Text
                  className={`text-xs font-bold ${
                    activeTab === "ADD" ? "text-fg" : "text-fg-muted"
                  }`}
                >
                  Add {copy.Singular}
                </Text>
              </Pressable>
            </View>

            {errorMessage ? (
              <View className="mb-3 bg-danger-surface border border-danger-line rounded-xl px-3 py-2">
                <Text className="text-xs text-danger">{errorMessage}</Text>
              </View>
            ) : null}

            {activeTab === "QUEUE" ? (
              <ScrollView
                className="max-h-[380px]"
                contentContainerClassName="pb-2"
                scrollEnabled={!isDraggingQueue}
                showsVerticalScrollIndicator={false}
              >
                {queue.length === 0 ? (
                  <View className="py-8 px-4 items-center gap-2.5 bg-surface-2 rounded-2xl border border-line">
                    <View className="w-11 h-11 rounded-full bg-surface-2 items-center justify-center">
                      <Ionicons name={copy.emptyIcon} size={22} color={theme.fgSubtle} />
                    </View>
                    <Text className="text-sm font-bold text-fg">Nothing queued yet</Text>
                    <Text className="text-xs text-fg-subtle text-center">
                      {copy.Plural} you add play next for everyone in the room.
                    </Text>
                    <Pressable
                      className="mt-1 min-h-[40px] px-4 rounded-xl bg-primary flex-row items-center gap-1.5 active:opacity-90"
                      onPress={() => onChangeTab("ADD")}
                    >
                      <Ionicons name="add" size={16} color={theme.primaryForeground} />
                      <Text className="text-xs font-bold text-primary-foreground">
                        Add a {copy.Singular}
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <DraggableQueueList
                      queue={queue}
                      currentUserId={currentUserId}
                      canReorder={Boolean(onReorderQueue)}
                      onDraggingChange={setIsDraggingQueue}
                      onReorder={(fromIndex, toIndex) => {
                        void handleReorder(fromIndex, toIndex);
                      }}
                    />

                    <Pressable
                      className="mt-3 min-h-[44px] rounded-xl bg-surface-2 border border-line flex-row items-center justify-center gap-1.5"
                      onPress={() => onChangeTab("ADD")}
                    >
                      <Ionicons name="add-circle" size={16} color={colors.primary.DEFAULT} />
                      <Text className="text-xs font-bold text-fg-soft">
                        Add Another {copy.Singular}
                      </Text>
                    </Pressable>
                  </>
                )}
              </ScrollView>
            ) : (
              <View className="gap-3">
                {/* Search Bar */}
                <View className="flex-row items-center bg-surface-2 border border-line rounded-xl px-3 h-[44px] gap-2">
                  <Ionicons name="search" size={16} color={theme.fgSubtle} />
                  <TextInput
                    className="flex-1 h-full py-0 text-[15px] text-fg"
                    style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
                    textAlignVertical="center"
                    placeholder={`Search ${copy.plural} to add to queue...`}
                    placeholderTextColor={theme.fgSubtle}
                    returnKeyType="search"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                  {searchQuery.length > 0 ? (
                    <Pressable hitSlop={8} onPress={() => setSearchQuery("")}>
                      <Ionicons name="close-circle" size={16} color={theme.fgSubtle} />
                    </Pressable>
                  ) : null}
                </View>

                {/* Queueable Results */}
                <ScrollView
                  className="max-h-[340px]"
                  contentContainerClassName="gap-2 pb-2"
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {isSearching ? (
                    <QueueSearchSkeleton />
                  ) : results.length === 0 ? (
                    <View className="py-8 items-center gap-1">
                      <Text className="text-sm font-semibold text-fg">No {copy.plural} found</Text>
                      <Text className="text-xs text-fg-subtle text-center">{copy.onlyHint}</Text>
                    </View>
                  ) : (
                    results.map((item) => {
                      const isAdding = addingMediaId === item.id;
                      const justAdded = recentlyAddedId === item.id;
                      return (
                        <View
                          key={item.id}
                          className="flex-row items-center gap-3 p-2.5 rounded-2xl bg-surface-2 border border-line"
                        >
                          <View className="w-11 h-11 rounded-xl bg-surface-2 overflow-hidden items-center justify-center">
                            {item.thumbnailUrl ? (
                              <Image
                                source={{ uri: item.thumbnailUrl }}
                                className="w-full h-full"
                                resizeMode="cover"
                              />
                            ) : (
                              <Ionicons name={copy.itemIcon} size={18} color={theme.fgSubtle} />
                            )}
                          </View>
                          <View className="flex-1 gap-0.5">
                            <Text className="text-sm font-semibold text-fg" numberOfLines={1}>
                              {item.title}
                            </Text>
                            <Text className="text-[11px] text-fg-subtle">
                              {copy.Singular}
                              {item.durationMs > 0 ? ` · ${formatDuration(item.durationMs)}` : ""}
                            </Text>
                          </View>
                          <Pressable
                            className={`min-h-[38px] px-3 rounded-xl flex-row items-center justify-center gap-1 ${
                              justAdded ? "bg-[#15803D]" : "bg-surface-3"
                            }`}
                            disabled={isAdding}
                            onPress={() => {
                              void handleAddPress(item);
                            }}
                          >
                            {isAdding ? (
                              <ActivityIndicator size="small" color={theme.fg} />
                            ) : (
                              <>
                                <Ionicons
                                  name={justAdded ? "checkmark" : "add"}
                                  size={15}
                                  color={justAdded ? "#FFFFFF" : theme.fg}
                                />
                                <Text
                                  className={`text-xs font-bold ${justAdded ? "text-white" : "text-fg"}`}
                                >
                                  {justAdded ? "Added" : isStageEmpty ? "Play Now" : "Add to Queue"}
                                </Text>
                              </>
                            )}
                          </Pressable>
                        </View>
                      );
                    })
                  )}
                </ScrollView>
              </View>
            )}
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const QUEUE_COPY: Record<
  RoomMode,
  {
    singular: string;
    plural: string;
    Singular: string;
    Plural: string;
    onlyHint: string;
    emptyIcon: React.ComponentProps<typeof Ionicons>["name"];
    itemIcon: React.ComponentProps<typeof Ionicons>["name"];
  }
> = {
  MUSIC: {
    singular: "song",
    plural: "songs",
    Singular: "Song",
    Plural: "Songs",
    onlyHint: "Only audio songs can be queued in a Music room.",
    emptyIcon: "musical-notes-outline",
    itemIcon: "musical-notes",
  },
  YOUTUBE: {
    singular: "video",
    plural: "videos",
    Singular: "Video",
    Plural: "Videos",
    onlyHint: "Only YouTube videos can be queued in a Watch Party.",
    emptyIcon: "logo-youtube",
    itemIcon: "logo-youtube",
  },
};
