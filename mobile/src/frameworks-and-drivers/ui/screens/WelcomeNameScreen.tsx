import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  MAX_DISPLAY_NAME_LENGTH,
  normalizeDisplayName,
} from "../../repositories/local/display-name.store";

export interface WelcomeNameScreenProps {
  onSaveName: (name: string) => Promise<void>;
}

export function WelcomeNameScreen({ onSaveName }: WelcomeNameScreenProps): React.JSX.Element {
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
      className="flex-1 bg-[#0B0B12]"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <View className="flex-1 justify-center px-6 gap-6">
        <View className="items-center gap-3">
          <View className="w-16 h-16 rounded-3xl bg-[#261C45] border border-[#3B2F6B] items-center justify-center">
            <Ionicons name="musical-notes" size={30} color="#A78BFA" />
          </View>
          <Text className="text-2xl font-bold text-white text-center">
            Welcome to ChillTogether
          </Text>
          <Text className="text-sm text-[#9C9CB5] text-center leading-5">
            Enter your display name so friends know who you are when chatting in rooms. You can
            change it anytime in Profile.
          </Text>
        </View>

        <View className="bg-[#161624] border border-[#242436] rounded-2xl p-5 gap-3.5">
          <Text className="text-xs font-semibold uppercase tracking-wider text-[#A78BFA]">
            Your display name
          </Text>
          <TextInput
            testID="welcome-display-name-input"
            className="min-h-[48px] px-4 rounded-xl bg-[#10101A] border border-[#2A2A40] text-white text-base"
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
            className={`min-h-[48px] rounded-xl flex-row items-center justify-center gap-2 ${
              canSubmit ? "bg-[#7C3AED]" : "bg-[#312554]"
            }`}
            onPress={() => {
              void handleSubmit();
            }}
          >
            {isSaving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text className="text-base font-bold text-white">Continue</Text>
            )}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
