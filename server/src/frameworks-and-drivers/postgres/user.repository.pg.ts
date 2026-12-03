import type { Pool } from 'pg';
import {
  DomainError,
  MAX_OTP_ATTEMPTS,
  type OtpRecord,
  type UserRecord,
} from '../../enterprise-business-rules/entities/index.js';
import type { IUserRepository } from '../../application-business-rules/repositories/index.js';

interface UserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string | null;
  is_verified: boolean;
  avatar_url: string | null;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapUser(row: UserRow | undefined): UserRecord | null {
  return row
    ? {
        id: row.id,
        username: row.username,
        email: row.email,
        passwordHash: row.password_hash ?? '',
        isVerified: row.is_verified,
        avatarUrl: row.avatar_url,
      }
    : null;
}

export class PostgresUserRepository implements IUserRepository {
  private schemaReady: Promise<void> | null = null;

  constructor(private readonly pool: Pool) {}

  private async ensureSchema(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = this.pool
        .query(
          `
        CREATE TABLE IF NOT EXISTS users (
          id UUID PRIMARY KEY,
          username VARCHAR(64) NOT NULL,
          email VARCHAR(255) NOT NULL UNIQUE,
          password_hash TEXT,
          avatar_url TEXT,
          is_verified BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS email_otps (
          email VARCHAR(255) PRIMARY KEY,
          otp_code CHAR(6) NOT NULL,
          expires_at TIMESTAMPTZ NOT NULL,
          failed_attempts INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE email_otps ADD COLUMN IF NOT EXISTS failed_attempts INTEGER NOT NULL DEFAULT 0;
      `,
        )
        .then(() => {})
        .catch((err) => {
          this.schemaReady = null;
          throw err;
        });
    }
    await this.schemaReady;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    await this.ensureSchema();
    const result = await this.pool.query<UserRow>('SELECT * FROM users WHERE email = $1', [
      email.toLowerCase(),
    ]);
    return mapUser(result.rows[0]);
  }

  async findById(userId: string): Promise<UserRecord | null> {
    if (!UUID_PATTERN.test(userId)) {
      return null;
    }
    await this.ensureSchema();
    const result = await this.pool.query<UserRow>('SELECT * FROM users WHERE id = $1', [userId]);
    return mapUser(result.rows[0]);
  }

  async saveUser(user: UserRecord): Promise<void> {
    await this.ensureSchema();
    try {
      await this.pool.query(
        `
        INSERT INTO users (id, username, email, password_hash, is_verified, avatar_url)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO UPDATE SET username = EXCLUDED.username,
          email = EXCLUDED.email, password_hash = EXCLUDED.password_hash,
          is_verified = EXCLUDED.is_verified, avatar_url = EXCLUDED.avatar_url
      `,
        [
          user.id,
          user.username,
          user.email.toLowerCase(),
          user.passwordHash,
          user.isVerified,
          user.avatarUrl,
        ],
      );
    } catch (err) {
      if ((err as { code?: string }).code === '23505') {
        throw new DomainError(409, 'EMAIL_ALREADY_EXISTS', 'This email is already registered.');
      }
      throw err;
    }
  }

  async saveOtp(otp: OtpRecord): Promise<void> {
    await this.ensureSchema();
    await this.pool.query(
      `
      INSERT INTO email_otps (email, otp_code, expires_at, failed_attempts)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (email) DO UPDATE SET otp_code = EXCLUDED.otp_code,
        expires_at = EXCLUDED.expires_at, failed_attempts = EXCLUDED.failed_attempts
    `,
      [otp.email.toLowerCase(), otp.code, new Date(otp.expiresAtMs), otp.failedAttempts ?? 0],
    );
  }

  async getOtp(email: string): Promise<OtpRecord | null> {
    await this.ensureSchema();
    const result = await this.pool.query<{
      email: string;
      otp_code: string;
      expires_at: Date;
      failed_attempts: number;
    }>('SELECT * FROM email_otps WHERE email = $1', [email.toLowerCase()]);
    const row = result.rows[0];
    return row
      ? {
          email: row.email,
          code: row.otp_code,
          expiresAtMs: new Date(row.expires_at).getTime(),
          failedAttempts: row.failed_attempts,
        }
      : null;
  }

  async deleteOtp(email: string): Promise<void> {
    await this.ensureSchema();
    await this.pool.query('DELETE FROM email_otps WHERE email = $1', [email.toLowerCase()]);
  }

  async consumeOtp(email: string, code: string, nowMs: number): Promise<boolean> {
    await this.ensureSchema();
    const result = await this.pool.query(
      `
      DELETE FROM email_otps WHERE email = $1 AND otp_code = $2
        AND expires_at > $3 AND failed_attempts < $4 RETURNING email
    `,
      [email.toLowerCase(), code, new Date(nowMs), MAX_OTP_ATTEMPTS],
    );
    return (result.rowCount ?? 0) > 0;
  }

  async recordFailedOtpAttempt(email: string, code: string): Promise<void> {
    await this.ensureSchema();
    await this.pool.query(
      `
      UPDATE email_otps SET failed_attempts = failed_attempts + 1
      WHERE email = $1 AND otp_code = $2 AND failed_attempts < $3
    `,
      [email.toLowerCase(), code, MAX_OTP_ATTEMPTS],
    );
  }
}
