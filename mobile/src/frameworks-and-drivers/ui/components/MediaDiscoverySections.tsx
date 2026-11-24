import React from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { MediaItem } from "@enterprise/entities";
import type { MediaDiscoveryResult } from "@application/repositories";

/**
 * Shared discovery UI components (Top Result Hero Card and Songs / YouTube carousels)
 * used by Feed and Search tabs.
 */

export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export interface MediaDiscoverySectionsProps {
  catalog: MediaDiscoveryResult | null;
  isSearchActive: boolean;
  filterType?: "ALL" | "SONG" | "YOUTUBE";
  onSelectMedia: (media: MediaItem) => void;
}

function MediaCarousel({
  title,
  items,
  variant,
  onSelectMedia,
}: {
  title: string;
  items: MediaItem[];
  variant: "SONG" | "YOUTUBE";
  onSelectMedia: (media: MediaItem) => void;
}): React.JSX.Element | null {
  if (items.length === 0) {
    return null;
  }
  const isYoutube = variant === "YOUTUBE";
  const countLabel = isYoutube
    ? `${items.length} ${items.length === 1 ? "video" : "videos"}`
    : `${items.length} ${items.length === 1 ? "track" : "tracks"}`;

  return (
    <View className="gap-3">
      <View className="flex-row items-baseline justify-between">
        <Text className="text-[18px] font-bold text-white">{title}</Text>
        <Text className="text-xs font-medium text-[#7B7B94]">{countLabel}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {items.map((item) => (
          <Pressable
            key={item.id}
            className={`${isYoutube ? "w-[220px]" : "w-[144px]"} mr-3.5`}
            onPress={() => onSelectMedia(item)}
          >
            <View
              className={`${
                isYoutube ? "h-[124px] bg-[#211A3D]" : "h-[144px] bg-[#261A36]"
              } w-full rounded-2xl overflow-hidden items-center justify-center`}
            >
              {item.thumbnailUrl ? (
                <Image
                  source={{ uri: item.thumbnailUrl }}
                  className="w-full h-full"
                  resizeMode="cover"
                />
              ) : null}
              <View className="absolute inset-0 bg-black/20 items-center justify-center">
                <View className="w-10 h-10 rounded-full bg-black/55 items-center justify-center">
                  <Ionicons name={isYoutube ? "play" : "musical-notes"} size={18} color="#FFFFFF" />
                </View>
              </View>
              <View className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75">
                <Text className="text-[10px] font-semibold text-white">
                  {formatDuration(item.durationMs)}
                </Text>
              </View>
            </View>

            <View className="pt-2.5 gap-1">
              <Text className="text-sm font-semibold text-white leading-[18px]" numberOfLines={2}>
                {item.title}
              </Text>
              <Text className="text-xs text-[#8E8EA8]">
                {isYoutube ? "YouTube" : "Song"} · {formatDuration(item.durationMs)}
              </Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export function MediaDiscoverySections({
  catalog,
  isSearchActive,
  filterType = "ALL",
  onSelectMedia,
}: MediaDiscoverySectionsProps): React.JSX.Element | null {
  if (!catalog) {
    return null;
  }

  const visibleSongs = filterType === "YOUTUBE" ? [] : catalog.songs;
  const visibleYoutube = filterType === "SONG" ? [] : catalog.youtube;
  const visibleTopResult =
    catalog.topResult && (filterType === "ALL" || catalog.topResult.type === filterType)
      ? catalog.topResult
      : (visibleSongs[0] ?? visibleYoutube[0] ?? null);

  const hasResults =
    visibleTopResult !== null || visibleSongs.length > 0 || visibleYoutube.length > 0;

  if (!hasResults) {
    return (
      <View className="bg-[#161624] rounded-2xl p-5 items-center gap-1.5">
        <Text className="text-white font-semibold text-sm">No matching media found</Text>
        <Text className="text-[#8E8EA8] text-xs text-center">
          Try another song title or YouTube video keyword.
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-6">
      {visibleTopResult ? (
        <View className="gap-2.5">
          <View className="flex-row items-center justify-between">
            <Text className="text-[18px] font-bold text-white">
              {isSearchActive ? "Top Result" : "Featured Pick"}
            </Text>
            {isSearchActive ? (
              <Text className="text-[11px] font-semibold text-[#A78BFA]">BEST MATCH</Text>
            ) : null}
          </View>
          <Pressable
            className="bg-[#19152B] rounded-2xl overflow-hidden"
            onPress={() => onSelectMedia(visibleTopResult)}
          >
            <View className="h-[152px] w-full bg-[#241B42]">
              {visibleTopResult.thumbnailUrl ? (
                <Image
                  source={{ uri: visibleTopResult.thumbnailUrl }}
                  className="w-full h-full"
                  resizeMode="cover"
                />
              ) : null}
              <View className="absolute inset-0 bg-black/40 p-4 justify-between">
                <View className="flex-row items-center justify-between">
                  <View className="px-2.5 py-1 rounded-full bg-black/60">
                    <Text className="text-[10px] font-bold text-[#DDD6FE]">
                      {visibleTopResult.type === "YOUTUBE" ? "YOUTUBE VIDEO" : "SONG"}
                    </Text>
                  </View>
                  <View className="px-2 py-0.5 rounded-md bg-black/65">
                    <Text className="text-[11px] font-semibold text-white">
                      {formatDuration(visibleTopResult.durationMs)}
                    </Text>
                  </View>
                </View>

                <View className="flex-row items-end justify-between gap-3">
                  <Text className="flex-1 text-lg font-bold text-white" numberOfLines={2}>
                    {visibleTopResult.title}
                  </Text>
                  <View className="flex-row items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#7C3AED]">
                    <Ionicons name="play" size={14} color="#FFFFFF" />
                    <Text className="text-white text-xs font-bold">Play</Text>
                  </View>
                </View>
              </View>
            </View>
          </Pressable>
        </View>
      ) : null}

      <MediaCarousel
        title="Songs"
        items={visibleSongs}
        variant="SONG"
        onSelectMedia={onSelectMedia}
      />
      <MediaCarousel
        title="YouTube Videos"
        items={visibleYoutube}
        variant="YOUTUBE"
        onSelectMedia={onSelectMedia}
      />
    </View>
  );
}
