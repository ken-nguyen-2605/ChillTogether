import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { User, YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult } from "@application/repositories";
import type { AuthController } from "@interface/controllers/auth.controller";
import type { RoomController } from "@interface/controllers/room.controller";
import { SignUpScreen } from "./SignUpScreen";
import { LoginScreen } from "./LoginScreen";

export interface ProfileScreenProps {
  controller: RoomController;
  authController: AuthController;
  currentUser: User | null;
  onAuthenticated: (session: AuthSessionResult) => void;
  onLoggedOut: () => void;
}

export function ProfileScreen({
  controller,
  authController,
  currentUser,
  onAuthenticated,
  onLoggedOut,
}: ProfileScreenProps): React.JSX.Element {
  const [authView, setAuthView] = useState<"LOGIN" | "SIGN_UP" | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [youtubeChatOption, setYoutubeChatOption] =
    useState<YoutubeLandscapeChatOption>("OPTION_A_HIDE_VIDEO");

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
        <Text className="text-sm text-[#8E8EA8]">Your account and watch party preferences.</Text>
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
