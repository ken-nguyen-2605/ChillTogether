import crypto from 'node:crypto';
import type { AuthTokenRequest, AuthTokenResponse } from '../../types/contracts.js';
import {
  DomainError,
  assertValidSignUpCredentials,
  generateSixDigitOtp,
  hashPassword,
  normalizeEmail,
  type UserRecord,
} from '../../enterprise-business-rules/entities/index.js';
import type { IUserRepository } from '../repositories/index.js';
import type { ITokenService } from '../services/index.js';

/** UC-01: Register account and issue a 6-digit email verification OTP. */
export class SignUpUseCase {
  constructor(private readonly userRepo: IUserRepository) {}

  async execute(input: {
    email?: string;
    username?: string;
    password?: string;
  }): Promise<{ message: string; email: string }> {
    const normalizedEmail = assertValidSignUpCredentials(input.email, input.password);
    const user: UserRecord = {
      id: `usr_${crypto.randomBytes(4).toString('hex')}`,
      username: input.username?.trim() || normalizedEmail.split('@')[0],
      email: normalizedEmail,
      passwordHash: hashPassword(input.password!),
      isVerified: false,
      avatarUrl: null,
    };
    await this.userRepo.saveUser(user);

    const code = generateSixDigitOtp();
    await this.userRepo.saveOtp({
      email: normalizedEmail,
      code,
      expiresAtMs: Date.now() + 10 * 60_000,
    });

    return { message: 'Verification OTP generated.', email: normalizedEmail };
  }
}

/** UC-01: Verify 6-digit OTP and activate user account. */
export class VerifyOtpUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly tokenService: ITokenService,
  ) {}

  async execute(input: { email?: string; otp_code?: string }): Promise<AuthTokenResponse> {
    const normalizedEmail = normalizeEmail(input.email ?? '');
    const pending = await this.userRepo.getOtp(normalizedEmail);
    const user = await this.userRepo.findByEmail(normalizedEmail);

    if (!pending || !user || pending.code !== input.otp_code || pending.expiresAtMs < Date.now()) {
      throw new DomainError(400, 'INVALID_OTP', 'Invalid or expired 6-digit OTP code.');
    }

    user.isVerified = true;
    await this.userRepo.saveUser(user);
    await this.userRepo.deleteOtp(normalizedEmail);
    return this.tokenService.signAuthTokens(user);
  }
}

/** UC-02: Authenticate via Email/Password or Refresh Token. */
export class IssueAuthTokenUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly tokenService: ITokenService,
  ) {}

  async execute(body: AuthTokenRequest): Promise<AuthTokenResponse> {
    if (body.grant_type === 'password') {
      const normalizedEmail = normalizeEmail(body.email ?? '');
      const user = await this.userRepo.findByEmail(normalizedEmail);
      const expectedHash = body.password ? hashPassword(body.password) : '';
      if (!user || !user.isVerified || user.passwordHash !== expectedHash) {
        throw new DomainError(401, 'AUTH_ERROR', 'Invalid credentials or unverified account.');
      }
      return this.tokenService.signAuthTokens(user);
    }

    if (body.grant_type === 'refresh_token' && body.refresh_token) {
      const { userId } = this.tokenService.verifyRefreshToken(body.refresh_token);
      const user = await this.userRepo.findById(userId);
      if (!user) {
        throw new DomainError(401, 'TOKEN_EXPIRED', 'Invalid refresh token.');
      }
      return this.tokenService.signAuthTokens(user);
    }

    throw new DomainError(400, 'INVALID_REQUEST', 'Unsupported or incomplete grant_type.');
  }
}
