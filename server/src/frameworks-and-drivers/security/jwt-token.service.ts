import jwt from 'jsonwebtoken';
import type { AuthTokenResponse } from '../../types/contracts.js';
import { DomainError, type UserRecord } from '../../enterprise-business-rules/entities/index.js';
import type { ITokenService } from '../../application-business-rules/services/index.js';

/**
 * Layer 4 (Frameworks & Drivers): JWT implementation of ITokenService.
 */
export class JwtTokenService implements ITokenService {
  constructor(private readonly jwtSecret: string) {}

  signAuthTokens(user: UserRecord): AuthTokenResponse {
    const payload = { sub: user.id, email: user.email, username: user.username };
    const accessToken = jwt.sign(payload, this.jwtSecret, { expiresIn: '1h' });
    const refreshToken = jwt.sign({ sub: user.id, type: 'refresh' }, this.jwtSecret, {
      expiresIn: '7d',
    });
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: 3600,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        avatar_url: user.avatarUrl,
      },
    };
  }

  verifyAccessToken(token: string): { userId: string } {
    try {
      const decoded = jwt.verify(token, this.jwtSecret) as { sub?: string; type?: string };
      if (!decoded.sub || decoded.type === 'refresh') {
        throw new DomainError(401, 'TOKEN_EXPIRED', 'Token subject is missing.');
      }
      return { userId: decoded.sub };
    } catch (err) {
      if (err instanceof DomainError) {
        throw err;
      }
      throw new DomainError(401, 'TOKEN_EXPIRED', 'Access token is expired or invalid.');
    }
  }

  verifyRefreshToken(token: string): { userId: string } {
    try {
      const decoded = jwt.verify(token, this.jwtSecret) as { sub?: string; type?: string };
      if (!decoded.sub || decoded.type !== 'refresh') {
        throw new DomainError(401, 'TOKEN_EXPIRED', 'Invalid refresh token.');
      }
      return { userId: decoded.sub };
    } catch (err) {
      if (err instanceof DomainError) {
        throw err;
      }
      throw new DomainError(401, 'TOKEN_EXPIRED', 'Refresh token expired.');
    }
  }
}
