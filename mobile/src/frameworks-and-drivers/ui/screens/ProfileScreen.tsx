import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { User, YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult } from "@application/repositories";
import type { AuthController } from "@interface/controllers/auth.controller";
import type { RoomController } from "@interface/controllers/room.controller";
import {
  MAX_DISPLAY_NAME_LENGTH,
  normalizeDisplayName,
} from "../../repositories/local/display-name.store";
import { SignUpScreen } from "./SignUpScreen";
import { LoginScreen } from "./LoginScreen";

export interface ProfileScreenProps {
  controller: RoomController;
  authController: AuthController;
  currentUser: User | null;
  displayName: string;
  onUpdateDisplayName: (nextName: string) => Promise<void>;
  onAuthenticated: (session: AuthSessionResult) => void;
  onLoggedOut: () => void;
}

export function ProfileScreen({
  controller,
  authController,
  currentUser,
  displayName,
  onUpdateDisplayName,
  onAuthenticated,
  onLoggedOut,
}: ProfileScreenProps): React.JSX.Element {
  const [authView, setAuthView] = useState<"LOGIN" | "SIGN_UP" | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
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
        if (active) {
          setYoutubeChatOption(option);
        }
      })
      .catch(() => {
        // Default state already set.
      });
    return () => {
      active = false;
    };
  }, [controller]);

  async function handleSelectOption(option: YoutubeLandscapeChatOption): Promise<void> {
    setYoutubeChatOption(option);
    try {
      await controller.setYoutubeChatOption(option);
    } catch {
      // Keep selection responsive even if persistence fails.
    }
  }

  function handleAuthenticated(session: AuthSessionResult): void {
    setAuthView(null);
    onAuthenticated(session);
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

  async function handleLogout(): Promise<void> {
    if (isLoggingOut) return;
    setLogoutError("");
    setIsLoggingOut(true);
    try {
      await authController.logout();
      onLoggedOut();
    } catch {
      setLogoutError("Could not sign out. Please try again.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  if (authView === "LOGIN") {
    return (
      <LoginScreen
        controller={authController}
        onAuthenticated={handleAuthenticated}
        onCancel={() => setAuthView(null)}
        onSignUp={() => setAuthView("SIGN_UP")}
      />
    );
  }

  if (authView === "SIGN_UP") {
    return (
      <SignUpScreen
        controller={authController}
        onCancel={() => setAuthView(null)}
        onVerified={handleAuthenticated}
        onSignIn={() => setAuthView("LOGIN")}
      />
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-[#0B0B12]"
      contentContainerClassName="px-5 pt-3 pb-8 gap-4"
      showsVerticalScrollIndicator={false}
    >
      <View className="gap-1">
        <Text className="text-2xl font-bold text-white">Profile</Text>
        <Text className="text-sm text-[#8E8EA8]">
          Your display name and watch party preferences.
        </Text>
      </View>

      <View className="bg-[#161624] rounded-2xl p-4 gap-3">
        <View className="flex-row items-center gap-3">
          <View className="w-12 h-12 rounded-2xl bg-[#261C45] items-center justify-center">
            <Text className="text-xl font-bold text-[#B7A4F5]">
              {(displayName.trim() || "G").slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-base font-semibold text-white" numberOfLines={1}>
              {displayName}
            </Text>
            <Text className="text-xs text-[#9C9CB5]">Shown as your name in room chat</Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <TextInput
            testID="profile-display-name-input"
            className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-[#10101A] border border-[#2A2A40] text-white text-sm"
            placeholder="Enter your display name"
            placeholderTextColor="#6E6E85"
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
            testID="profile-display-name-save"
            disabled={
              isSavingName ||
              draftName.trim().length === 0 ||
              draftName.trim().replace(/\s+/g, " ") === displayName
            }
            className={`min-h-[44px] px-4 rounded-xl items-center justify-center ${
              !isSavingName &&
              draftName.trim().length > 0 &&
              draftName.trim().replace(/\s+/g, " ") !== displayName
                ? "bg-[#7C3AED]"
                : "bg-[#26203D]"
            }`}
            onPress={() => {
              void handleSaveDisplayName();
            }}
          >
            {isSavingName ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text className="text-sm font-bold text-white">Save</Text>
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

      <View className="bg-[#161624] rounded-2xl p-4 gap-3">
        {currentUser ? (
          <>
            <View className="flex-row items-center gap-3">
              <View className="w-12 h-12 rounded-2xl bg-[#261C45] items-center justify-center">
                <Text className="text-xl font-bold text-[#B7A4F5]">
                  {currentUser.username.slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View className="flex-1 gap-1">
                <Text className="text-lg font-semibold text-white">{currentUser.username}</Text>
                <Text className="text-sm text-[#9C9CB5]">{currentUser.email}</Text>
              </View>
              <Ionicons
                name="checkmark-circle"
                size={22}
                color="#A78BFA"
                accessibilityLabel="Verified account"
              />
            </View>
            {logoutError ? (
              <Text className="text-sm text-[#FCA5A5]" accessibilityRole="alert">
                {logoutError}
              </Text>
            ) : null}
            <Pressable
              className="min-h-[44px] rounded-xl border border-[#2A2A40] flex-row items-center justify-center gap-2"
              disabled={isLoggingOut}
              onPress={() => {
                void handleLogout();
              }}
            >
              {isLoggingOut ? (
                <ActivityIndicator size="small" color="#B7A4F5" />
              ) : (
                <Ionicons name="log-out-outline" size={18} color="#B7A4F5" />
              )}
              <Text className="text-sm font-semibold text-[#B7A4F5]">
                {isLoggingOut ? "Signing out..." : "Sign out"}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text className="text-lg font-semibold text-white">Join ChillTogether</Text>
            <Text className="text-sm text-[#9C9CB5]">
              Sign in or create an account to listen together.
            </Text>
            <Pressable
              className="min-h-[44px] rounded-xl bg-[#7C3AED] items-center justify-center"
              onPress={() => setAuthView("LOGIN")}
            >
              <Text className="text-sm font-bold text-white">Sign in</Text>
            </Pressable>
            <Pressable
              className="min-h-[44px] rounded-xl border border-[#2A2A40] items-center justify-center"
              onPress={() => setAuthView("SIGN_UP")}
            >
              <Text className="text-sm font-semibold text-[#B7A4F5]">Create account</Text>
            </Pressable>
          </>
        )}
      </View>

      <View className="bg-[#161624] rounded-2xl p-4 gap-3">
        <Text className="text-sm font-semibold text-white">Landscape Chat Behavior (YouTube)</Text>

        <Pressable
          className={`p-3.5 rounded-xl border ${
            youtubeChatOption === "OPTION_A_HIDE_VIDEO"
              ? "bg-[#261C45] border-[#7C3AED]"
              : "bg-[#10101A] border-[#252538]"
          }`}
          onPress={() => {
            void handleSelectOption("OPTION_A_HIDE_VIDEO");
          }}
        >
          <Text className="text-sm font-semibold text-white">Stay in landscape overlay</Text>
          <Text className="text-xs text-[#9C9CB5] mt-0.5">
            Opens chat horizontally over the screen while typing.
          </Text>
        </Pressable>

        <Pressable
          className={`p-3.5 rounded-xl border ${
            youtubeChatOption === "OPTION_B_AUTO_ROTATE_PORTRAIT"
              ? "bg-[#261C45] border-[#7C3AED]"
              : "bg-[#10101A] border-[#252538]"
          }`}
          onPress={() => {
            void handleSelectOption("OPTION_B_AUTO_ROTATE_PORTRAIT");
          }}
        >
          <Text className="text-sm font-semibold text-white">
            Auto-rotate to portrait split-view
          </Text>
          <Text className="text-xs text-[#9C9CB5] mt-0.5">
            Keeps the video visible at the top with the keyboard below.
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
