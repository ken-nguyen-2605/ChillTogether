import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import type { RoomSession } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import { MediaDiscoverySections } from "../components/MediaDiscoverySections";
import { SearchBar } from "../components/SearchBar";
import { useMediaDiscovery } from "../hooks/useMediaDiscovery";

export interface SearchScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession) => void;
}

type FilterChip = "ALL" | "SONG" | "YOUTUBE";

export function SearchScreen({ controller, onEnteredRoom }: SearchScreenProps): React.JSX.Element {
  const [filterType, setFilterType] = useState<FilterChip>("ALL");
  const {
    query,
    submittedQuery,
    catalog,
    isLoading,
    statusMessage,
    onQueryChange,
    submitSearch,
    clearSearch,
    selectMediaAndStartRoom,
  } = useMediaDiscovery(controller, onEnteredRoom);

  return (
    <ScrollView
      className="flex-1 bg-[#0B0B12]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text className="text-2xl font-bold text-white">Search</Text>

      <SearchBar
        value={query}
        onChangeText={onQueryChange}
        onSubmit={() => submitSearch()}
        onClear={clearSearch}
      />

      <View className="flex-row gap-2">
        {(
          [
            { key: "ALL", label: "All" },
            { key: "SONG", label: "Songs" },
            { key: "YOUTUBE", label: "YouTube" },
          ] as const
        ).map((chip) => {
          const active = filterType === chip.key;
          return (
            <Pressable
              key={chip.key}
              className={`px-4 py-2 rounded-full ${active ? "bg-[#7C3AED]" : "bg-[#171724]"}`}
              onPress={() => setFilterType(chip.key)}
            >
              <Text className={`text-xs font-semibold ${active ? "text-white" : "text-[#9E9EB8]"}`}>
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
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
        filterType={filterType}
        onSelectMedia={(media) => {
          void selectMediaAndStartRoom(media);
        }}
      />
    </ScrollView>
  );
}
