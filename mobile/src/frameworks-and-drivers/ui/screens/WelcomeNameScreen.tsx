import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  MAX_DISPLAY_NAME_LENGTH,
  normalizeDisplayName,
} from "../../repositories/local/display-name.store";
import { colors } from "@frameworks/ui/theme/colors";
import { useTheme } from "../theme/ThemeProvider";
import { AppearancePicker } from "../components/AppearancePicker";

export interface WelcomeNameScreenProps {
  onSaveName: (name: string) => Promise<void>;
}

const ONBOARDING_HIGHLIGHTS: readonly {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  subtitle: string;
}[] = [
  {
    icon: "radio-outline",
    title: "Synced Music & YouTube",
    subtitle: "Play songs or watch YouTube together in real-time sync.",
  },
  {
    icon: "key-outline",
    title: "Instant 6-Char Room Codes",
    subtitle: "Start a room and share a short code so friends join in seconds.",
  },
  {
    icon: "chatbubble-ellipses-outline",
    title: "Live Chat & Shared Queue",
    subtitle: "React, chat while media plays, and reorder the song queue together.",
  },
];

export function WelcomeNameScreen({ onSaveName }: WelcomeNameScreenProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [step, setStep] = useState<0 | 1>(0);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(): Promise<void> {
    if (isSaving) return;
    setError("");
    let normalized: string;
    try {
      normalized = normalizeDisplayName(name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please enter your display name.");
      return;
    }

    setIsSaving(true);
    try {
      await onSaveName(normalized);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your name. Please try again.");
      setIsSaving(false);
    }
  }

  const canSubmit = name.trim().length > 0 && !isSaving;

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-background"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {/* Top Bar: Step Dots + Skip */}
      <View className="px-6 pt-3 pb-1 flex-row items-center justify-between">
        <View className="w-12">
          {step > 0 ? (
            <Pressable hitSlop={8} className="py-1" onPress={() => setStep(0)}>
              <Text className="text-xs font-semibold text-fg-muted">Back</Text>
            </Pressable>
          ) : null}
        </View>

        <View className="flex-row items-center gap-2">
          {[0, 1].map((idx) => (
            <View
              key={`dot_${idx}`}
              className={`h-2 rounded-full ${step === idx ? "w-6 bg-primary" : "w-2 bg-surface-3"}`}
            />
          ))}
        </View>

        <View className="w-12 items-end">
          {step < 1 ? (
            <Pressable hitSlop={8} className="py-1" onPress={() => setStep(1)}>
              <Text className="text-xs font-semibold text-primary">Skip</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="flex-grow justify-center px-6 py-6 gap-6"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {step === 0 ? (
          <>
            <View className="items-center gap-3">
              <View className="w-16 h-16 rounded-3xl bg-primary/15 border border-primary/30 items-center justify-center">
                <Ionicons name="musical-notes" size={30} color={colors.primary.DEFAULT} />
              </View>
              <Text className="text-[11px] font-bold tracking-[1.4px] text-primary uppercase">
                WELCOME TO CHILLTOGETHER
              </Text>
              <Text className="text-2xl font-extrabold text-fg text-center">
                Listen & watch together, effortlessly
              </Text>
            </View>

            <View className="gap-3">
              {ONBOARDING_HIGHLIGHTS.map((item) => (
                <View
                  key={item.title}
                  className="bg-surface border border-line rounded-2xl p-4 flex-row items-center gap-3.5"
                >
                  <View className="w-11 h-11 rounded-xl bg-primary/15 items-center justify-center">
                    <Ionicons name={item.icon} size={20} color={colors.primary.DEFAULT} />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text className="text-sm font-bold text-fg">{item.title}</Text>
                    <Text className="text-xs text-fg-muted leading-4">{item.subtitle}</Text>
                  </View>
                </View>
              ))}
            </View>

            <View className="gap-2">
              <Text className="text-xs font-semibold uppercase tracking-wider text-fg-muted">
                Appearance
              </Text>
              <AppearancePicker />
            </View>

            <Pressable
              testID="onboarding-next-button"
              className="h-[50px] rounded-2xl bg-primary flex-row items-center justify-center gap-2"
              onPress={() => setStep(1)}
            >
              <Text className="text-base font-bold text-primary-foreground">Get Started</Text>
              <Ionicons name="arrow-forward" size={18} color={theme.primaryForeground} />
            </Pressable>
          </>
        ) : (
          <>
            <View className="items-center gap-2.5">
              <View className="w-14 h-14 rounded-2xl bg-primary/15 border border-primary/30 items-center justify-center">
                <Ionicons name="person-outline" size={26} color={colors.primary.DEFAULT} />
              </View>
              <Text className="text-2xl font-bold text-fg text-center">
                What should friends call you?
              </Text>
              <Text className="text-sm text-fg-muted text-center leading-5">
                Saved locally on this device and shown whenever you chat in rooms. You can update it
                anytime in Settings.
              </Text>
            </View>

            <View className="bg-surface border border-line rounded-2xl p-5 gap-3.5">
              <Text className="text-xs font-semibold uppercase tracking-wider text-primary">
                Your display name
              </Text>
              <TextInput
                testID="welcome-display-name-input"
                className="h-[48px] py-0 px-4 rounded-xl bg-surface-2 border border-line text-fg text-[15px]"
                style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
                textAlignVertical="center"
                placeholder="e.g. Alex"
                placeholderTextColor={theme.fgSubtle}
                autoFocus
                autoCapitalize="words"
                autoCorrect={false}
                maxLength={MAX_DISPLAY_NAME_LENGTH}
                returnKeyType="done"
                value={name}
                onChangeText={(text) => {
                  setName(text);
                  if (error) setError("");
                }}
                onSubmitEditing={() => {
                  void handleSubmit();
                }}
              />

              {error ? (
                <Text className="text-xs text-danger" accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}

              <Pressable
                testID="welcome-display-name-submit"
                disabled={!canSubmit}
                className={`h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
                  canSubmit ? "bg-primary" : "bg-primary/40"
                }`}
                onPress={() => {
                  void handleSubmit();
                }}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color={theme.primaryForeground} />
                ) : (
                  <Text className="text-base font-bold text-primary-foreground">
                    Start Listening
                  </Text>
                )}
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
