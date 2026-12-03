import React, { useRef, useState } from "react";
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
import { SearchBar } from "../components/SearchBar";
import { SearchSuggestionsPanel } from "../components/SearchSuggestionsPanel";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";
import { useSearchSuggestions } from "../hooks/useSearchSuggestions";

/**
 * Layer 4 (Frameworks & Drivers): Feed screen supporting unified media discovery
 * (Top Result Hero Card + horizontal Songs & YouTube carousels) and invite-code room join.
 * Typing in the search bar does not search on Home; pressing Enter navigates to Search.
 */

export interface HomeScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession, initialClockOffsetMs?: number) => void;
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
  const searchInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [isSuggesting, setIsSuggesting] = useState(false);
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

  const { matchingRecents, liveSuggestions, refreshRecentSearches } = useSearchSuggestions(
    controller,
    searchInput,
    isSuggesting,
  );

  function submitSearchQuery(rawQuery: string): void {
    const trimmed = rawQuery.trim();
    if (!trimmed) {
      return;
    }
    setSearchInput("");
    setIsSuggesting(false);
    Keyboard.dismiss();
    onSubmitSearch(trimmed);
  }

  function handleSearchSubmit(): void {
    submitSearchQuery(searchInput);
  }

  function handleFillSuggestion(term: string): void {
    setSearchInput(term);
    setIsSuggesting(true);
    searchInputRef.current?.focus();
  }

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

      {/* Search Input with unified live & recent suggestions (submits to Search tab) */}
      <View className="gap-2.5">
        <SearchBar
          inputRef={searchInputRef}
          value={searchInput}
          showClear={isSuggesting}
          onChangeText={(text) => {
            setSearchInput(text);
            setIsSuggesting(true);
          }}
          onFocus={() => {
            setIsSuggesting(true);
            void refreshRecentSearches();
          }}
          onSubmit={handleSearchSubmit}
          onClear={() => {
            if (searchInput.length > 0) {
              setSearchInput("");
              setIsSuggesting(true);
              searchInputRef.current?.focus();
            } else {
              setIsSuggesting(false);
              Keyboard.dismiss();
            }
          }}
        />

        {isSuggesting ? (
          <SearchSuggestionsPanel
            query={searchInput}
            matchingRecents={matchingRecents}
            liveSuggestions={liveSuggestions}
            onSelectSuggestion={(term) => submitSearchQuery(term)}
            onFillSuggestion={handleFillSuggestion}
          />
        ) : null}
      </View>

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
            testID="invite-code-input"
            className="flex-1 h-[46px] py-0 bg-[#0D0D15] border border-[#252538] text-white rounded-xl px-3.5 text-sm font-medium tracking-wider"
            style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
            textAlignVertical="center"
            placeholder="e.g. CHILL1"
            placeholderTextColor="#66667D"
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
          <Pressable
            testID="join-room-button"
            accessibilityRole="button"
            accessibilityState={{ disabled: isJoining }}
            disabled={isJoining}
            className={`min-w-[84px] min-h-[46px] px-4 rounded-xl flex-row justify-center items-center gap-1.5 ${
              isJoining ? "bg-[#5B21B6] opacity-80" : "bg-[#7C3AED]"
            }`}
            onPress={() => {
              void handleJoinByCode();
            }}
          >
            {isJoining ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Text className="text-white font-bold text-sm">Join</Text>
                <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
              </>
            )}
          </Pressable>
        </View>

        {isJoining ? (
          <View
            testID="join-sync-skeleton"
            className="bg-[#121024] border border-[#2D264B] rounded-xl p-3 gap-2.5"
          >
            <View className="flex-row items-center gap-2.5">
              <ActivityIndicator size="small" color="#A78BFA" />
              <View className="flex-1 gap-0.5">
                <Text className="text-xs font-bold text-white">Syncing clock with host...</Text>
                <Text className="text-[11px] text-[#9E9EB8]">
                  Joining room & aligning playback timestamp...
                </Text>
              </View>
            </View>
            <View className="flex-row items-center gap-2.5">
              <View className="w-10 h-10 rounded-lg bg-[#231D3D]" />
              <View className="flex-1 gap-1.5">
                <View className="h-2.5 w-3/4 rounded-full bg-[#231D3D]" />
                <View className="h-2 w-1/2 rounded-full bg-[#1C1833]" />
              </View>
            </View>
          </View>
        ) : null}

        {joinError ? (
          <View
            testID="join-room-error"
            className="bg-[#2D141C] border border-[#7F1D1D] rounded-xl px-3.5 py-2.5 flex-row items-center gap-2"
          >
            <Ionicons name="alert-circle-outline" size={16} color="#FCA5A5" />
            <Text className="flex-1 text-xs font-medium text-[#FECACA]">{joinError}</Text>
          </View>
        ) : null}
      </View>

      {statusMessage ? (
        <View className="bg-[#231D35] rounded-xl px-3.5 py-2.5">
          <Text className="text-[#E9D5FF] text-[13px]">{statusMessage}</Text>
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
