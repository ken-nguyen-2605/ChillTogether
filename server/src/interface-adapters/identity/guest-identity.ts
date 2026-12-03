import { DomainError } from '../../enterprise-business-rules/entities/index.js';

export function resolveGuestId(value: unknown): string {
  if (typeof value !== 'string' || !/^guest_[a-z0-9_-]{8,64}$/.test(value)) {
    throw new DomainError(400, 'INVALID_REQUEST', 'A valid guest identity is required.');
  }
  return value;
}
