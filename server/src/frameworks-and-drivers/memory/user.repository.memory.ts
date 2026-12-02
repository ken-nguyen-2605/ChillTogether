import type { OtpRecord, UserRecord } from '../../enterprise-business-rules/entities/index.js';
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
}
