import { DomainError } from '../../enterprise-business-rules/entities/index.js';
import type { ITokenService } from '../../application-business-rules/services/index.js';

const DEV_GUEST_ID_PATTERN = /^usr_[a-zA-Z0-9_-]{3,48}$/;

/**
 * Layer 3 (Interface Adapters): Extracts and validates bearer JWT or optional dev guest access.
 */
export function resolveAuthenticatedUserId(
  authorizationHeader: string | undefined,
  tokenService: ITokenService,
  allowDevGuestAuth: boolean,
  devGuestIdHeader?: string,
): string {
  if (!authorizationHeader?.startsWith('Bearer ')) {
    if (allowDevGuestAuth) {
      const candidate = devGuestIdHeader?.trim();
      if (candidate && DEV_GUEST_ID_PATTERN.test(candidate)) {
        return candidate;
      }
      return 'usr_dev_guest';
    }
    throw new DomainError(401, 'TOKEN_EXPIRED', 'Missing or invalid bearer token.');
  }

  const token = authorizationHeader.slice('Bearer '.length).trim();
  return tokenService.verifyAccessToken(token).userId;
}
