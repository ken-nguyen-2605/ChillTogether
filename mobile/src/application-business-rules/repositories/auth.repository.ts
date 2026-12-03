import type { User, YoutubeLandscapeChatOption } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Authentication repository contract and session DTO.
 */

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}

export interface IAuthRepository {
  requestEmailOtp(email: string, username: string, password: string): Promise<void>;
  resendEmailOtp(email: string): Promise<void>;
  verifyEmailOtp(email: string, otpCode: string): Promise<AuthSessionResult>;
  loginWithPassword(email: string, password: string): Promise<AuthSessionResult>;
  loginWithGoogleOAuth(idToken: string): Promise<AuthSessionResult>;
  restoreSession(): Promise<AuthSessionResult | null>;
  logout(): Promise<void>;
  getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption>;
  saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void>;
}
