import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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

export interface SettingsScreenProps {
  displayName: string;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
  /** Development only: when provided, shows a row that resets local data to test onboarding. */
  onResetLocalData?: () => Promise<void>;
}

export function SettingsScreen({
  displayName,
  onUpdateDisplayName,
  onResetLocalData,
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

  const nameChanged = draftName.trim().replace(/\s+/g, " ") !== displayName;
  const canSaveName = !isSavingName && draftName.trim().length > 0 && nameChanged;
  const nameHelper = nameError
    ? nameError
    : nameSaved
      ? "Display name updated"
      : "Shown next to your messages in room chat.";

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="px-5 pt-3 pb-10 gap-7"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <View className="gap-1">
        <Text className="text-2xl font-bold text-fg">Settings</Text>
        <Text className="text-sm text-fg-muted">Manage your display name and appearance.</Text>
      </View>

      {/* Profile */}
      <View className="gap-2">
        <Text className="px-1 text-[13px] font-semibold text-fg-muted">Display name</Text>
        <View className="bg-surface rounded-2xl flex-row items-center pl-4 pr-2">
          <TextInput
            testID="settings-display-name-input"
            className="flex-1 h-[50px] py-0 text-fg text-[16px]"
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
          {isSavingName ? (
            <View className="w-14 h-9 items-center justify-center">
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : nameChanged ? (
            <Pressable
              testID="settings-display-name-save"
              accessibilityRole="button"
              disabled={!canSaveName}
              hitSlop={6}
              className="h-9 px-3 rounded-lg items-center justify-center active:bg-surface-2"
              onPress={() => {
                void handleSaveDisplayName();
              }}
            >
              <Text
                className={`text-[15px] font-semibold ${
                  canSaveName ? "text-primary" : "text-fg-subtle"
                }`}
              >
                Save
              </Text>
            </Pressable>
          ) : nameSaved ? (
            <View className="w-10 h-9 items-center justify-center">
              <Ionicons name="checkmark" size={20} color={theme.success} />
            </View>
          ) : null}
        </View>
        <Text
          className={`px-1 text-xs ${
            nameError ? "text-danger" : nameSaved ? "text-success" : "text-fg-subtle"
          }`}
          accessibilityRole={nameError ? "alert" : undefined}
        >
          {nameHelper}
        </Text>
      </View>

      {/* Appearance */}
      <View className="gap-2">
        <Text className="px-1 text-[13px] font-semibold text-fg-muted">Appearance</Text>
        <View className="bg-surface rounded-2xl px-4 py-3 flex-row items-center justify-between gap-4">
          <Text className="text-[16px] text-fg">Theme</Text>
          <View className="w-[184px]">
            <AppearancePicker />
          </View>
        </View>
        <Text className="px-1 text-xs text-fg-subtle">Applies to every screen right away.</Text>
      </View>

      {/* Developer (development builds only) */}
      {onResetLocalData ? (
        <View className="gap-2">
          <Text className="px-1 text-[13px] font-semibold text-fg-muted">Developer</Text>
          <Pressable
            testID="settings-reset-local-data"
            accessibilityRole="button"
            className="bg-surface rounded-2xl h-[50px] px-4 flex-row items-center gap-3 active:bg-surface-2"
            onPress={() => {
              Alert.alert("Reset local data?", "You will go back to onboarding.", [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Reset",
                  style: "destructive",
                  onPress: () => {
                    void onResetLocalData();
                  },
                },
              ]);
            }}
          >
            <Ionicons name="refresh" size={18} color={theme.danger} />
            <Text className="flex-1 text-[16px] text-danger">Reset local data</Text>
          </Pressable>
          <Text className="px-1 text-xs text-fg-subtle">
            Clears your name, theme, history and chat cache on this device, then shows onboarding
            again. Only visible in development builds.
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}
