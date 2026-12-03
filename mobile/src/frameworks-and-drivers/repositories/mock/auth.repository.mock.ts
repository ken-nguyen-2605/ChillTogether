import { User, type YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult, IAuthRepository } from "@application/repositories";
import { AuthSessionStore, type AuthStorage } from "../local/auth-session.store";

const SECURE_PREF_YT_CHAT_KEY = "chilltogether_yt_landscape_chat";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of IAuthRepository
 * for local UI development and testing without a live backend.
 */
export class MockAuthRepository implements IAuthRepository {
  private readonly signUps = new Map<
    string,
    { username: string; password: string; expiresAt: number; verified: boolean }
  >();
  private youtubeChatPreference: YoutubeLandscapeChatOption = "OPTION_A_HIDE_VIDEO";
  private readonly sessionStore: AuthSessionStore;

  constructor(private readonly storage: AuthStorage) {
    this.sessionStore = new AuthSessionStore(storage, "chilltogether_mock_auth_session");
  }

  async requestEmailOtp(email: string, username: string, password: string): Promise<void> {
    const existing = this.signUps.get(email);
    if (existing) {
      throw Object.assign(
        new Error(
          existing.verified
            ? "This email is already registered."
            : "This email is awaiting verification. Enter your code or request a new one.",
        ),
        {
          code: existing.verified ? "EMAIL_ALREADY_EXISTS" : "ACCOUNT_UNVERIFIED",
        },
      );
    }
    this.signUps.set(email, {
      username,
      password,
      expiresAt: Date.now() + 10 * 60_000,
      verified: false,
    });
  }

  async verifyEmailOtp(email: string, otpCode: string): Promise<AuthSessionResult> {
    const pending = this.signUps.get(email);
    if (!pending || pending.verified || pending.expiresAt <= Date.now()) {
      throw new Error("This code has expired. Request a new code.");
    }
    if (otpCode !== "123456") {
      throw new Error("Incorrect code. Please try again.");
    }
    pending.verified = true;
    return this.buildSession(email);
  }

  async resendEmailOtp(email: string): Promise<void> {
    const pending = this.signUps.get(email);
    if (!pending || pending.verified) {
      throw new Error("No account is awaiting verification for this email.");
    }
    pending.expiresAt = Date.now() + 10 * 60_000;
  }

  async loginWithPassword(email: string, password: string): Promise<AuthSessionResult> {
    const account = this.signUps.get(email);
    if (!account || !account.verified || account.password !== password) {
      throw new Error("Incorrect email or password, or this account has not been verified.");
    }
    return this.buildSession(email);
  }

  async loginWithGoogleOAuth(_idToken: string): Promise<AuthSessionResult> {
    return this.buildSession("demo@chilltogether.app");
  }

  async restoreSession(): Promise<AuthSessionResult | null> {
    return this.sessionStore.load();
  }

  async logout(): Promise<void> {
    await this.sessionStore.clear();
  }

  async getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption> {
    try {
      const stored = await this.storage.getItemAsync(SECURE_PREF_YT_CHAT_KEY);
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
      await this.storage.setItemAsync(SECURE_PREF_YT_CHAT_KEY, option);
    } catch {
      // No-op when SecureStore is unavailable.
    }
  }

  private async buildSession(email: string): Promise<AuthSessionResult> {
    const safeEmail = email.includes("@") ? email : "demo@chilltogether.app";
    const session: AuthSessionResult = {
      accessToken: "mock-access-token",
      refreshToken: "mock-refresh-token",
      expiresIn: 3600,
      user: new User({
        id: "user_mock_1",
        username: this.signUps.get(email)?.username || safeEmail.split("@")[0],
        email: safeEmail,
        avatarUrl: null,
        isVerified: true,
        youtubeChatPreference: this.youtubeChatPreference,
      }),
    };
    await this.sessionStore.save(session).catch(() => {});
    return session;
  }
}
