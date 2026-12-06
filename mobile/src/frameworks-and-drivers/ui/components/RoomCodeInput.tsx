import React, { useEffect, useState } from "react";
import { Animated, Platform, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "@frameworks/ui/theme/colors";
import { useTheme } from "../theme/ThemeProvider";

/**
 * Layer 4 (Frameworks & Drivers): Room code text field that always *shows* uppercase.
 *
 * The TextInput keeps the raw keystrokes untouched (its own text is transparent), so IMEs that
 * compose characters keep working — e.g. Vietnamese Telex: "a" + "f" → "à" (shown as "À"),
 * then "f" again → "af" (shown as "AF"). Rewriting the value while typing (uppercasing /
 * stripping) is what made letters flash lowercase or disappear. An uppercased copy of the
 * raw text is drawn on top instead, with its own caret.
 *
 * On Android the raw field uses the `visible-password` keyboard: keyboards such as Samsung's
 * paint their own style on text that is still being composed, which made the transparent raw
 * text show through next to the overlay. That keyboard has no composition or suggestions (room
 * codes are plain A–Z / 0–9 anyway), so the overlay stays the only visible text.
 */

export const ROOM_CODE_LENGTH = 6;

export interface RoomCodeInputProps {
  value: string;
  onChangeText: (raw: string) => void;
  onSubmit: () => void;
  editable?: boolean;
  placeholder?: string;
  testID?: string;
}

/** Uppercase display/compare form of the raw text (NFC so "a" + combining grave is "À"). */
export function toRoomCodeDisplay(raw: string): string {
  return raw.normalize("NFC").toUpperCase();
}

function BlinkingCaret(): React.JSX.Element {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0, duration: 450, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 450, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View
      style={{
        opacity,
        width: 2,
        height: 20,
        marginLeft: 1,
        borderRadius: 1,
        backgroundColor: colors.primary.DEFAULT,
      }}
    />
  );
}

export function RoomCodeInput({
  value,
  onChangeText,
  onSubmit,
  editable = true,
  placeholder = "Enter 6-char room code",
  testID,
}: RoomCodeInputProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const display = toRoomCodeDisplay(value);

  return (
    <View className="flex-1 flex-row items-center h-[44px] bg-surface rounded-xl px-3 gap-2">
      <Ionicons name="key-outline" size={16} color={theme.fgSubtle} />
      <View className="flex-1 h-full justify-center">
        <View pointerEvents="none" className="flex-row items-center">
          {isFocused && display.length === 0 ? <BlinkingCaret /> : null}
          {display.length > 0 ? (
            <Text className="text-fg text-[15px] font-medium tracking-wider">
              {Array.from(display).map((ch, index) => (
                <Text key={index} className={/^[A-Z0-9]$/.test(ch) ? undefined : "text-[#FBBF24]"}>
                  {ch}
                </Text>
              ))}
            </Text>
          ) : (
            <Text className="text-[15px] text-fg-subtle">{placeholder}</Text>
          )}
          {isFocused && display.length > 0 ? <BlinkingCaret /> : null}
        </View>

        <TextInput
          testID={testID}
          accessibilityLabel="Room code"
          accessibilityValue={{ text: display }}
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmit}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          editable={editable}
          maxLength={ROOM_CODE_LENGTH}
          keyboardType={Platform.OS === "android" ? "visible-password" : "default"}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          spellCheck={false}
          returnKeyType="go"
          caretHidden
          selectionColor="transparent"
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            color: "transparent",
            paddingVertical: 0,
            includeFontPadding: false,
          }}
        />
      </View>
    </View>
  );
}
