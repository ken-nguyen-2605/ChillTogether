import React, { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { MediaItem, RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { formatDuration } from "../components/MediaDiscoverySections";
import { colors } from "@frameworks/ui/theme/colors";
import { useTheme } from "../theme/ThemeProvider";

export interface LibraryScreenProps {
  controller: RoomController;
  recentMedia: MediaItem[];
  onEnteredRoom: (session: RoomSession) => void;
  onClearHistory: () => Promise<void>;
  onBrowseFeed: () => void;
}

function createRoomGroupId(): string {
  return `grp_${Date.now()}`;
}

export function LibraryScreen({
  controller,
  recentMedia,
  onEnteredRoom,
  onClearHistory,
  onBrowseFeed,
}: LibraryScreenProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [startingMediaId, setStartingMediaId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleReplayMedia(media: MediaItem): Promise<void> {
    if (startingMediaId) {
      return;
    }
    setErrorMessage(null);
    setStartingMediaId(media.id);
    try {
      const groupId = createRoomGroupId();
      const session = await controller.playMediaAndCreateRoom(groupId, media);
      onEnteredRoom(session);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not start room for this media.");
    } finally {
      setStartingMediaId(null);
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-end justify-between gap-2">
        <View className="flex-1 gap-1">
          <Text className="text-2xl font-bold text-fg">Library</Text>
          <Text className="text-sm text-fg-muted">
            Your 10 most recently played songs and watch parties.
          </Text>
        </View>
        {recentMedia.length > 0 ? (
          <Pressable
            className="px-2 py-1"
            onPress={() => {
              void onClearHistory();
            }}
          >
            <Text className="text-xs font-semibold text-fg-muted active:text-fg">Clear</Text>
          </Pressable>
        ) : null}
      </View>

      {errorMessage ? (
        <View className="bg-danger-surface border border-danger-line rounded-xl px-3.5 py-2.5">
          <Text className="text-xs text-danger">{errorMessage}</Text>
        </View>
      ) : null}

      {recentMedia.length === 0 ? (
        <View className="bg-surface rounded-2xl p-6 items-center gap-3 mt-2">
          <Ionicons name="albums-outline" size={34} color={theme.fgSubtle} />
          <Text className="text-fg font-semibold text-base">Nothing saved yet</Text>
          <Text className="text-fg-muted text-xs text-center">
            Start a song or YouTube video from Feed to build your history.
          </Text>
          <Pressable className="mt-1 px-5 py-2.5 rounded-xl bg-fg" onPress={onBrowseFeed}>
            <Text className="text-background text-xs font-bold">Browse Media</Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-1">
          {recentMedia.map((item) => {
            const isStarting = startingMediaId === item.id;
            const isYoutube = item.type === "YOUTUBE";
            return (
              <Pressable
                key={item.id}
                disabled={startingMediaId !== null}
                className="flex-row items-center gap-3 py-2 px-1 rounded-xl active:bg-surface"
                onPress={() => {
                  void handleReplayMedia(item);
                }}
              >
                <View className="w-12 h-12 rounded-lg bg-surface-2 overflow-hidden items-center justify-center">
                  {item.thumbnailUrl ? (
                    <Image
                      source={{ uri: item.thumbnailUrl }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />
                  ) : (
                    <Ionicons
                      name={isYoutube ? "logo-youtube" : "musical-notes"}
                      size={20}
                      color={isYoutube ? "#EF4444" : theme.fgSubtle}
                    />
                  )}
                </View>

                <View className="flex-1 gap-0.5">
                  <Text className="text-sm font-semibold text-fg" numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text className="text-xs text-fg-muted">
                    {isYoutube ? "YouTube" : "Song"}
                    {item.durationMs > 0 ? ` · ${formatDuration(item.durationMs)}` : ""}
                  </Text>
                </View>

                <View className="w-8 h-8 items-center justify-center">
                  {isStarting ? (
                    <ActivityIndicator size="small" color={colors.primary.DEFAULT} />
                  ) : (
                    <Ionicons name="ellipsis-horizontal" size={18} color={theme.fgSubtle} />
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}
