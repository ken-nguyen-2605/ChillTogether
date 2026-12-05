import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  MAX_DISPLAY_NAME_LENGTH,
  normalizeDisplayName,
} from "../../repositories/local/display-name.store";
import { useTheme } from "../theme/ThemeProvider";
import { AppearancePicker } from "../components/AppearancePicker";

export interface SettingsScreenProps {
  displayName: string;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
}

export function SettingsScreen({
  displayName,
  onUpdateDisplayName,
}: SettingsScreenProps): React.JSX.Element {
  const { colors: theme } = useTheme();
  const [syncedDisplayName, setSyncedDisplayName] = useState(displayName);
  const [draftName, setDraftName] = useState(displayName);
  const [nameError, setNameError] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (syncedDisplayName !== displayName) {
    setSyncedDisplayName(displayName);
    setDraftName(displayName);
  }

  useEffect(() => {
    return () => {
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  async function handleSaveDisplayName(): Promise<void> {
    if (isSavingName) return;
    setNameError("");
    setNameSaved(false);
    let normalized: string;
    try {
      normalized = normalizeDisplayName(draftName);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Please enter your display name.");
      return;
    }

    setIsSavingName(true);
    try {
      await onUpdateDisplayName(normalized);
      setDraftName(normalized);
      setNameSaved(true);
      if (savedTimerRef.current) {
        clearTimeout(savedTimerRef.current);
      }
      savedTimerRef.current = setTimeout(() => {
        setNameSaved(false);
        savedTimerRef.current = null;
      }, 2000);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Could not save name. Please try again.");
    } finally {
      setIsSavingName(false);
    }
  }

  const canSaveName =
    !isSavingName &&
    draftName.trim().length > 0 &&
    draftName.trim().replace(/\s+/g, " ") !== displayName;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      showsVerticalScrollIndicator={false}
    >
      <View className="gap-1">
        <Text className="text-2xl font-bold text-fg">Settings</Text>
        <Text className="text-sm text-fg-muted">Manage your display name and appearance.</Text>
      </View>

      <View className="bg-surface rounded-2xl p-4 gap-3">
        <View className="flex-row items-center gap-3">
          <View className="w-12 h-12 rounded-2xl bg-surface-3 items-center justify-center">
            <Text className="text-xl font-bold text-fg">
              {(displayName.trim() || "G").slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-semibold text-fg" numberOfLines={1}>
              {displayName}
            </Text>
            <Text className="text-xs text-fg-muted">Shown as your name in room chat</Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <TextInput
            testID="settings-display-name-input"
            className="flex-1 h-[44px] py-0 px-3.5 rounded-xl bg-surface-2 border border-line text-fg text-[15px]"
            style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
            textAlignVertical="center"
            placeholder="Enter your display name"
            placeholderTextColor={theme.fgSubtle}
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={MAX_DISPLAY_NAME_LENGTH}
            returnKeyType="done"
            value={draftName}
            onChangeText={(text) => {
              setDraftName(text);
              if (nameError) setNameError("");
              if (nameSaved) setNameSaved(false);
            }}
            onSubmitEditing={() => {
              void handleSaveDisplayName();
            }}
          />
          <Pressable
            testID="settings-display-name-save"
            disabled={!canSaveName}
            className={`min-h-[44px] px-4 rounded-xl items-center justify-center ${
              canSaveName ? "bg-fg" : "bg-surface-3"
            }`}
            onPress={() => {
              void handleSaveDisplayName();
            }}
          >
            {isSavingName ? (
              <ActivityIndicator size="small" color={theme.background} />
            ) : (
              <Text
                className={`text-sm font-bold ${canSaveName ? "text-background" : "text-fg-subtle"}`}
              >
                Save
              </Text>
            )}
          </Pressable>
        </View>

        {nameError ? (
          <Text className="text-xs text-danger" accessibilityRole="alert">
            {nameError}
          </Text>
        ) : nameSaved ? (
          <View className="flex-row items-center gap-1.5">
            <Ionicons name="checkmark-circle" size={14} color={theme.success} />
            <Text className="text-xs font-semibold text-success">Display name updated</Text>
          </View>
        ) : null}
      </View>

      <View className="bg-surface rounded-2xl p-4 gap-3">
        <View className="gap-0.5">
          <Text className="text-sm font-semibold text-fg">Appearance</Text>
          <Text className="text-xs text-fg-muted">Choose a light or dark look for the app.</Text>
        </View>
        <AppearancePicker />
      </View>
    </ScrollView>
  );
}
