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
  failedAttempts?: number;
}

export const OTP_LIFETIME_MS = 10 * 60_000;
export const OTP_RESEND_DELAY_MS = 60_000;
export const MAX_OTP_ATTEMPTS = 5;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (/^[a-f0-9]{64}$/.test(storedHash)) {
    const hash = crypto.createHash('sha256').update(password).digest();
    return crypto.timingSafeEqual(hash, Buffer.from(storedHash, 'hex'));
  }
  const [scheme, salt, hash] = storedHash.split(':');
  if (scheme !== 'scrypt' || !salt || !/^[a-f0-9]{128}$/.test(hash ?? '')) {
    return false;
  }
  return crypto.timingSafeEqual(crypto.scryptSync(password, salt, 64), Buffer.from(hash, 'hex'));
}

export function assertValidEmail(email?: string): string {
  const normalized = typeof email === 'string' ? normalizeEmail(email) : '';
  if (normalized.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Enter a valid email address.');
  }
  return normalized;
}

export function assertValidSignUpCredentials(email?: string, password?: string): string {
  const normalized = assertValidEmail(email);
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    throw new DomainError(400, 'INVALID_REQUEST', 'Password must contain 6 to 128 characters.');
  }
  return normalized;
}

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}
