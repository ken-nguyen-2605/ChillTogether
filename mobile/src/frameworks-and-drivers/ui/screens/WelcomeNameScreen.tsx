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
import { useTheme } from "../theme/ThemeProvider";
import { AppearancePicker } from "../components/AppearancePicker";
import { BrandLockup } from "../components/BrandMark";

export interface WelcomeNameScreenProps {
  onSaveName: (name: string) => Promise<void>;
}

const HIGHLIGHTS: readonly {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  subtitle: string;
}[] = [
  {
    icon: "musical-notes-outline",
    title: "Music and YouTube rooms",
    subtitle: "Listen or watch in sync, and switch modes anytime.",
  },
  {
    icon: "people-outline",
    title: "Join with a 6-character code",
    subtitle: "No account needed, just a name.",
  },
  {
    icon: "chatbubble-outline",
    title: "Chat and a shared queue",
    subtitle: "Talk while it plays and line up what's next.",
  },
];

/**
 * Two-step first-launch onboarding: (1) what the app does + appearance, (2) display name.
 * Layout follows the rest of the app: left-aligned headings, plain rows, one bottom action.
 */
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
      {/* Top bar: back on step 2, step counter on the right */}
      <View className="h-12 px-4 flex-row items-center justify-between">
        {step === 1 ? (
          <Pressable
            testID="onboarding-back-button"
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={8}
            className="w-10 h-10 -ml-1 rounded-full items-center justify-center active:bg-surface"
            onPress={() => setStep(0)}
          >
            <Ionicons name="chevron-back" size={22} color={theme.fg} />
          </Pressable>
        ) : (
          <View className="w-10 h-10" />
        )}
        <Text className="text-xs font-semibold text-fg-subtle">{step + 1} of 2</Text>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerClassName="px-6 pt-4 pb-6"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {step === 0 ? (
          <View className="gap-8">
            <View className="gap-5">
              <BrandLockup height={36} />
              <View className="gap-2">
                <Text className="text-[30px] leading-[36px] font-bold tracking-tight text-fg">
                  Listen and watch together, in sync.
                </Text>
                <Text className="text-[15px] leading-[22px] text-fg-muted">
                  Play any song or YouTube video, share the room code, and everyone hears the same
                  moment.
                </Text>
              </View>
            </View>

            <View className="gap-5">
              {HIGHLIGHTS.map((item) => (
                <View key={item.title} className="flex-row items-start gap-3.5">
                  <Ionicons name={item.icon} size={22} color={theme.primary} />
                  <View className="flex-1 gap-0.5">
                    <Text className="text-[15px] font-semibold text-fg">{item.title}</Text>
                    <Text className="text-[13px] leading-[18px] text-fg-muted">
                      {item.subtitle}
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            <View className="flex-row items-center justify-between gap-4 pt-6 border-t border-line">
              <Text className="text-[15px] font-semibold text-fg">Appearance</Text>
              <View className="w-[184px]">
                <AppearancePicker />
              </View>
            </View>
          </View>
        ) : (
          <View className="gap-6">
            <View className="gap-2">
              <Text className="text-[28px] leading-[34px] font-bold tracking-tight text-fg">
                What should friends call you?
              </Text>
              <Text className="text-[15px] leading-[22px] text-fg-muted">
                Shown next to your messages in rooms. You can change it later in Settings.
              </Text>
            </View>

            <View className="gap-2">
              <TextInput
                testID="welcome-display-name-input"
                className={`h-[52px] py-0 px-4 rounded-xl bg-surface border text-fg text-[17px] ${
                  error ? "border-danger" : "border-line"
                }`}
                style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
                textAlignVertical="center"
                placeholder="Your name"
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
              <View className="flex-row items-start justify-between gap-3 px-1">
                <Text
                  className="flex-1 text-xs text-danger"
                  accessibilityRole={error ? "alert" : undefined}
                >
                  {error}
                </Text>
                <Text className="text-xs text-fg-subtle">
                  {name.length}/{MAX_DISPLAY_NAME_LENGTH}
                </Text>
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom action stays above the keyboard */}
      <View className="px-6 pt-2 pb-4">
        {step === 0 ? (
          <Pressable
            testID="onboarding-next-button"
            accessibilityRole="button"
            className="h-[52px] rounded-2xl bg-primary items-center justify-center active:opacity-90"
            onPress={() => setStep(1)}
          >
            <Text className="text-base font-bold text-primary-foreground">Get Started</Text>
          </Pressable>
        ) : (
          <Pressable
            testID="welcome-display-name-submit"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSubmit }}
            disabled={!canSubmit}
            className={`h-[52px] rounded-2xl items-center justify-center ${
              canSubmit ? "bg-primary active:opacity-90" : "bg-surface-2"
            }`}
            onPress={() => {
              void handleSubmit();
            }}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color={theme.primaryForeground} />
            ) : (
              <Text
                className={`text-base font-bold ${
                  canSubmit ? "text-primary-foreground" : "text-fg-subtle"
                }`}
              >
                Start Listening
              </Text>
            )}
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
