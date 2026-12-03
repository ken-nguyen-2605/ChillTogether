import React, { useEffect, useState } from "react";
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

interface SignUpScreenProps {
  controller: AuthController;
  onVerified: (session: AuthSessionResult) => void;
  onCancel: () => void;
  onSignIn: () => void;
}

const INPUT_CLASS =
  "bg-[#161624] border border-[#2A2A40] rounded-xl px-4 py-3.5 text-white text-base";

export function SignUpScreen({
  controller,
  onVerified,
  onCancel,
  onSignIn,
}: SignUpScreenProps): React.JSX.Element {
  const [step, setStep] = useState<"DETAILS" | "OTP">("DETAILS");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [pending, setPending] = useState<"SUBMIT" | "RESEND" | null>(null);
  const [error, setError] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const busy = pending !== null;

  useEffect(() => {
    if (step !== "OTP") {
      return;
    }
    const timer = setInterval(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [step]);

  async function handleSubmit(): Promise<void> {
    if (busy) {
      return;
    }
    setError("");
    setPending("SUBMIT");
    try {
      if (step === "DETAILS") {
        await controller.requestOtp({ email, username, password });
        setStep("OTP");
        setResendSeconds(60);
      } else {
        const session = await controller.verifyOtp(email, otpCode);
        onVerified(session);
      }
    } catch (err) {
      if (err instanceof Error && "code" in err && err.code === "ACCOUNT_UNVERIFIED") {
        setStep("OTP");
      }
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setPending(null);
    }
  }

  async function handleResend(): Promise<void> {
    if (busy || resendSeconds > 0) {
      return;
    }
    setError("");
    setPending("RESEND");
    try {
      await controller.resendOtp(email);
      setOtpCode("");
      setResendSeconds(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send a new code. Please try again.");
    } finally {
      setPending(null);
    }
  }

  function handleBack(): void {
    if (step === "OTP") {
      setStep("DETAILS");
      setOtpCode("");
      setError("");
      return;
    }
    onCancel();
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
          onPress={handleBack}
        >
          <Ionicons name="chevron-back" size={20} color="#B7A4F5" />
          <Text className="text-sm text-[#B7A4F5]">Back</Text>
        </Pressable>

        <View className="gap-3">
          <View className="w-14 h-14 rounded-2xl bg-[#261C45] items-center justify-center">
            <Ionicons
              name={step === "DETAILS" ? "person-add-outline" : "mail-outline"}
              size={28}
              color="#A78BFA"
            />
          </View>
          <Text className="text-3xl font-bold text-white">
            {step === "DETAILS" ? "Create your account" : "Check your email"}
          </Text>
          <Text className="text-sm text-[#9C9CB5] leading-5">
            {step === "DETAILS"
              ? "Sign up to listen and watch together. We'll send a code to verify your email."
              : `Enter the 6-digit code sent to ${email.trim().toLowerCase()}. The code expires in 10 minutes.`}
          </Text>
        </View>

        <View className="gap-4">
          {step === "DETAILS" ? (
            <>
              <View className="gap-2">
                <Text className="text-sm font-medium text-[#D4D4E8]">Username (optional)</Text>
                <TextInput
                  className={INPUT_CLASS}
                  accessibilityLabel="Username"
                  placeholder="Your display name"
                  placeholderTextColor="#6E6E85"
                  value={username}
                  onChangeText={setUsername}
                  maxLength={64}
                  editable={!busy}
                  autoCapitalize="none"
                />
              </View>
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
                  textContentType="emailAddress"
                />
              </View>
              <View className="gap-2">
                <Text className="text-sm font-medium text-[#D4D4E8]">Password</Text>
                <TextInput
                  className={INPUT_CLASS}
                  accessibilityLabel="Password"
                  placeholder="At least 6 characters"
                  placeholderTextColor="#6E6E85"
                  value={password}
                  onChangeText={setPassword}
                  maxLength={128}
                  editable={!busy}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="newPassword"
                />
              </View>
            </>
          ) : (
            <View className="gap-2">
              <Text className="text-sm font-medium text-[#D4D4E8]">Verification code</Text>
              <TextInput
                className={`${INPUT_CLASS} text-center text-3xl tracking-[8px]`}
                accessibilityLabel="Verification code"
                placeholder="000000"
                placeholderTextColor="#6E6E85"
                value={otpCode}
                onChangeText={(value) => setOtpCode(value.replace(/\D/g, ""))}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                editable={!busy}
                autoFocus
              />
            </View>
          )}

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
            onPress={() => {
              void handleSubmit();
            }}
          >
            {pending === "SUBMIT" ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
            <Text className="text-base font-bold text-white">
              {pending === "SUBMIT"
                ? "Please wait..."
                : step === "DETAILS"
                  ? "Send verification code"
                  : "Verify & continue"}
            </Text>
          </Pressable>

          {step === "OTP" ? (
            <Pressable
              className="min-h-[44px] items-center justify-center"
              disabled={busy || resendSeconds > 0}
              onPress={() => {
                void handleResend();
              }}
            >
              <Text
                className={
                  resendSeconds > 0
                    ? "text-sm text-[#74748A]"
                    : "text-sm font-semibold text-[#B7A4F5]"
                }
              >
                {pending === "RESEND"
                  ? "Sending..."
                  : resendSeconds > 0
                    ? `Resend code in ${resendSeconds}s`
                    : "Resend code"}
              </Text>
            </Pressable>
          ) : (
            <Pressable
              className="min-h-[44px] items-center justify-center"
              disabled={busy}
              onPress={() => {
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
                  setError("Enter your email address first.");
                  return;
                }
                setError("");
                setStep("OTP");
              }}
            >
              <Text className="text-sm font-semibold text-[#B7A4F5]">I already have a code</Text>
            </Pressable>
          )}
        </View>
        {step === "DETAILS" ? (
          <Pressable
            className="min-h-[44px] flex-row items-center justify-center gap-1"
            disabled={busy}
            onPress={onSignIn}
          >
            <Text className="text-sm text-[#9C9CB5]">Already have an account?</Text>
            <Text className="text-sm font-semibold text-[#B7A4F5]">Sign in</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
