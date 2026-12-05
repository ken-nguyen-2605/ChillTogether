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
import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import {
  MAX_DISPLAY_NAME_LENGTH,
  normalizeDisplayName,
} from "../../repositories/local/display-name.store";

export interface WelcomeNameScreenProps {
  initialYoutubeChatOption?: YoutubeLandscapeChatOption;
  onSelectYoutubeChatOption?: (option: YoutubeLandscapeChatOption) => Promise<void> | void;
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

export function WelcomeNameScreen({
  initialYoutubeChatOption = "OPTION_A_HIDE_VIDEO",
  onSelectYoutubeChatOption,
  onSaveName,
}: WelcomeNameScreenProps): React.JSX.Element {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [youtubeOption, setYoutubeOption] =
    useState<YoutubeLandscapeChatOption>(initialYoutubeChatOption);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function handleChooseYoutubeOption(option: YoutubeLandscapeChatOption): Promise<void> {
    setYoutubeOption(option);
    await Promise.resolve(onSelectYoutubeChatOption?.(option)).catch(() => {});
  }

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
      await Promise.resolve(onSelectYoutubeChatOption?.(youtubeOption)).catch(() => {});
      await onSaveName(normalized);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your name. Please try again.");
      setIsSaving(false);
    }
  }

  const canSubmit = name.trim().length > 0 && !isSaving;

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-[#0B0B12]"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {/* Top Bar: Step Dots + Skip */}
      <View className="px-6 pt-3 pb-1 flex-row items-center justify-between">
        <View className="w-12">
          {step > 0 ? (
            <Pressable
              hitSlop={8}
              className="py-1"
              onPress={() => setStep((prev) => (prev > 0 ? ((prev - 1) as 0 | 1 | 2) : 0))}
            >
              <Text className="text-xs font-semibold text-[#9C9CB5]">Back</Text>
            </Pressable>
          ) : null}
        </View>

        <View className="flex-row items-center gap-2">
          {[0, 1, 2].map((idx) => (
            <View
              key={`dot_${idx}`}
              className={`h-2 rounded-full ${
                step === idx ? "w-6 bg-[#8B5CF6]" : "w-2 bg-[#2B2845]"
              }`}
            />
          ))}
        </View>

        <View className="w-12 items-end">
          {step < 2 ? (
            <Pressable hitSlop={8} className="py-1" onPress={() => setStep(2)}>
              <Text className="text-xs font-semibold text-[#A78BFA]">Skip</Text>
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
              <View className="w-16 h-16 rounded-3xl bg-[#261C45] border border-[#3B2F6B] items-center justify-center">
                <Ionicons name="musical-notes" size={30} color="#A78BFA" />
              </View>
              <Text className="text-[11px] font-bold tracking-[1.4px] text-[#A78BFA] uppercase">
                WELCOME TO CHILLTOGETHER
              </Text>
              <Text className="text-2xl font-extrabold text-white text-center">
                Listen & watch together, effortlessly
              </Text>
            </View>

            <View className="gap-3">
              {ONBOARDING_HIGHLIGHTS.map((item) => (
                <View
                  key={item.title}
                  className="bg-[#161624] border border-[#242436] rounded-2xl p-4 flex-row items-center gap-3.5"
                >
                  <View className="w-11 h-11 rounded-xl bg-[#231B3E] items-center justify-center">
                    <Ionicons name={item.icon} size={20} color="#C4B5FD" />
                  </View>
                  <View className="flex-1 gap-0.5">
                    <Text className="text-sm font-bold text-white">{item.title}</Text>
                    <Text className="text-xs text-[#9C9CB5] leading-4">{item.subtitle}</Text>
                  </View>
                </View>
              ))}
            </View>

            <Pressable
              testID="onboarding-next-button"
              className="h-[50px] rounded-2xl bg-[#7C3AED] flex-row items-center justify-center gap-2"
              onPress={() => setStep(1)}
            >
              <Text className="text-base font-bold text-white">Get Started</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </Pressable>
          </>
        ) : step === 1 ? (
          <>
            <View className="items-center gap-2.5">
              <View className="w-14 h-14 rounded-2xl bg-[#261C45] border border-[#3B2F6B] items-center justify-center">
                <Ionicons name="phone-landscape-outline" size={26} color="#A78BFA" />
              </View>
              <Text className="text-2xl font-bold text-white text-center">
                Landscape Chat Style
              </Text>
              <Text className="text-sm text-[#9C9CB5] text-center leading-5">
                Pick how YouTube watch party chat opens when your phone is horizontal. You can
                change this anytime in Settings.
              </Text>
            </View>

            <View className="gap-3">
              <Pressable
                className={`p-4 rounded-2xl border gap-1 ${
                  youtubeOption === "OPTION_A_HIDE_VIDEO"
                    ? "bg-[#261C45] border-[#7C3AED]"
                    : "bg-[#161624] border-[#252538]"
                }`}
                onPress={() => {
                  void handleChooseYoutubeOption("OPTION_A_HIDE_VIDEO");
                }}
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-bold text-white">Stay in landscape overlay</Text>
                  {youtubeOption === "OPTION_A_HIDE_VIDEO" ? (
                    <Ionicons name="checkmark-circle" size={18} color="#A78BFA" />
                  ) : null}
                </View>
                <Text className="text-xs text-[#9C9CB5] leading-4">
                  Opens horizontal chat over the screen while typing, then returns right back to
                  fullscreen video.
                </Text>
              </Pressable>

              <Pressable
                className={`p-4 rounded-2xl border gap-1 ${
                  youtubeOption === "OPTION_B_AUTO_ROTATE_PORTRAIT"
                    ? "bg-[#261C45] border-[#7C3AED]"
                    : "bg-[#161624] border-[#252538]"
                }`}
                onPress={() => {
                  void handleChooseYoutubeOption("OPTION_B_AUTO_ROTATE_PORTRAIT");
                }}
              >
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-bold text-white">
                    Auto-rotate to portrait split-view
                  </Text>
                  {youtubeOption === "OPTION_B_AUTO_ROTATE_PORTRAIT" ? (
                    <Ionicons name="checkmark-circle" size={18} color="#A78BFA" />
                  ) : null}
                </View>
                <Text className="text-xs text-[#9C9CB5] leading-4">
                  Rotates to portrait so the video stays visible at the top with chat and keyboard
                  below.
                </Text>
              </Pressable>
            </View>

            <Pressable
              testID="onboarding-continue-button"
              className="h-[50px] rounded-2xl bg-[#7C3AED] flex-row items-center justify-center gap-2"
              onPress={() => setStep(2)}
            >
              <Text className="text-base font-bold text-white">Continue</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </Pressable>
          </>
        ) : (
          <>
            <View className="items-center gap-2.5">
              <View className="w-14 h-14 rounded-2xl bg-[#261C45] border border-[#3B2F6B] items-center justify-center">
                <Ionicons name="person-outline" size={26} color="#A78BFA" />
              </View>
              <Text className="text-2xl font-bold text-white text-center">
                What should friends call you?
              </Text>
              <Text className="text-sm text-[#9C9CB5] text-center leading-5">
                Saved locally on this device and shown whenever you chat in rooms. You can update it
                anytime in Settings.
              </Text>
            </View>

            <View className="bg-[#161624] border border-[#242436] rounded-2xl p-5 gap-3.5">
              <Text className="text-xs font-semibold uppercase tracking-wider text-[#A78BFA]">
                Your display name
              </Text>
              <TextInput
                testID="welcome-display-name-input"
                className="h-[48px] py-0 px-4 rounded-xl bg-[#10101A] border border-[#2A2A40] text-white text-[15px]"
                style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
                textAlignVertical="center"
                placeholder="e.g. Alex"
                placeholderTextColor="#6E6E85"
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
                <Text className="text-xs text-[#FCA5A5]" accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}

              <Pressable
                testID="welcome-display-name-submit"
                disabled={!canSubmit}
                className={`h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
                  canSubmit ? "bg-[#7C3AED]" : "bg-[#312554]"
                }`}
                onPress={() => {
                  void handleSubmit();
                }}
              >
                {isSaving ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text className="text-base font-bold text-white">Start Listening</Text>
                )}
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
