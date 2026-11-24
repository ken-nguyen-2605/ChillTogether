import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export interface LibraryScreenProps {
  onBrowseFeed: () => void;
}

export function LibraryScreen({ onBrowseFeed }: LibraryScreenProps): React.JSX.Element {
  return (
    <ScrollView
      className="flex-1 bg-[#0B0B12]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      showsVerticalScrollIndicator={false}
    >
      <View className="gap-1">
        <Text className="text-2xl font-bold text-white">Library</Text>
        <Text className="text-sm text-[#8E8EA8]">
          Recently played tracks and watch parties will appear here.
        </Text>
      </View>

      <View className="bg-[#161624] rounded-2xl p-6 items-center gap-3 mt-2">
        <Ionicons name="albums-outline" size={34} color="#8B5CF6" />
        <Text className="text-white font-semibold text-base">Nothing saved yet</Text>
        <Text className="text-[#8E8EA8] text-xs text-center">
          Start a song or YouTube video from Feed to build your history.
        </Text>
        <Pressable className="mt-1 px-5 py-2.5 rounded-xl bg-[#7C3AED]" onPress={onBrowseFeed}>
          <Text className="text-white text-xs font-bold">Browse Media</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
