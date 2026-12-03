import crypto from 'node:crypto';
import type { AuthTokenRequest, AuthTokenResponse } from '../../types/contracts.js';
import {
  DomainError,
  MAX_OTP_ATTEMPTS,
  OTP_LIFETIME_MS,
  OTP_RESEND_DELAY_MS,
  assertValidEmail,
  assertValidSignUpCredentials,
  generateSixDigitOtp,
  hashPassword,
  normalizeEmail,
  verifyPassword,
  type UserRecord,
} from '../../enterprise-business-rules/entities/index.js';
import type { IUserRepository } from '../repositories/index.js';
import type { IOtpEmailSender, ITokenService } from '../services/index.js';

async function sendOtp(
  userRepo: IUserRepository,
  emailSender: IOtpEmailSender,
  email: string,
): Promise<void> {
  const now = Date.now();
  const previous = await userRepo.getOtp(email);
  const retryAt = previous ? previous.expiresAtMs - OTP_LIFETIME_MS + OTP_RESEND_DELAY_MS : 0;
  if (now < retryAt) {
    const seconds = Math.ceil((retryAt - now) / 1000);
    throw new DomainError(
      429,
      'OTP_RATE_LIMITED',
      `Please wait ${seconds} seconds before requesting another code.`,
    );
  }
  let code = generateSixDigitOtp();
  while (previous?.code === code) {
    code = generateSixDigitOtp();
  }
  await userRepo.saveOtp({
    email,
    code,
    expiresAtMs: now + OTP_LIFETIME_MS,
    failedAttempts: 0,
  });
  try {
    await emailSender.sendOtp(email, code);
  } catch {
    await userRepo.consumeOtp(email, code, Date.now());
    throw new DomainError(
      503,
      'EMAIL_DELIVERY_FAILED',
      'Could not send the verification email. Please try again later.',
    );
  }
}

/** UC-01: Register account and issue a 6-digit email verification OTP. */
export class SignUpUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly emailSender: IOtpEmailSender,
  ) {}

  async execute(input: {
    email?: string;
    username?: string;
    password?: string;
  }): Promise<{ message: string; email: string }> {
    const normalizedEmail = assertValidSignUpCredentials(input.email, input.password);
    const existing = await this.userRepo.findByEmail(normalizedEmail);
    if (existing) {
      if (!existing.isVerified) {
        throw new DomainError(
          409,
          'ACCOUNT_UNVERIFIED',
          'This email is awaiting verification. Enter your code or request a new one.',
        );
      }
      throw new DomainError(409, 'EMAIL_ALREADY_EXISTS', 'This email is already registered.');
    }
    const username = typeof input.username === 'string' ? input.username.trim() : '';
    if (username.length > 64) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Username must be at most 64 characters.');
    }
    const user: UserRecord = {
      id: crypto.randomUUID(),
      username: username || normalizedEmail.split('@')[0].slice(0, 64),
      email: normalizedEmail,
      passwordHash: hashPassword(input.password!),
      isVerified: false,
      avatarUrl: null,
    };
    await this.userRepo.saveUser(user);

    await sendOtp(this.userRepo, this.emailSender, normalizedEmail);
    return { message: 'Verification code sent.', email: normalizedEmail };
  }
}

export class ResendSignUpOtpUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly emailSender: IOtpEmailSender,
  ) {}

  async execute(input: { email?: string }): Promise<{ message: string; email: string }> {
    const email = assertValidEmail(input.email);
    const user = await this.userRepo.findByEmail(email);
    if (!user || user.isVerified) {
      throw new DomainError(
        400,
        'INVALID_REQUEST',
        'No account is awaiting verification for this email.',
      );
    }
    await sendOtp(this.userRepo, this.emailSender, email);
    return { message: 'Verification code sent.', email };
  }
}

/** UC-01: Verify 6-digit OTP and activate user account. */
export class VerifyOtpUseCase {
  constructor(
    private readonly userRepo: IUserRepository,
    private readonly tokenService: ITokenService,
  ) {}

  async execute(input: { email?: string; otp_code?: string }): Promise<AuthTokenResponse> {
    const normalizedEmail = assertValidEmail(input.email);
    if (typeof input.otp_code !== 'string' || !/^\d{6}$/.test(input.otp_code)) {
      throw new DomainError(400, 'INVALID_OTP', 'Enter the 6-digit verification code.');
    }
    const pending = await this.userRepo.getOtp(normalizedEmail);
    const user = await this.userRepo.findByEmail(normalizedEmail);

    if (!pending || !user || user.isVerified || pending.expiresAtMs <= Date.now()) {
      throw new DomainError(400, 'INVALID_OTP', 'This code has expired. Request a new code.');
    }
    if ((pending.failedAttempts ?? 0) >= MAX_OTP_ATTEMPTS) {
      throw new DomainError(400, 'INVALID_OTP', 'Too many attempts. Request a new code.');
    }
    if (pending.code !== input.otp_code) {
      await this.userRepo.recordFailedOtpAttempt(normalizedEmail, pending.code);
      throw new DomainError(400, 'INVALID_OTP', 'Incorrect code. Please try again.');
    }
    if (!(await this.userRepo.consumeOtp(normalizedEmail, input.otp_code, Date.now()))) {
      throw new DomainError(
        400,
        'INVALID_OTP',
        'This code is no longer valid. Request a new code.',
      );
    }

    const verifiedUser = { ...user, isVerified: true };
    await this.userRepo.saveUser(verifiedUser);
    return this.tokenService.signAuthTokens(verifiedUser);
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
      if (
        !user ||
        !user.isVerified ||
        typeof body.password !== 'string' ||
        !verifyPassword(body.password, user.passwordHash)
      ) {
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
