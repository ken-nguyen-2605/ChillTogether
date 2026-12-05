import React from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { MediaItem } from "@enterprise/entities";
import type { MediaDiscoveryResult } from "@application/repositories";
import { useTheme } from "../theme/ThemeProvider";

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
  const { colors: theme } = useTheme();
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
        <Text className="text-[18px] font-bold text-fg">{title}</Text>
        <Text className="text-xs font-medium text-fg-subtle">{countLabel}</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {items.map((item) => (
          <Pressable
            key={item.id}
            className={`${isYoutube ? "w-[220px]" : "w-[144px]"} mr-3.5 active:opacity-85`}
            onPress={() => onSelectMedia(item)}
          >
            <View
              className={`${
                isYoutube ? "h-[124px]" : "h-[144px]"
              } w-full rounded-2xl bg-surface-2 overflow-hidden items-center justify-center`}
            >
              {item.thumbnailUrl ? (
                <Image
                  source={{ uri: item.thumbnailUrl }}
                  className="w-full h-full"
                  resizeMode="cover"
                />
              ) : (
                <Ionicons
                  name={isYoutube ? "logo-youtube" : "musical-notes"}
                  size={28}
                  color={theme.fgFaint}
                />
              )}
              {isYoutube && item.durationMs > 0 ? (
                <View className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75">
                  <Text className="text-[10px] font-semibold text-white">
                    {formatDuration(item.durationMs)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View className="pt-2.5 gap-1">
              <Text className="text-sm font-semibold text-fg leading-[18px]" numberOfLines={2}>
                {item.title}
              </Text>
              <Text className="text-xs text-fg-muted">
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
  const { colors: theme } = useTheme();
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
      <View className="bg-surface rounded-2xl p-5 items-center gap-1.5">
        <Text className="text-fg font-semibold text-sm">No matching media found</Text>
        <Text className="text-fg-muted text-xs text-center">
          Try another song title or YouTube video keyword.
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-6">
      {visibleTopResult ? (
        <View className="gap-2.5">
          <Text className="text-[18px] font-bold text-fg">
            {isSearchActive ? "Top Result" : "Featured Pick"}
          </Text>
          <Pressable
            className="bg-surface rounded-2xl overflow-hidden active:opacity-90"
            onPress={() => onSelectMedia(visibleTopResult)}
          >
            <View className="h-[172px] w-full bg-surface-2 items-center justify-center">
              {visibleTopResult.thumbnailUrl ? (
                <Image
                  source={{ uri: visibleTopResult.thumbnailUrl }}
                  className="w-full h-full"
                  resizeMode="cover"
                />
              ) : (
                <Ionicons
                  name={visibleTopResult.type === "YOUTUBE" ? "logo-youtube" : "musical-notes"}
                  size={36}
                  color={theme.fgFaint}
                />
              )}
              {visibleTopResult.durationMs > 0 ? (
                <View className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/75">
                  <Text className="text-[11px] font-semibold text-white">
                    {formatDuration(visibleTopResult.durationMs)}
                  </Text>
                </View>
              ) : null}
            </View>
            <View className="p-3.5 gap-1">
              <Text className="text-base font-bold text-fg" numberOfLines={2}>
                {visibleTopResult.title}
              </Text>
              <Text className="text-xs text-fg-muted">
                {visibleTopResult.type === "YOUTUBE" ? "YouTube" : "Song"}
                {visibleTopResult.durationMs > 0
                  ? ` · ${formatDuration(visibleTopResult.durationMs)}`
                  : ""}
              </Text>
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
