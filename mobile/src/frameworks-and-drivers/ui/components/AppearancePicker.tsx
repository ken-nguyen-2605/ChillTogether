import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme, type ThemePreference } from "../theme/ThemeProvider";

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
    <View className="flex-row bg-surface-2 p-1 rounded-xl border border-line">
      {OPTIONS.map((option) => {
        const selected = scheme === option.value;
        return (
          <Pressable
            key={option.value}
            testID={`appearance-${option.value}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            className={`flex-1 min-h-[40px] rounded-lg flex-row items-center justify-center gap-1.5 ${
              selected ? "bg-surface-3" : ""
            }`}
            onPress={() => setScheme(option.value)}
          >
            <Ionicons name={option.icon} size={16} color={selected ? colors.fg : colors.fgMuted} />
            <Text className={`text-sm font-semibold ${selected ? "text-fg" : "text-fg-muted"}`}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
