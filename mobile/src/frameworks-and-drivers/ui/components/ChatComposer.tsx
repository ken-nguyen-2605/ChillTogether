import React, { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MAX_CHAT_MESSAGE_LENGTH } from "@enterprise/entities";
import { useTheme } from "../theme/ThemeProvider";

/**
 * Layer 4 (Frameworks & Drivers): Room chat composer.
 *
 * - Empty draft → the send button is a one-tap default reaction (🔥), like Messenger's 👍.
 * - Smiley button toggles a reaction tray right above the input, close to the thumb/keyboard.
 */

export const DEFAULT_REACTION = "🔥";
export const QUICK_REACTIONS = ["🔥", "😂", "😮", "🧡", "👏", "🎉"] as const;

export interface ChatComposerProps {
  inputRef?: React.Ref<React.ComponentRef<typeof TextInput>>;
  testID?: string;
  placeholder: string;
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  onSendReaction: (emoji: string) => void;
}

export function ChatComposer({
  inputRef,
  testID,
  placeholder,
  value,
  onChangeText,
  onSend,
  onSendReaction,
}: ChatComposerProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [isTrayOpen, setIsTrayOpen] = useState(false);
  const hasText = value.trim().length > 0;

  return (
    <View className="gap-2">
      {isTrayOpen ? (
        <View
          testID="reaction-tray"
          className="flex-row items-center justify-between px-1.5 py-1 rounded-full bg-surface border border-line"
        >
          {QUICK_REACTIONS.map((emoji) => (
            <Pressable
              key={emoji}
              accessibilityRole="button"
              accessibilityLabel={`Send ${emoji} reaction`}
              className="w-11 h-11 rounded-full items-center justify-center active:bg-surface-3"
              onPress={() => onSendReaction(emoji)}
            >
              <Text className="text-[26px]">{emoji}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View className="flex-row items-center bg-surface border border-line rounded-full pl-1.5 pr-1.5 py-1.5 gap-1">
        <Pressable
          testID="toggle-reaction-tray"
          accessibilityRole="button"
          accessibilityLabel={isTrayOpen ? "Hide reactions" : "Show reactions"}
          accessibilityState={{ expanded: isTrayOpen }}
          hitSlop={4}
          className={`w-9 h-9 rounded-full items-center justify-center ${
            isTrayOpen ? "bg-surface-3" : "active:bg-surface-3"
          }`}
          onPress={() => setIsTrayOpen((open) => !open)}
        >
          <Ionicons
            name={isTrayOpen ? "happy" : "happy-outline"}
            size={22}
            color={isTrayOpen ? theme.accent : theme.fgSubtle}
          />
        </Pressable>
        <TextInput
          ref={inputRef}
          testID={testID}
          className="flex-1 h-[38px] py-0 text-fg text-[15px]"
          style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
          textAlignVertical="center"
          placeholder={placeholder}
          placeholderTextColor={theme.fgSubtle}
          maxLength={MAX_CHAT_MESSAGE_LENGTH}
          returnKeyType="send"
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSend}
        />
        {hasText ? (
          <Pressable
            testID="send-message-button"
            accessibilityRole="button"
            accessibilityLabel="Send message"
            hitSlop={4}
            className="w-9 h-9 rounded-full items-center justify-center bg-primary active:opacity-90"
            onPress={onSend}
          >
            <Ionicons name="paper-plane" size={16} color={theme.primaryForeground} />
          </Pressable>
        ) : (
          <Pressable
            testID="send-default-reaction"
            accessibilityRole="button"
            accessibilityLabel={`Send ${DEFAULT_REACTION}`}
            hitSlop={4}
            className="w-9 h-9 rounded-full items-center justify-center active:bg-surface-3"
            onPress={() => onSendReaction(DEFAULT_REACTION)}
          >
            <Text className="text-[22px]">{DEFAULT_REACTION}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
