import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { MediaItem, RoomSession } from '@enterprise/entities';
import type { MediaDiscoveryResult } from '@application/repositories/interfaces';
import type { RoomController } from '@interface/controllers/RoomController';

/**
 * Layer 4 (Frameworks & Drivers): Home / Feed screen supporting unified media search
 * (Top Result Hero Card + Songs & YouTube carousels) and joining by 6-char invite code.
 */

export interface HomeScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession) => void;
}

export function HomeScreen({ controller, onEnteredRoom }: HomeScreenProps): React.JSX.Element {
  const [searchQuery, setSearchQuery] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [catalog, setCatalog] = useState<MediaDiscoveryResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleSearch(): Promise<void> {
    try {
      const results = await controller.searchCatalog(searchQuery);
      setCatalog(results);
      setStatusMessage(null);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to search media catalog.');
    }
  }

  async function handlePlayAndCreateRoom(media: MediaItem): Promise<void> {
    try {
      const groupId = `grp_${Date.now()}`;
      const session = await controller.playMediaAndCreateRoom(groupId, media);
      onEnteredRoom(session);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to start room.');
    }
  }

  async function handleJoinByCode(): Promise<void> {
    try {
      const session = await controller.joinRoom(inviteCode);
      onEnteredRoom(session);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Room not found or session ended.');
    }
  }

  function renderCarousel(title: string, items: MediaItem[]): React.JSX.Element {
    return (
      <View className="gap-2.5">
        <Text className="text-base font-semibold text-white">{title}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              className="w-[170px] min-h-[110px] bg-[#1A1A24] rounded-xl p-3 mr-3 justify-between"
              onPress={() => {
                void handlePlayAndCreateRoom(item);
              }}
            >
              <Text className="text-[11px] font-bold text-[#A78BFA]">{item.type}</Text>
              <Text className="text-sm font-semibold text-white" numberOfLines={2}>
                {item.title}
              </Text>
              <Text className="text-xs text-[#C4B5FD]">Play & Start Room</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-[#0F0F14]" contentContainerClassName="p-5 gap-4">
      <Text className="text-[28px] font-bold text-white">ChillTogether</Text>
      <Text className="text-sm text-[#A1A1B5]">Listen to music and watch videos in sync</Text>

      <View className="flex-row gap-2.5 items-center">
        <TextInput
          className="flex-1 min-h-[44px] bg-[#1A1A24] text-white rounded-[10px] px-3.5"
          placeholder="Search songs or YouTube videos..."
          placeholderTextColor="#8B8B9E"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <Pressable
          className="min-w-[44px] min-h-[44px] px-4 rounded-[10px] bg-[#7C3AED] justify-center items-center"
          onPress={() => {
            void handleSearch();
          }}
        >
          <Text className="text-white font-semibold">Search</Text>
        </Pressable>
      </View>

      <View className="flex-row gap-2.5 items-center">
        <TextInput
          className="flex-1 min-h-[44px] bg-[#1A1A24] text-white rounded-[10px] px-3.5"
          placeholder="Enter 6-char invite code..."
          placeholderTextColor="#8B8B9E"
          autoCapitalize="characters"
          maxLength={6}
          value={inviteCode}
          onChangeText={setInviteCode}
        />
        <Pressable
          className="min-w-[44px] min-h-[44px] px-4 rounded-[10px] bg-[#2A2A3B] justify-center items-center"
          onPress={() => {
            void handleJoinByCode();
          }}
        >
          <Text className="text-white font-semibold">Join</Text>
        </Pressable>
      </View>

      {statusMessage ? <Text className="text-[#FBBF24] text-[13px]">{statusMessage}</Text> : null}

      {catalog?.topResult ? (
        <View className="bg-[#1B172B] rounded-[14px] p-4 gap-2.5">
          <Text className="text-[11px] font-bold text-[#A78BFA]">TOP RESULT</Text>
          <Text className="text-lg font-bold text-white">{catalog.topResult.title}</Text>
          <Pressable
            className="min-w-[44px] min-h-[44px] px-4 rounded-[10px] bg-[#7C3AED] justify-center items-center"
            onPress={() => {
              if (catalog.topResult) {
                void handlePlayAndCreateRoom(catalog.topResult);
              }
            }}
          >
            <Text className="text-white font-semibold">Play & Create Room</Text>
          </Pressable>
        </View>
      ) : null}

      {catalog ? (
        <>
          {renderCarousel('Songs', catalog.songs)}
          {renderCarousel('YouTube Videos', catalog.youtube)}
        </>
      ) : null}
    </ScrollView>
  );
}
