import type { AuthTokenResponse } from '../../types/contracts.js';
import type { UserRecord } from '../../enterprise-business-rules/entities/index.js';

/**
 * Layer 2 (Application Business Rules): Token signing & verification port.
 */
export interface ITokenService {
  signAuthTokens(user: UserRecord): AuthTokenResponse;
  verifyAccessToken(token: string): { userId: string };
  verifyRefreshToken(token: string): { userId: string };
}
