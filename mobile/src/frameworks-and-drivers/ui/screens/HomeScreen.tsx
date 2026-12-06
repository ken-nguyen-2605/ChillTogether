import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { BrandMark } from "../components/BrandMark";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { RoomCodeJoinBar } from "../components/RoomCodeJoinBar";
import { MediaDiscoverySkeleton } from "../components/MediaDiscoverySkeleton";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";
import { useTheme } from "../theme/ThemeProvider";

/**
 * Layer 4 (Frameworks & Drivers): Feed screen supporting unified media discovery
 * (Featured Pick + horizontal Songs & YouTube carousels) and inline invite-code room join.
 */

export interface HomeScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession, initialClockOffsetMs?: number) => void;
  onOpenSearch?: () => void;
}

export function HomeScreen({
  controller,
  onEnteredRoom,
  onOpenSearch,
}: HomeScreenProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const {
    submittedQuery,
    catalog,
    isLoading,
    statusMessage,
    // setStatusMessage, // used by the (commented-out) notifications button
    selectMediaAndStartRoom,
  } = useMediaDiscovery(controller, onEnteredRoom);

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="px-5 pt-2 pb-8 gap-5"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Top App Bar */}
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2.5">
          <BrandMark />
          <Text className="text-[20px] font-bold text-fg tracking-tight">ChillTogether</Text>
        </View>
        <View className="flex-row items-center gap-2">
          {/* Notifications are not implemented yet — restore this button (and `setStatusMessage`
              from useMediaDiscovery above) once there is a notification feed.
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            className="w-10 h-10 rounded-full bg-surface items-center justify-center active:bg-surface-3"
            onPress={() => setStatusMessage("You are all caught up.")}
          >
            <Ionicons name="notifications-outline" size={20} color={theme.fg} />
          </Pressable>
          */}
          {onOpenSearch ? (
            <Pressable
              testID="open-search-button"
              accessibilityRole="button"
              accessibilityLabel="Search"
              className="w-10 h-10 rounded-full bg-surface items-center justify-center active:bg-surface-3"
              onPress={onOpenSearch}
            >
              <Ionicons name="search-outline" size={20} color={theme.fg} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Compact Inline Room Code Bar (own state, so typing does not re-render the feed) */}
      <RoomCodeJoinBar controller={controller} onEnteredRoom={onEnteredRoom} />

      {statusMessage ? (
        <View className="bg-surface-2 rounded-xl px-3.5 py-2.5">
          <Text className="text-fg-soft text-[13px]">{statusMessage}</Text>
        </View>
      ) : null}

      {isLoading ? (
        <MediaDiscoverySkeleton />
      ) : (
        <MediaDiscoverySections
          catalog={catalog}
          isSearchActive={submittedQuery.length > 0}
          onSelectMedia={(media) => {
            void selectMediaAndStartRoom(media);
          }}
        />
      )}
    </ScrollView>
  );
}
