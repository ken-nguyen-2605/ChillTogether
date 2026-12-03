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
import type { MediaItem, QueueItem } from "@enterprise/entities";
import { DraggableQueueList } from "./DraggableQueueList";
import { formatDuration } from "./MediaDiscoverySections";
import { QueueSearchSkeleton } from "./MediaDiscoverySkeleton";

/**
 * Layer 4 (Frameworks & Drivers): Music-mode-only "UP NEXT" shared queue drawer
 * with live ordered queue display and song search/add workflow (UC-07 / FR-05).
 */

export type QueueDrawerTab = "QUEUE" | "ADD";

export interface SharedQueueDrawerProps {
  visible: boolean;
  activeTab: QueueDrawerTab;
  onChangeTab: (tab: QueueDrawerTab) => void;
  queue: QueueItem[];
  currentUserId: string;
  onClose: () => void;
  onSearchSongs: (query: string) => Promise<MediaItem[]>;
  onAddSong: (media: MediaItem) => Promise<void>;
  onReorderQueue?: (fromIndex: number, toIndex: number) => Promise<void>;
}

export function SharedQueueDrawer({
  visible,
  activeTab,
  onChangeTab,
  queue,
  currentUserId,
  onClose,
  onSearchSongs,
  onAddSong,
  onReorderQueue,
}: SharedQueueDrawerProps): React.JSX.Element {
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState<MediaItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [addingMediaId, setAddingMediaId] = useState<string | null>(null);
  const [recentlyAddedId, setRecentlyAddedId] = useState<string | null>(null);
  const [isDraggingQueue, setIsDraggingQueue] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Fetch queueable songs whenever the drawer is open on the Add Song tab (debounced on typing).
  useEffect(() => {
    if (!visible || activeTab !== "ADD") {
      return;
    }

    let cancelled = false;
    const delayMs = searchQuery.trim().length === 0 ? 0 : 220;
    const timer = setTimeout(() => {
      setIsSearching(true);
      setErrorMessage(null);
      void onSearchSongs(searchQuery.trim())
        .then((songs) => {
          if (!cancelled) {
            setResults(songs.filter((item) => item.supportsQueue()));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
            setErrorMessage("Could not load songs right now.");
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
  }, [visible, activeTab, searchQuery, onSearchSongs]);

  async function handleAddPress(song: MediaItem): Promise<void> {
    if (addingMediaId) {
      return;
    }
    setAddingMediaId(song.id);
    setErrorMessage(null);
    try {
      await onAddSong(song);
      setRecentlyAddedId(song.id);
      setTimeout(() => {
        setRecentlyAddedId((prev) => (prev === song.id ? null : prev));
      }, 1500);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to add song to queue.");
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

          <View className="bg-[#11111B] border-t border-[#26263A] rounded-t-3xl px-4 pt-2.5 pb-6 max-h-[82%]">
            {/* Drag Handle */}
            <View className="items-center pb-3">
              <View className="w-10 h-1 rounded-full bg-[#35354D]" />
            </View>

            {/* Header */}
            <View className="flex-row items-center justify-between pb-3">
              <View className="gap-0.5">
                <Text className="text-[11px] font-bold tracking-wider text-[#A78BFA] uppercase">
                  UP NEXT · SHARED QUEUE
                </Text>
                <Text className="text-base font-bold text-white">
                  {queue.length} {queue.length === 1 ? "song" : "songs"} queued
                  {queue.length > 1 && onReorderQueue ? " · Drag handle to reorder" : ""}
                </Text>
              </View>
              <Pressable
                className="w-9 h-9 rounded-full bg-[#1C1C2B] items-center justify-center"
                hitSlop={8}
                onPress={onClose}
              >
                <Ionicons name="close" size={18} color="#FFFFFF" />
              </Pressable>
            </View>

            {/* Segmented Tab Switcher */}
            <View className="flex-row bg-[#181826] p-1 rounded-xl border border-[#242436] mb-3.5">
              <Pressable
                className={`flex-1 py-2 rounded-lg items-center ${
                  activeTab === "QUEUE" ? "bg-[#7C3AED]" : ""
                }`}
                onPress={() => onChangeTab("QUEUE")}
              >
                <Text
                  className={`text-xs font-bold ${
                    activeTab === "QUEUE" ? "text-white" : "text-[#9E9EB8]"
                  }`}
                >
                  Up Next ({queue.length})
                </Text>
              </Pressable>
              <Pressable
                className={`flex-1 py-2 rounded-lg items-center flex-row justify-center gap-1.5 ${
                  activeTab === "ADD" ? "bg-[#7C3AED]" : ""
                }`}
                onPress={() => onChangeTab("ADD")}
              >
                <Ionicons
                  name="add-circle-outline"
                  size={14}
                  color={activeTab === "ADD" ? "#FFFFFF" : "#9E9EB8"}
                />
                <Text
                  className={`text-xs font-bold ${
                    activeTab === "ADD" ? "text-white" : "text-[#9E9EB8]"
                  }`}
                >
                  Add Song
                </Text>
              </Pressable>
            </View>

            {errorMessage ? (
              <View className="mb-3 bg-[#3B1722] border border-[#6E253B] rounded-xl px-3 py-2">
                <Text className="text-xs text-[#FCA5A5]">{errorMessage}</Text>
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
                  <View className="py-8 px-4 items-center gap-2.5 bg-[#161624] rounded-2xl border border-[#232336]">
                    <View className="w-11 h-11 rounded-full bg-[#241B42] items-center justify-center">
                      <Ionicons name="musical-notes-outline" size={22} color="#A78BFA" />
                    </View>
                    <Text className="text-sm font-bold text-white">Shared queue is empty</Text>
                    <Text className="text-xs text-[#8E8EA8] text-center">
                      Add songs so everyone in this Music room hears them next in sync.
                    </Text>
                    <Pressable
                      className="mt-1 min-h-[40px] px-4 rounded-xl bg-[#7C3AED] flex-row items-center gap-1.5"
                      onPress={() => onChangeTab("ADD")}
                    >
                      <Ionicons name="add" size={16} color="#FFFFFF" />
                      <Text className="text-xs font-bold text-white">Add to Queue</Text>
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
                      className="mt-3 min-h-[44px] rounded-xl bg-[#221D3A] border border-[#322959] flex-row items-center justify-center gap-1.5"
                      onPress={() => onChangeTab("ADD")}
                    >
                      <Ionicons name="add-circle" size={16} color="#C4B5FD" />
                      <Text className="text-xs font-bold text-[#DDD6FE]">Add Another Song</Text>
                    </Pressable>
                  </>
                )}
              </ScrollView>
            ) : (
              <View className="gap-3">
                {/* Song Search Bar */}
                <View className="flex-row items-center bg-[#181826] border border-[#28283D] rounded-xl px-3 h-[44px] gap-2">
                  <Ionicons name="search" size={16} color="#8E8EA8" />
                  <TextInput
                    className="flex-1 h-full py-0 text-sm text-white"
                    style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
                    textAlignVertical="center"
                    placeholder="Search songs to add to queue..."
                    placeholderTextColor="#6E6E85"
                    returnKeyType="search"
                    value={searchQuery}
                    onChangeText={setSearchQuery}
                  />
                  {searchQuery.length > 0 ? (
                    <Pressable hitSlop={8} onPress={() => setSearchQuery("")}>
                      <Ionicons name="close-circle" size={16} color="#8E8EA8" />
                    </Pressable>
                  ) : null}
                </View>

                {/* Queueable Songs List */}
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
                      <Text className="text-sm font-semibold text-white">No songs found</Text>
                      <Text className="text-xs text-[#8E8EA8] text-center">
                        Only audio songs can be queued in Music mode.
                      </Text>
                    </View>
                  ) : (
                    results.map((song) => {
                      const isAdding = addingMediaId === song.id;
                      const justAdded = recentlyAddedId === song.id;
                      return (
                        <View
                          key={song.id}
                          className="flex-row items-center gap-3 p-2.5 rounded-2xl bg-[#171726] border border-[#242438]"
                        >
                          <View className="w-11 h-11 rounded-xl bg-[#241B42] overflow-hidden items-center justify-center">
                            {song.thumbnailUrl ? (
                              <Image
                                source={{ uri: song.thumbnailUrl }}
                                className="w-full h-full"
                                resizeMode="cover"
                              />
                            ) : (
                              <Ionicons name="musical-notes" size={18} color="#A78BFA" />
                            )}
                          </View>
                          <View className="flex-1 gap-0.5">
                            <Text className="text-sm font-semibold text-white" numberOfLines={1}>
                              {song.title}
                            </Text>
                            <Text className="text-[11px] text-[#8E8EA8]">
                              Song
                              {song.durationMs > 0 ? ` · ${formatDuration(song.durationMs)}` : ""}
                            </Text>
                          </View>
                          <Pressable
                            className={`min-h-[38px] px-3 rounded-xl flex-row items-center justify-center gap-1 ${
                              justAdded ? "bg-[#15803D]" : "bg-[#7C3AED]"
                            }`}
                            disabled={isAdding}
                            onPress={() => {
                              void handleAddPress(song);
                            }}
                          >
                            {isAdding ? (
                              <ActivityIndicator size="small" color="#FFFFFF" />
                            ) : (
                              <>
                                <Ionicons
                                  name={justAdded ? "checkmark" : "add"}
                                  size={15}
                                  color="#FFFFFF"
                                />
                                <Text className="text-xs font-bold text-white">
                                  {justAdded ? "Added" : "Add to Queue"}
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
