import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme, type ThemePreference } from "../theme/ThemeProvider";
import { segmentStyles } from "./segment-style";

const OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
}[] = [
  { value: "light", label: "Light", icon: "sunny-outline" },
  { value: "dark", label: "Dark", icon: "moon-outline" },
];

/** Segmented Light / Dark switch; applies immediately and is remembered on this device. */
export function AppearancePicker(): React.JSX.Element {
  const { scheme, setScheme, colors } = useTheme();

  return (
    <View accessibilityRole="radiogroup" className="flex-row bg-surface-2 p-[3px] rounded-[10px]">
      {OPTIONS.map((option) => {
        const selected = scheme === option.value;
        const segment = segmentStyles(selected, scheme, colors);
        return (
          <Pressable
            key={option.value}
            testID={`appearance-${option.value}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            className="flex-1 h-11 rounded-lg flex-row items-center justify-center gap-1.5"
            style={segment.container}
            onPress={() => setScheme(option.value)}
          >
            <Ionicons name={option.icon} size={15} color={selected ? colors.fg : colors.fgMuted} />
            <Text className="text-[13px] font-semibold" style={segment.text}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
