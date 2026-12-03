import * as SecureStore from "expo-secure-store";
import type { YoutubeLandscapeChatOption } from "@enterprise/entities";
import type { AuthSessionResult, IAuthRepository } from "@application/repositories";
import { mapUserDtoToEntity, type RawUserDto } from "@interface/mappers/dto-mappers";
import { ApiClient } from "../../network/api-client";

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

  constructor(private readonly api: ApiClient) {}

  async requestEmailOtp(email: string, username: string, password: string): Promise<void> {
    await this.api.request("/api/v1/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, username, password }),
    });
  }

  async verifyEmailOtp(email: string, otpCode: string): Promise<AuthSessionResult> {
    const dto = await this.api.request<AuthTokenResponseDto>("/api/v1/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ email, otp_code: otpCode }),
    });
    return this.persistTokensAndMap(dto);
  }

  async resendEmailOtp(email: string): Promise<void> {
    await this.api.request("/api/v1/auth/resend-otp", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  async loginWithPassword(email: string, password: string): Promise<AuthSessionResult> {
    const dto = await this.api.request<AuthTokenResponseDto>("/api/v1/auth/token", {
      method: "POST",
      body: JSON.stringify({ grant_type: "password", email, password }),
    });
    return this.persistTokensAndMap(dto);
  }

  async loginWithGoogleOAuth(idToken: string): Promise<AuthSessionResult> {
    const dto = await this.api.request<AuthTokenResponseDto>("/api/v1/auth/token", {
      method: "POST",
      body: JSON.stringify({ grant_type: "google_oauth", id_token: idToken }),
    });
    return this.persistTokensAndMap(dto);
  }

  async getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption> {
    try {
      const stored = await SecureStore.getItemAsync(SECURE_PREF_YT_CHAT_KEY);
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
      await SecureStore.setItemAsync(SECURE_PREF_YT_CHAT_KEY, option);
    } catch {
      // No-op when running outside native SecureStore runtime.
    }
  }

  private async persistTokensAndMap(dto: AuthTokenResponseDto): Promise<AuthSessionResult> {
    this.api.setAccessToken(dto.access_token);
    try {
      await SecureStore.setItemAsync(SECURE_ACCESS_TOKEN_KEY, dto.access_token);
      await SecureStore.setItemAsync(SECURE_REFRESH_TOKEN_KEY, dto.refresh_token);
    } catch {
      // Keep in-memory token active if native keychain is unavailable.
    }
    return {
      accessToken: dto.access_token,
      refreshToken: dto.refresh_token,
      expiresIn: dto.expires_in,
      user: mapUserDtoToEntity(dto.user),
    };
  }
}
