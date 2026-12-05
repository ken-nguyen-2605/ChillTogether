import React, { useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { INVITE_CODE_PATTERN, type RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { RoomCodeInput, toRoomCodeDisplay } from "../components/RoomCodeInput";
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

function BrandWaveIcon(): React.JSX.Element {
  return (
    <View className="w-9 h-9 rounded-xl bg-primary items-center justify-center flex-row gap-[3px]">
      <View className="w-[3px] h-2.5 rounded-full bg-white" />
      <View className="w-[3px] h-4 rounded-full bg-white" />
      <View className="w-[3px] h-3 rounded-full bg-white" />
    </View>
  );
}

export function HomeScreen({
  controller,
  onEnteredRoom,
  onOpenSearch,
}: HomeScreenProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [inviteCode, setInviteCode] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const {
    submittedQuery,
    catalog,
    isLoading,
    statusMessage,
    // setStatusMessage, // used by the (commented-out) notifications button
    selectMediaAndStartRoom,
  } = useMediaDiscovery(controller, onEnteredRoom);

  function handleInviteCodeChange(text: string): void {
    // Keep letters (incl. IME-composed ones like "à") exactly as typed so Telex/VNI composition
    // isn't interrupted; only drop spaces/punctuation (e.g. from a pasted "ABC-123").
    setInviteCode(/[^\p{L}\p{N}]/u.test(text) ? text.replace(/[^\p{L}\p{N}]/gu, "") : text);
    if (joinError) {
      setJoinError(null);
    }
  }

  async function handleJoinByCode(): Promise<void> {
    if (isJoining) {
      return;
    }
    const normalized = toRoomCodeDisplay(inviteCode.trim());
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      setJoinError(
        normalized.length < 6
          ? "Room codes are 6 characters."
          : "Room codes only use letters A–Z and numbers 0–9.",
      );
      return;
    }
    setJoinError(null);
    setIsJoining(true);
    try {
      const { session, clockOffsetMs } = await controller.joinRoom(normalized);
      setInviteCode("");
      onEnteredRoom(session, clockOffsetMs);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Room not found or session ended.");
    } finally {
      setIsJoining(false);
    }
  }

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
          <BrandWaveIcon />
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

      {/* Compact Inline Room Code Bar */}
      <View className="gap-2">
        <View className="flex-row items-center gap-2">
          <RoomCodeInput
            testID="invite-code-input"
            value={inviteCode}
            editable={!isJoining}
            onChangeText={handleInviteCodeChange}
            onSubmit={() => {
              if (!inviteCode.trim()) {
                setJoinError(null);
                Keyboard.dismiss();
                return;
              }
              void handleJoinByCode();
            }}
          />
          <Pressable
            testID="join-room-button"
            accessibilityRole="button"
            accessibilityState={{ disabled: isJoining }}
            disabled={isJoining}
            className={`min-w-[72px] h-[44px] px-4 rounded-xl items-center justify-center ${
              isJoining ? "bg-surface-3" : "bg-fg active:opacity-90"
            }`}
            onPress={() => {
              void handleJoinByCode();
            }}
          >
            {isJoining ? (
              <ActivityIndicator size="small" color={theme.fg} />
            ) : (
              <Text className="text-background font-bold text-sm">Join</Text>
            )}
          </Pressable>
        </View>

        {joinError ? (
          <View
            testID="join-room-error"
            className="bg-danger-surface border border-danger-line rounded-xl px-3.5 py-2.5 flex-row items-center gap-2"
          >
            <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
            <Text className="flex-1 text-xs font-medium text-danger">{joinError}</Text>
          </View>
        ) : null}
      </View>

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
