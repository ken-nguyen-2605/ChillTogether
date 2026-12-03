import React from "react";
import { Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

export interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  inputRef?: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
  placeholder?: string;
  autoFocus?: boolean;
  showClear?: boolean;
}

/**
 * Shared search input pill with native keyboard "Search" submit key and clear button.
 */
export function SearchBar({
  value,
  onChangeText,
  onSubmit,
  onClear,
  onFocus,
  onBlur,
  inputRef,
  placeholder = "Search songs or YouTube videos...",
  autoFocus = false,
  showClear = false,
}: SearchBarProps): React.JSX.Element {
  return (
    <View className="flex-row items-center bg-[#171724] rounded-2xl px-3.5 h-[46px] gap-2.5">
      <Ionicons name="search" size={18} color="#8B5CF6" />
      <TextInput
        ref={inputRef}
        className="flex-1 h-full py-0 text-white text-sm"
        style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
        textAlignVertical="center"
        placeholder={placeholder}
        placeholderTextColor="#6E6E85"
        autoFocus={autoFocus}
        autoCorrect={false}
        returnKeyType="search"
        value={value}
        onChangeText={onChangeText}
        onFocus={onFocus}
        onBlur={onBlur}
        onSubmitEditing={onSubmit}
      />
      {value.length > 0 || showClear ? (
        <Pressable
          testID="search-bar-clear-button"
          accessibilityRole="button"
          accessibilityLabel={value.length > 0 ? "Clear search" : "Close search"}
          className="p-1"
          hitSlop={8}
          onPress={onClear}
        >
          <Ionicons name="close-circle" size={18} color="#787890" />
        </Pressable>
      ) : null}
    </View>
  );
}
