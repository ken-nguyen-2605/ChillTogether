import React from "react";
import { Pressable, Text, View } from "react-native";
import type { RoomViewModel } from "@interface/presenters/room.presenter";

/**
 * Layer 4 (Frameworks & Drivers): Synchronized Room screen supporting Music split-view,
 * YouTube Watch Party, and Loading/Empty/Error secondary states.
 */

export interface RoomScreenProps {
  viewModel: RoomViewModel;
  onTogglePlayPause: () => void;
  onSwitchMode: () => void;
  onShareInviteCode: () => void;
  onRetrySync: () => void;
  onLeaveRoom: () => void;
}

export function RoomScreen({
  viewModel,
  onTogglePlayPause,
  onSwitchMode,
  onShareInviteCode,
  onRetrySync,
  onLeaveRoom,
}: RoomScreenProps): React.JSX.Element {
  return (
    <View className="flex-1 bg-[#0F0F14] p-4 gap-3.5">
      <View className="flex-row justify-between items-center flex-wrap gap-2">
        <View>
          <Text className="text-[#A78BFA] text-[11px] font-bold">LIVE SYNC</Text>
          <Text className="text-white text-base font-bold">
            Invite Code: {viewModel.inviteCode}
          </Text>
        </View>
        <View className="flex-row gap-2">
          <Pressable
            className="min-w-[44px] min-h-[44px] px-3 rounded-[10px] bg-[#252536] justify-center items-center"
            onPress={onShareInviteCode}
          >
            <Text className="text-white text-xs font-semibold">Share</Text>
          </Pressable>
          <Pressable
            className="min-w-[44px] min-h-[44px] px-3 rounded-[10px] bg-[#252536] justify-center items-center"
            onPress={onSwitchMode}
          >
            <Text className="text-white text-xs font-semibold">
              {viewModel.mode === "MUSIC" ? "Switch to YouTube" : "Switch to Music"}
            </Text>
          </Pressable>
          <Pressable
            className="min-w-[44px] min-h-[44px] px-3 rounded-[10px] bg-[#252536] justify-center items-center"
            onPress={onLeaveRoom}
          >
            <Text className="text-white text-xs font-semibold">Leave</Text>
          </Pressable>
        </View>
      </View>

      {viewModel.statusBannerText ? (
        <View className="bg-[#3B2F12] rounded-[10px] p-3 flex-row justify-between items-center gap-2.5">
          <Text className="flex-1 text-[#FDE68A] text-[13px]">{viewModel.statusBannerText}</Text>
          {viewModel.isConnectionLost ? (
            <Pressable
              className="min-w-[44px] min-h-[44px] px-3 rounded-lg bg-[#F59E0B] justify-center items-center"
              onPress={onRetrySync}
            >
              <Text className="text-[#111827] font-bold text-xs">Retry Sync</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View className="bg-[#1A1A24] rounded-[14px] p-5 items-center gap-3">
        <Text className="text-white text-lg font-bold text-center">{viewModel.playerTitle}</Text>
        {viewModel.isEmptyRoom ? (
          <Text className="text-[#A1A1B5] text-[13px] text-center">
            What should we play? Pick a Song or Video to Chill Together.
          </Text>
        ) : (
          <Pressable
            className="min-w-[120px] min-h-[44px] px-5 rounded-[10px] bg-[#7C3AED] justify-center items-center"
            onPress={onTogglePlayPause}
          >
            <Text className="text-white font-semibold">Play / Pause</Text>
          </Pressable>
        )}
      </View>

      {viewModel.showSongQueue ? (
        <View className="bg-[#161620] rounded-xl p-3.5 gap-1">
          <Text className="text-white font-semibold text-sm">UP NEXT (Shared Queue)</Text>
          <Text className="text-[#8B8B9E] text-[13px]">
            Add or drag-and-drop songs in Music mode.
          </Text>
        </View>
      ) : null}

      <View className="flex-1 bg-[#161620] rounded-xl p-3.5 gap-1">
        <Text className="text-white font-semibold text-sm">Room Chat</Text>
        <Text className="text-[#8B8B9E] text-[13px]">Real-time messages appear here.</Text>
      </View>
    </View>
  );
}
