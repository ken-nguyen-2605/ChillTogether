import React, { useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { INVITE_CODE_PATTERN, type RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { MediaDiscoverySkeleton } from "../components/MediaDiscoverySkeleton";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";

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
    <View className="w-9 h-9 rounded-xl bg-[#FF6B4A] items-center justify-center flex-row gap-[3px]">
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
  const [inviteCode, setInviteCode] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const {
    submittedQuery,
    catalog,
    isLoading,
    statusMessage,
    setStatusMessage,
    selectMediaAndStartRoom,
  } = useMediaDiscovery(controller, onEnteredRoom);

  function handleInviteCodeChange(text: string): void {
    const sanitized = text
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase()
      .slice(0, 6);
    setInviteCode(sanitized);
    if (joinError) {
      setJoinError(null);
    }
  }

  async function handleJoinByCode(): Promise<void> {
    if (isJoining) {
      return;
    }
    const normalized = inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      setJoinError("Enter a valid 6-character invite code.");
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
      className="flex-1 bg-[#0A0A0A]"
      contentContainerClassName="px-5 pt-2 pb-8 gap-5"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Top App Bar */}
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2.5">
          <BrandWaveIcon />
          <Text className="text-[20px] font-bold text-white tracking-tight">ChillTogether</Text>
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            className="w-10 h-10 rounded-full bg-[#161616] items-center justify-center active:bg-[#262626]"
            onPress={() => setStatusMessage("You are all caught up.")}
          >
            <Ionicons name="notifications-outline" size={20} color="#FFFFFF" />
          </Pressable>
          {onOpenSearch ? (
            <Pressable
              testID="open-search-button"
              accessibilityRole="button"
              accessibilityLabel="Search"
              className="w-10 h-10 rounded-full bg-[#161616] items-center justify-center active:bg-[#262626]"
              onPress={onOpenSearch}
            >
              <Ionicons name="search-outline" size={20} color="#FFFFFF" />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Compact Inline Room Code Bar */}
      <View className="gap-2">
        <View className="flex-row items-center gap-2">
          <View className="flex-1 flex-row items-center h-[44px] bg-[#161616] rounded-xl px-3 gap-2">
            <Ionicons name="key-outline" size={16} color="#737373" />
            <TextInput
              testID="invite-code-input"
              className="flex-1 h-full py-0 text-white text-sm font-medium tracking-wider"
              style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
              textAlignVertical="center"
              placeholder="Enter 6-char room code"
              placeholderTextColor="#737373"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!isJoining}
              maxLength={6}
              returnKeyType="go"
              value={inviteCode}
              onChangeText={handleInviteCodeChange}
              onSubmitEditing={() => {
                if (!inviteCode.trim()) {
                  setJoinError(null);
                  Keyboard.dismiss();
                  return;
                }
                void handleJoinByCode();
              }}
            />
          </View>
          <Pressable
            testID="join-room-button"
            accessibilityRole="button"
            accessibilityState={{ disabled: isJoining }}
            disabled={isJoining}
            className={`min-w-[72px] h-[44px] px-4 rounded-xl items-center justify-center ${
              isJoining ? "bg-[#262626]" : "bg-white active:opacity-90"
            }`}
            onPress={() => {
              void handleJoinByCode();
            }}
          >
            {isJoining ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text className="text-[#0A0A0A] font-bold text-sm">Join</Text>
            )}
          </Pressable>
        </View>

        {joinError ? (
          <View
            testID="join-room-error"
            className="bg-[#2A1215] border border-[#5C1D24] rounded-xl px-3.5 py-2.5 flex-row items-center gap-2"
          >
            <Ionicons name="alert-circle-outline" size={16} color="#FCA5A5" />
            <Text className="flex-1 text-xs font-medium text-[#FECACA]">{joinError}</Text>
          </View>
        ) : null}
      </View>

      {statusMessage ? (
        <View className="bg-[#1A1A1A] rounded-xl px-3.5 py-2.5">
          <Text className="text-[#E5E5E5] text-[13px]">{statusMessage}</Text>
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
