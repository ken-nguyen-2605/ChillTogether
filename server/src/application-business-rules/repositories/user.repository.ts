import type { OtpRecord, UserRecord } from '../../enterprise-business-rules/entities/index.js';

/**
 * Layer 2 (Application Business Rules): User & OTP persistence contract.
 */
export interface IUserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(userId: string): Promise<UserRecord | null>;
  saveUser(user: UserRecord): Promise<void>;
  saveOtp(otp: OtpRecord): Promise<void>;
  getOtp(email: string): Promise<OtpRecord | null>;
  deleteOtp(email: string): Promise<void>;
  consumeOtp(email: string, code: string, nowMs: number): Promise<boolean>;
  recordFailedOtpAttempt(email: string, code: string): Promise<void>;
}
