import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { SearchBar } from "../components/SearchBar";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";

/**
 * Layer 4 (Frameworks & Drivers): Feed screen supporting unified media discovery
 * (Top Result Hero Card + horizontal Songs & YouTube carousels) and invite-code room join.
 * Typing in the search bar does not search on Home; pressing Enter navigates to Search.
 */

export interface HomeScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession) => void;
  onSubmitSearch: (query: string) => void;
}

function BrandWaveIcon(): React.JSX.Element {
  return (
    <View className="w-9 h-9 rounded-xl bg-[#7C3AED] items-center justify-center flex-row gap-[3px]">
      <View className="w-[3px] h-2.5 rounded-full bg-white" />
      <View className="w-[3px] h-4 rounded-full bg-white" />
      <View className="w-[3px] h-3 rounded-full bg-white" />
    </View>
  );
}

export function HomeScreen({
  controller,
  onEnteredRoom,
  onSubmitSearch,
}: HomeScreenProps): React.JSX.Element {
  const [searchInput, setSearchInput] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const {
    submittedQuery,
    catalog,
    isLoading,
    setIsLoading,
    statusMessage,
    setStatusMessage,
    selectMediaAndStartRoom,
  } = useMediaDiscovery(controller, onEnteredRoom);

  function handleSearchSubmit(): void {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      return;
    }
    setSearchInput("");
    onSubmitSearch(trimmed);
  }

  async function handleJoinByCode(): Promise<void> {
    if (!inviteCode.trim()) {
      setStatusMessage("Enter a 6-character invite code to join.");
      return;
    }
    setIsLoading(true);
    try {
      const session = await controller.joinRoom(inviteCode);
      setStatusMessage(null);
      onEnteredRoom(session);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Room not found or session ended.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <ScrollView
      className="flex-1 bg-[#0B0B12]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-5"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Top App Bar */}
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2.5">
          <BrandWaveIcon />
          <Text className="text-[20px] font-bold text-white tracking-tight">ChillTogether</Text>
        </View>
        <Pressable
          className="w-10 h-10 rounded-full bg-[#171724] items-center justify-center"
          onPress={() => setStatusMessage("You are all caught up.")}
        >
          <Ionicons name="notifications-outline" size={20} color="#FFFFFF" />
          <View className="w-2 h-2 rounded-full bg-[#8B5CF6] absolute top-2 right-2" />
        </Pressable>
      </View>

      {/* Hero Headline */}
      <View className="gap-1.5 pt-1">
        <Text className="text-[11px] font-bold tracking-[1.4px] text-[#A78BFA] uppercase">
          LISTEN & WATCH IN SYNC
        </Text>
        <Text className="text-[31px] leading-[36px] font-extrabold text-white">
          {"What's the vibe\ntonight?"}
        </Text>
      </View>

      {/* Search Input (navigates to Search tab on Enter/Submit) */}
      <SearchBar
        value={searchInput}
        onChangeText={setSearchInput}
        onSubmit={handleSearchSubmit}
        onClear={() => setSearchInput("")}
      />

      {/* Join With Invite Code Card */}
      <View className="bg-[#161624] border border-[#242436] rounded-2xl p-4 gap-3">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-1.5">
            <Ionicons name="key-outline" size={14} color="#A78BFA" />
            <Text className="text-[11px] font-bold tracking-[1.2px] text-[#A78BFA] uppercase">
              JOIN WITH CODE
            </Text>
          </View>
          <Text className="text-[11px] text-[#787890]">6-char Room Code</Text>
        </View>
        <View className="flex-row items-center gap-2.5">
          <TextInput
            className="flex-1 min-h-[46px] bg-[#0D0D15] border border-[#252538] text-white rounded-xl px-3.5 text-sm font-medium tracking-wider"
            placeholder="e.g. CHILL1"
            placeholderTextColor="#66667D"
            autoCapitalize="characters"
            maxLength={6}
            returnKeyType="go"
            value={inviteCode}
            onChangeText={setInviteCode}
            onSubmitEditing={() => {
              void handleJoinByCode();
            }}
          />
          <Pressable
            className="min-w-[84px] min-h-[46px] px-4 rounded-xl bg-[#7C3AED] flex-row justify-center items-center gap-1.5"
            onPress={() => {
              void handleJoinByCode();
            }}
          >
            <Text className="text-white font-bold text-sm">Join</Text>
            <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {statusMessage ? (
        <View className="bg-[#231D35] rounded-xl px-3.5 py-2.5">
          <Text className="text-[#E9D5FF] text-[13px]">{statusMessage}</Text>
        </View>
      ) : null}

      {isLoading ? (
        <View className="py-2 items-center justify-center">
          <ActivityIndicator size="small" color="#8B5CF6" />
        </View>
      ) : null}

      <MediaDiscoverySections
        catalog={catalog}
        isSearchActive={submittedQuery.length > 0}
        onSelectMedia={(media) => {
          void selectMediaAndStartRoom(media);
        }}
      />
    </ScrollView>
  );
}
