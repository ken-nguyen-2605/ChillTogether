import { User, type YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult, IAuthRepository } from "@application/repositories";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of IAuthRepository
 * for local UI development and testing without a live backend.
 */
export class MockAuthRepository implements IAuthRepository {
  private youtubeChatPreference: YoutubeLandscapeChatOption = "OPTION_B_AUTO_ROTATE_PORTRAIT";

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
    return this.youtubeChatPreference;
  }

  async saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void> {
    this.youtubeChatPreference = option;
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
