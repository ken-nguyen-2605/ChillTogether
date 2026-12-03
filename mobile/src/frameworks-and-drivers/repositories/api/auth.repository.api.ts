import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult, IAuthRepository } from "@application/repositories";
import { mapUserDtoToEntity, type RawUserDto } from "@interface/mappers/dto-mappers";
import { ApiClient, ApiHttpError } from "../../network/api-client";
import { AuthSessionStore, type AuthStorage } from "../local/auth-session.store";

/**
 * Layer 4 (Frameworks & Drivers): API-backed implementation of IAuthRepository
 * bridging auth endpoints and hardware-backed SecureStore.
 */

const SECURE_PREF_YT_CHAT_KEY = "chilltogether_yt_landscape_chat";
const SECURE_ACCESS_TOKEN_KEY = "chilltogether_access_token";
const SECURE_REFRESH_TOKEN_KEY = "chilltogether_refresh_token";

interface AuthTokenResponseDto {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: RawUserDto;
}

export class ApiAuthRepository implements IAuthRepository {
  private fallbackYtPref: YoutubeLandscapeChatOption = "OPTION_A_HIDE_VIDEO";
  private readonly sessionStore: AuthSessionStore;
  private refreshToken: string | null = null;
  private refreshRequest: Promise<AuthSessionResult> | null = null;
  private sessionVersion = 0;

  constructor(
    private readonly api: ApiClient,
    private readonly storage: AuthStorage,
    private readonly onSessionExpired: () => void = () => {},
  ) {
    this.sessionStore = new AuthSessionStore(storage);
    api.setTokenRefresher(async () => {
      await this.refreshSession();
    });
  }

  async requestEmailOtp(email: string, username: string, password: string): Promise<void> {
    await this.api.request("/api/v1/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, username, password }),
    });
  }

  async verifyEmailOtp(email: string, otpCode: string): Promise<AuthSessionResult> {
    const version = this.sessionVersion;
    const dto = await this.api.request<AuthTokenResponseDto>("/api/v1/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ email, otp_code: otpCode }),
    });
    return this.persistTokensAndMap(dto, version);
  }

  async resendEmailOtp(email: string): Promise<void> {
    await this.api.request("/api/v1/auth/resend-otp", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async loginWithPassword(email: string, password: string): Promise<AuthSessionResult> {
    const version = this.sessionVersion;
    const dto = await this.api.request<AuthTokenResponseDto>("/api/v1/auth/token", {
      method: "POST",
      body: JSON.stringify({ grant_type: "password", email, password }),
    });
    return this.persistTokensAndMap(dto, version);
  }

  async loginWithGoogleOAuth(idToken: string): Promise<AuthSessionResult> {
    const version = this.sessionVersion;
    const dto = await this.api.request<AuthTokenResponseDto>("/api/v1/auth/token", {
      method: "POST",
      body: JSON.stringify({ grant_type: "google_oauth", id_token: idToken }),
    });
    return this.persistTokensAndMap(dto, version);
  }

  async restoreSession(): Promise<AuthSessionResult | null> {
    const version = this.sessionVersion;
    const saved = await this.sessionStore.load();
    // Upgrade tokens saved by the earlier sign-up flow, which had no cached user.
    const legacyRefresh = saved
      ? null
      : await this.storage.getItemAsync(SECURE_REFRESH_TOKEN_KEY).catch(() => null);
    if (version !== this.sessionVersion) return null;
    this.refreshToken = saved?.refreshToken ?? legacyRefresh;
    if (!this.refreshToken) return null;
    if (saved && saved.expiresAtMs > Date.now()) {
      this.api.setAccessToken(saved.accessToken);
      return saved;
    }
    try {
      return await this.refreshSession();
    } catch (err) {
      if (err instanceof ApiHttpError && err.status === 401) return null;
      if (saved && version === this.sessionVersion) {
        this.api.setAccessToken(saved.accessToken);
        return saved;
      }
      throw err;
    }
  }

  async logout(): Promise<void> {
    this.sessionVersion++;
    this.refreshRequest = null;
    await this.sessionStore.clear();
    await Promise.all([
      this.storage.deleteItemAsync(SECURE_ACCESS_TOKEN_KEY),
      this.storage.deleteItemAsync(SECURE_REFRESH_TOKEN_KEY),
    ]);
    this.refreshToken = null;
    this.api.setAccessToken(null);
  }

  private refreshSession(): Promise<AuthSessionResult> {
    if (this.refreshRequest) return this.refreshRequest;
    const version = this.sessionVersion;
    const request = (async () => {
      try {
        if (!this.refreshToken) {
          throw new ApiHttpError(
            401,
            "Your session has expired. Please sign in again.",
            "TOKEN_EXPIRED",
          );
        }
        const dto = await this.api.request<AuthTokenResponseDto>("/api/v1/auth/token", {
          method: "POST",
          body: JSON.stringify({ grant_type: "refresh_token", refresh_token: this.refreshToken }),
        });
        return await this.persistTokensAndMap(dto, version);
      } catch (err) {
        if (err instanceof ApiHttpError && err.status === 401 && version === this.sessionVersion) {
          await this.logout().catch(() => {});
          this.refreshToken = null;
          this.api.setAccessToken(null);
          this.onSessionExpired();
        }
        throw err;
      }
    })();
    this.refreshRequest = request;
    void request
      .finally(() => {
        if (this.refreshRequest === request) this.refreshRequest = null;
      })
      .catch(() => {});
    return request;
  }

  async getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption> {
    try {
      const stored = await this.storage.getItemAsync(SECURE_PREF_YT_CHAT_KEY);
      if (stored === "OPTION_A_HIDE_VIDEO" || stored === "OPTION_B_AUTO_ROTATE_PORTRAIT") {
        return stored;
      }
    } catch {
      // Fallback for non-native web/test runtimes where SecureStore is unavailable.
    }
    return this.fallbackYtPref;
  }

  async saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void> {
    this.fallbackYtPref = option;
    try {
      await this.storage.setItemAsync(SECURE_PREF_YT_CHAT_KEY, option);
    } catch {
      // No-op when running outside native SecureStore runtime.
    }
  }

  private async persistTokensAndMap(
    dto: AuthTokenResponseDto,
    version: number,
  ): Promise<AuthSessionResult> {
    if (version !== this.sessionVersion) {
      throw new Error("Your session changed. Please sign in again.");
    }
    const session: AuthSessionResult = {
      accessToken: dto.access_token,
      refreshToken: dto.refresh_token,
      expiresIn: dto.expires_in,
      user: mapUserDtoToEntity(dto.user),
    };
    this.refreshToken = dto.refresh_token;
    this.api.setAccessToken(dto.access_token);
    try {
      await this.sessionStore.save(session);
    } catch {
      // Keep in-memory token active if native keychain is unavailable.
    }
    if (version !== this.sessionVersion)
      throw new Error("Your session changed. Please sign in again.");
    return session;
  }
}
