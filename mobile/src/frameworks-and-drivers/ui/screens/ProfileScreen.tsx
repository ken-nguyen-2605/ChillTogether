import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { User, YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult } from "@application/repositories";
import type { AuthController } from "@interface/controllers/auth.controller";
import type { RoomController } from "@interface/controllers/room.controller";
import { SignUpScreen } from "./SignUpScreen";

export interface ProfileScreenProps {
  controller: RoomController;
  authController: AuthController;
  currentUser: User | null;
  onSignedUp: (session: AuthSessionResult) => void;
}

export function ProfileScreen({
  controller,
  authController,
  currentUser,
  onSignedUp,
}: ProfileScreenProps): React.JSX.Element {
  const [showSignUp, setShowSignUp] = useState(false);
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

  if (showSignUp) {
    return (
      <SignUpScreen
        controller={authController}
        onCancel={() => setShowSignUp(false)}
        onVerified={(session) => {
          setShowSignUp(false);
          onSignedUp(session);
        }}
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
          Customize how YouTube watch parties behave on your phone.
        </Text>
      </View>

      <View className="bg-[#161624] rounded-2xl p-4 gap-3">
        <Text className="text-lg font-semibold text-white">
          {currentUser ? currentUser.username : "Join ChillTogether"}
        </Text>
        {currentUser ? (
          <Text className="text-sm text-[#9C9CB5]">{currentUser.email} · Verified</Text>
        ) : (
          <>
            <Text className="text-sm text-[#9C9CB5]">Create an account with your email.</Text>
            <Pressable
              className="min-h-[44px] rounded-xl bg-[#7C3AED] items-center justify-center"
              onPress={() => setShowSignUp(true)}
            >
              <Text className="text-sm font-bold text-white">Create account</Text>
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
