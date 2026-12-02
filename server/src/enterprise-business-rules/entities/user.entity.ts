import crypto from 'node:crypto';
import { DomainError } from './domain-error.js';

/**
 * Layer 1 (Enterprise Business Rules): User and OTP entities + credential invariants.
 */

export interface UserRecord {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  isVerified: boolean;
  avatarUrl: string | null;
}

export interface OtpRecord {
  email: string;
  code: string;
  expiresAtMs: number;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex');
}

export function assertValidSignUpCredentials(email?: string, password?: string): string {
  const normalized = normalizeEmail(email ?? '');
  if (!normalized || !normalized.includes('@') || !password || password.length < 6) {
    throw new DomainError(
      400,
      'INVALID_REQUEST',
      'Valid email and password (>= 6 chars) are required.',
    );
  }
  return normalized;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}
