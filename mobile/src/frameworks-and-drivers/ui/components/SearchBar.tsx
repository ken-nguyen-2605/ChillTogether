import React from "react";
import { Pressable, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme/ThemeProvider";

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
  /** Pill background; use a contrasting token when the bar sits on a `bg-surface` sheet. */
  bgClassName?: string;
  testID?: string;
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
  bgClassName = "bg-surface",
  testID,
}: SearchBarProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  return (
    <View className={`flex-row items-center rounded-2xl px-3.5 h-[46px] gap-2.5 ${bgClassName}`}>
      <Ionicons name="search" size={18} color={theme.fgMuted} />
      <TextInput
        ref={inputRef}
        testID={testID}
        className="flex-1 h-full py-0 text-fg text-[15px]"
        style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
        textAlignVertical="center"
        placeholder={placeholder}
        placeholderTextColor={theme.fgSubtle}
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
          <Ionicons name="close-circle" size={18} color={theme.fgSubtle} />
        </Pressable>
      ) : null}
    </View>
  );
}
