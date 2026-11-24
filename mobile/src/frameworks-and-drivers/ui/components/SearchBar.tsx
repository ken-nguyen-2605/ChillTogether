import React from "react";
import { Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}

/**
 * Shared search input pill with native keyboard "Search" submit key and clear button.
 */
export function SearchBar({
  value,
  onChangeText,
  onSubmit,
  onClear,
  placeholder = "Search songs or YouTube videos...",
  autoFocus = false,
}: SearchBarProps): React.JSX.Element {
  return (
    <View className="flex-row items-center bg-[#171724] rounded-2xl px-3.5 py-1.5 gap-2.5">
      <Ionicons name="search" size={18} color="#8B5CF6" />
      <TextInput
        className="flex-1 min-h-[42px] text-white text-sm"
        placeholder={placeholder}
        placeholderTextColor="#6E6E85"
        autoFocus={autoFocus}
        autoCorrect={false}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
      />
      {value.length > 0 ? (
        <Pressable className="p-1" hitSlop={8} onPress={onClear}>
          <Ionicons name="close-circle" size={18} color="#787890" />
        </Pressable>
      ) : null}
    </View>
  );
}
