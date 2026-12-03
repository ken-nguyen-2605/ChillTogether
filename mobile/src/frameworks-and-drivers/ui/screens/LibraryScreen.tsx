import React, { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { MediaItem, RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { formatDuration } from "../components/MediaDiscoverySections";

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
      className="flex-1 bg-[#0B0B12]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-end justify-between gap-2">
        <View className="flex-1 gap-1">
          <Text className="text-2xl font-bold text-white">Library</Text>
          <Text className="text-sm text-[#8E8EA8]">
            Your 10 most recently played songs and watch parties.
          </Text>
        </View>
        {recentMedia.length > 0 ? (
          <Pressable
            className="px-3 py-1.5 rounded-lg bg-[#161624] border border-[#242436]"
            onPress={() => {
              void onClearHistory();
            }}
          >
            <Text className="text-xs font-semibold text-[#9E9EB8]">Clear</Text>
          </Pressable>
        ) : null}
      </View>

      {errorMessage ? (
        <View className="bg-[#2D141C] border border-[#7F1D1D] rounded-xl px-3.5 py-2.5">
          <Text className="text-xs text-[#FECACA]">{errorMessage}</Text>
        </View>
      ) : null}

      {recentMedia.length === 0 ? (
        <View className="bg-[#161624] rounded-2xl p-6 items-center gap-3 mt-2">
          <Ionicons name="albums-outline" size={34} color="#8B5CF6" />
          <Text className="text-white font-semibold text-base">Nothing saved yet</Text>
          <Text className="text-[#8E8EA8] text-xs text-center">
            Start a song or YouTube video from Feed to build your history.
          </Text>
          <Pressable className="mt-1 px-5 py-2.5 rounded-xl bg-[#7C3AED]" onPress={onBrowseFeed}>
            <Text className="text-white text-xs font-bold">Browse Media</Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-2.5">
          {recentMedia.map((item) => {
            const isStarting = startingMediaId === item.id;
            const isYoutube = item.type === "YOUTUBE";
            return (
              <Pressable
                key={item.id}
                disabled={startingMediaId !== null}
                className="flex-row items-center gap-3 p-3 rounded-2xl bg-[#161624] border border-[#242436] active:bg-[#1E1C33]"
                onPress={() => {
                  void handleReplayMedia(item);
                }}
              >
                <View className="w-14 h-14 rounded-xl bg-[#241B42] overflow-hidden items-center justify-center">
                  {item.thumbnailUrl ? (
                    <Image
                      source={{ uri: item.thumbnailUrl }}
                      className="w-full h-full"
                      resizeMode="cover"
                    />
                  ) : (
                    <Ionicons
                      name={isYoutube ? "logo-youtube" : "musical-notes"}
                      size={22}
                      color={isYoutube ? "#F87171" : "#A78BFA"}
                    />
                  )}
                </View>

                <View className="flex-1 gap-1">
                  <Text className="text-sm font-semibold text-white" numberOfLines={1}>
                    {item.title}
                  </Text>
                  <View className="flex-row items-center gap-2">
                    <View
                      className={`px-2 py-0.5 rounded-full ${
                        isYoutube ? "bg-[#311722]" : "bg-[#231B3E]"
                      }`}
                    >
                      <Text
                        className={`text-[10px] font-bold uppercase ${
                          isYoutube ? "text-[#FCA5A5]" : "text-[#C4B5FD]"
                        }`}
                      >
                        {isYoutube ? "YouTube" : "Song"}
                      </Text>
                    </View>
                    {item.durationMs > 0 ? (
                      <Text className="text-xs text-[#8E8EA8]">
                        {formatDuration(item.durationMs)}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <View className="w-9 h-9 rounded-full bg-[#261C45] items-center justify-center">
                  {isStarting ? (
                    <ActivityIndicator size="small" color="#A78BFA" />
                  ) : (
                    <Ionicons name="play" size={16} color="#DDD6FE" />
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
