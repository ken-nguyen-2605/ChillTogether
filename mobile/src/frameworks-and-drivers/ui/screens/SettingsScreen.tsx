import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { RoomController } from "@interface/controllers/room.controller";
import {
  MAX_DISPLAY_NAME_LENGTH,
  normalizeDisplayName,
} from "../../repositories/local/display-name.store";

export interface SettingsScreenProps {
  controller: RoomController;
  displayName: string;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
}

export function SettingsScreen({
  controller,
  displayName,
  onUpdateDisplayName,
}: SettingsScreenProps): React.JSX.Element {
  const [syncedDisplayName, setSyncedDisplayName] = useState(displayName);
  const [draftName, setDraftName] = useState(displayName);
  const [nameError, setNameError] = useState("");
  const [isSavingName, setIsSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [youtubeChatOption, setYoutubeChatOption] =
    useState<YoutubeLandscapeChatOption>("OPTION_A_HIDE_VIDEO");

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

  useEffect(() => {
    let active = true;
    controller
      .getYoutubeChatOption()
      .then((option) => {
        if (active) setYoutubeChatOption(option);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [controller]);

  async function handleSelectOption(option: YoutubeLandscapeChatOption): Promise<void> {
    setYoutubeChatOption(option);
    await controller.setYoutubeChatOption(option).catch(() => {});
  }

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
      className="flex-1 bg-[#0A0A0A]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      showsVerticalScrollIndicator={false}
    >
      <View className="gap-1">
        <Text className="text-2xl font-bold text-white">Settings</Text>
        <Text className="text-sm text-[#A3A3A3]">
          Manage your display name and watch party preferences.
        </Text>
      </View>

      <View className="bg-[#141414] rounded-2xl p-4 gap-3">
        <View className="flex-row items-center gap-3">
          <View className="w-12 h-12 rounded-2xl bg-[#262626] items-center justify-center">
            <Text className="text-xl font-bold text-white">
              {(displayName.trim() || "G").slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-semibold text-white" numberOfLines={1}>
              {displayName}
            </Text>
            <Text className="text-xs text-[#A3A3A3]">Shown as your name in room chat</Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <TextInput
            testID="settings-display-name-input"
            className="flex-1 h-[44px] py-0 px-3.5 rounded-xl bg-[#1C1C1C] border border-[#262626] text-white text-[15px]"
            style={{ paddingVertical: 0, lineHeight: undefined, includeFontPadding: false }}
            textAlignVertical="center"
            placeholder="Enter your display name"
            placeholderTextColor="#737373"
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
              canSaveName ? "bg-white" : "bg-[#262626]"
            }`}
            onPress={() => {
              void handleSaveDisplayName();
            }}
          >
            {isSavingName ? (
              <ActivityIndicator size="small" color="#0A0A0A" />
            ) : (
              <Text
                className={`text-sm font-bold ${canSaveName ? "text-[#0A0A0A]" : "text-[#737373]"}`}
              >
                Save
              </Text>
            )}
          </Pressable>
        </View>

        {nameError ? (
          <Text className="text-xs text-[#FCA5A5]" accessibilityRole="alert">
            {nameError}
          </Text>
        ) : nameSaved ? (
          <View className="flex-row items-center gap-1.5">
            <Ionicons name="checkmark-circle" size={14} color="#4ADE80" />
            <Text className="text-xs font-semibold text-[#86EFAC]">Display name updated</Text>
          </View>
        ) : null}
      </View>

      <View className="bg-[#141414] rounded-2xl p-4 gap-3">
        <Text className="text-sm font-semibold text-white">Landscape Chat Behavior (YouTube)</Text>
        <Pressable
          className={`p-3.5 rounded-xl border flex-row items-center gap-3 ${
            youtubeChatOption === "OPTION_A_HIDE_VIDEO"
              ? "bg-[#1C1C1C] border-[#FF6B4A]/60"
              : "bg-[#0F0F0F] border-[#222222]"
          }`}
          onPress={() => {
            void handleSelectOption("OPTION_A_HIDE_VIDEO");
          }}
        >
          <Ionicons
            name={
              youtubeChatOption === "OPTION_A_HIDE_VIDEO" ? "checkmark-circle" : "ellipse-outline"
            }
            size={20}
            color={youtubeChatOption === "OPTION_A_HIDE_VIDEO" ? "#FF6B4A" : "#525252"}
          />
          <View className="flex-1">
            <Text className="text-sm font-semibold text-white">Stay in landscape overlay</Text>
            <Text className="text-xs text-[#A3A3A3] mt-0.5">
              Opens chat horizontally over the screen while typing.
            </Text>
          </View>
        </Pressable>
        <Pressable
          className={`p-3.5 rounded-xl border flex-row items-center gap-3 ${
            youtubeChatOption === "OPTION_B_AUTO_ROTATE_PORTRAIT"
              ? "bg-[#1C1C1C] border-[#FF6B4A]/60"
              : "bg-[#0F0F0F] border-[#222222]"
          }`}
          onPress={() => {
            void handleSelectOption("OPTION_B_AUTO_ROTATE_PORTRAIT");
          }}
        >
          <Ionicons
            name={
              youtubeChatOption === "OPTION_B_AUTO_ROTATE_PORTRAIT"
                ? "checkmark-circle"
                : "ellipse-outline"
            }
            size={20}
            color={youtubeChatOption === "OPTION_B_AUTO_ROTATE_PORTRAIT" ? "#FF6B4A" : "#525252"}
          />
          <View className="flex-1">
            <Text className="text-sm font-semibold text-white">
              Auto-rotate to portrait split-view
            </Text>
            <Text className="text-xs text-[#A3A3A3] mt-0.5">
              Keeps the video visible at the top with the keyboard below.
            </Text>
          </View>
        </Pressable>
      </View>
    </ScrollView>
  );
}
