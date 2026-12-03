import React, { useRef, useState } from "react";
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
import type { AuthSessionResult } from "@application/repositories";
import type { AuthController } from "@interface/controllers/auth.controller";

interface LoginScreenProps {
  controller: AuthController;
  onAuthenticated: (session: AuthSessionResult) => void;
  onSignUp: () => void;
  onCancel: () => void;
}

const INPUT_CLASS =
  "bg-[#161624] border border-[#2A2A40] rounded-xl px-4 py-3.5 text-white text-base";

export function LoginScreen({
  controller,
  onAuthenticated,
  onSignUp,
  onCancel,
}: LoginScreenProps): React.JSX.Element {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);

  async function handleLogin(): Promise<void> {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const session = await controller.login(email, password);
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-[#0B0B12]"
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerClassName="px-5 pt-4 pb-8 gap-6"
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          className="min-h-[44px] flex-row items-center gap-1 self-start"
          disabled={busy}
          onPress={onCancel}
        >
          <Ionicons name="chevron-back" size={20} color="#B7A4F5" />
          <Text className="text-sm text-[#B7A4F5]">Back</Text>
        </Pressable>

        <View className="gap-3">
          <View className="w-14 h-14 rounded-2xl bg-[#261C45] items-center justify-center">
            <Ionicons name="log-in-outline" size={28} color="#A78BFA" />
          </View>
          <Text className="text-3xl font-bold text-white">Welcome back</Text>
          <Text className="text-sm text-[#9C9CB5] leading-5">
            Sign in to keep listening and watching together.
          </Text>
        </View>

        <View className="gap-4">
          <View className="gap-2">
            <Text className="text-sm font-medium text-[#D4D4E8]">Email</Text>
            <TextInput
              className={INPUT_CLASS}
              accessibilityLabel="Email"
              placeholder="you@example.com"
              placeholderTextColor="#6E6E85"
              value={email}
              onChangeText={setEmail}
              maxLength={255}
              editable={!busy}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="username"
              returnKeyType="next"
              onSubmitEditing={() => passwordInput.current?.focus()}
            />
          </View>

          <View className="gap-2">
            <Text className="text-sm font-medium text-[#D4D4E8]">Password</Text>
            <View className="bg-[#161624] border border-[#2A2A40] rounded-xl flex-row items-center">
              <TextInput
                ref={passwordInput}
                className="flex-1 px-4 py-3.5 text-white text-base"
                accessibilityLabel="Password"
                placeholder="Your password"
                placeholderTextColor="#6E6E85"
                value={password}
                onChangeText={setPassword}
                editable={!busy}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="password"
                autoComplete="current-password"
                returnKeyType="go"
                onSubmitEditing={() => {
                  void handleLogin();
                }}
              />
              <Pressable
                className="min-h-[44px] min-w-[44px] items-center justify-center mr-1"
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                accessibilityRole="button"
                onPress={() => setShowPassword((shown) => !shown)}
              >
                <Ionicons
                  name={showPassword ? "eye-off-outline" : "eye-outline"}
                  size={21}
                  color="#9C9CB5"
                />
              </Pressable>
            </View>
          </View>

          {error ? (
            <View
              className="bg-[#311722] border border-[#633047] rounded-xl p-3"
              accessibilityRole="alert"
            >
              <Text className="text-sm text-[#FCA5A5]">{error}</Text>
            </View>
          ) : null}

          <Pressable
            className={`min-h-[50px] rounded-xl bg-[#7C3AED] flex-row items-center justify-center gap-2 ${busy ? "opacity-60" : ""}`}
            disabled={busy}
            accessibilityRole="button"
            onPress={() => {
              void handleLogin();
            }}
          >
            {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
            <Text className="text-base font-bold text-white">
              {busy ? "Signing in..." : "Sign in"}
            </Text>
          </Pressable>
        </View>

        <Pressable
          className="min-h-[44px] flex-row items-center justify-center gap-1"
          disabled={busy}
          onPress={onSignUp}
        >
          <Text className="text-sm text-[#9C9CB5]">New here?</Text>
          <Text className="text-sm font-semibold text-[#B7A4F5]">Create an account</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
