import {
  DomainError,
  MAX_OTP_ATTEMPTS,
  type OtpRecord,
  type UserRecord,
} from '../../enterprise-business-rules/entities/index.js';
import type { IUserRepository } from '../../application-business-rules/repositories/index.js';

/**
 * Layer 4 (Frameworks & Drivers): In-memory User & OTP repository for local dev.
 */
export class MemoryUserRepository implements IUserRepository {
  private readonly usersByEmail = new Map<string, UserRecord>();
  private readonly pendingOtps = new Map<string, OtpRecord>();

  async findByEmail(email: string): Promise<UserRecord | null> {
    return this.usersByEmail.get(email.toLowerCase()) ?? null;
  }

  async findById(userId: string): Promise<UserRecord | null> {
    for (const user of this.usersByEmail.values()) {
      if (user.id === userId) {
        return user;
      }
    }
    return null;
  }

  async saveUser(user: UserRecord): Promise<void> {
    const existing = this.usersByEmail.get(user.email.toLowerCase());
    if (existing && existing.id !== user.id) {
      throw new DomainError(409, 'EMAIL_ALREADY_EXISTS', 'This email is already registered.');
    }
    this.usersByEmail.set(user.email.toLowerCase(), user);
  }

  async saveOtp(otp: OtpRecord): Promise<void> {
    this.pendingOtps.set(otp.email.toLowerCase(), otp);
  }

  async getOtp(email: string): Promise<OtpRecord | null> {
    return this.pendingOtps.get(email.toLowerCase()) ?? null;
  }

  async deleteOtp(email: string): Promise<void> {
    this.pendingOtps.delete(email.toLowerCase());
  }

  async consumeOtp(email: string, code: string, nowMs: number): Promise<boolean> {
    const key = email.toLowerCase();
    const otp = this.pendingOtps.get(key);
    if (
      !otp ||
      otp.code !== code ||
      otp.expiresAtMs <= nowMs ||
      (otp.failedAttempts ?? 0) >= MAX_OTP_ATTEMPTS
    ) {
      return false;
    }
    return this.pendingOtps.delete(key);
  }

  async recordFailedOtpAttempt(email: string, code: string): Promise<void> {
    const key = email.toLowerCase();
    const otp = this.pendingOtps.get(key);
    if (otp?.code === code && (otp.failedAttempts ?? 0) < MAX_OTP_ATTEMPTS) {
      this.pendingOtps.set(key, { ...otp, failedAttempts: (otp.failedAttempts ?? 0) + 1 });
    }
  }
}
