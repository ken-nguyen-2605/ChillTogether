import React, { useState } from "react";
import { ActivityIndicator, Keyboard, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { INVITE_CODE_PATTERN, type RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { RoomCodeInput, toRoomCodeDisplay } from "./RoomCodeInput";
import { useTheme } from "../theme/ThemeProvider";

/**
 * Layer 4 (Frameworks & Drivers): Feed's inline "enter room code + Join" bar.
 *
 * Owns the typed code itself: keeping it in HomeScreen re-rendered the whole feed (carousels,
 * images) on every keystroke, which made the letters appear late on Android.
 */

export interface RoomCodeJoinBarProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession, initialClockOffsetMs?: number) => void;
}

export function RoomCodeJoinBar({
  controller,
  onEnteredRoom,
}: RoomCodeJoinBarProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [inviteCode, setInviteCode] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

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
  );
}
