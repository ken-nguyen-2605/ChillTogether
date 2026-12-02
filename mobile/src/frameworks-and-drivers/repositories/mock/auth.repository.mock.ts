import * as SecureStore from "expo-secure-store";
import { User, type YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult, IAuthRepository } from "@application/repositories";

const SECURE_PREF_YT_CHAT_KEY = "chilltogether_yt_landscape_chat";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of IAuthRepository
 * for local UI development and testing without a live backend.
 */
export class MockAuthRepository implements IAuthRepository {
  private youtubeChatPreference: YoutubeLandscapeChatOption = "OPTION_A_HIDE_VIDEO";

  async requestEmailOtp(_email: string, _username: string, _password: string): Promise<void> {
    // No-op in mock mode.
  }

  async verifyEmailOtp(email: string, _otpCode: string): Promise<AuthSessionResult> {
    return this.buildSession(email);
  }

  async loginWithPassword(email: string, _password: string): Promise<AuthSessionResult> {
    return this.buildSession(email);
  }

  async loginWithGoogleOAuth(_idToken: string): Promise<AuthSessionResult> {
    return this.buildSession("demo@chilltogether.app");
  }

  async getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption> {
    try {
      const stored = await SecureStore.getItemAsync(SECURE_PREF_YT_CHAT_KEY);
      if (stored === "OPTION_A_HIDE_VIDEO" || stored === "OPTION_B_AUTO_ROTATE_PORTRAIT") {
        this.youtubeChatPreference = stored;
        return stored;
      }
    } catch {
      // Fallback to in-memory preference when SecureStore is unavailable.
    }
    return this.youtubeChatPreference;
  }

  async saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void> {
    this.youtubeChatPreference = option;
    try {
      await SecureStore.setItemAsync(SECURE_PREF_YT_CHAT_KEY, option);
    } catch {
      // No-op when SecureStore is unavailable.
    }
  }

  private buildSession(email: string): AuthSessionResult {
    const safeEmail = email.includes("@") ? email : "demo@chilltogether.app";
    return {
      accessToken: "mock-access-token",
      refreshToken: "mock-refresh-token",
      expiresIn: 3600,
      user: new User({
        id: "user_mock_1",
        username: safeEmail.split("@")[0],
        email: safeEmail,
        avatarUrl: null,
        isVerified: true,
        youtubeChatPreference: this.youtubeChatPreference,
      }),
    };
  }
}
