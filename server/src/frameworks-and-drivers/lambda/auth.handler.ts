import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import type { AuthTokenRequest } from '../../types/contracts.js';
import { DomainError } from '../../enterprise-business-rules/entities/index.js';
import { createServerContainer } from '../container.js';
import { parseJsonBody, runHttpLambda } from './http-adapter.js';

const container = createServerContainer();

/**
 * AWS Lambda handler for Auth domain routes:
 * - POST /api/v1/auth/signup
 * - POST /api/v1/auth/verify-otp
 * - POST /api/v1/auth/token
 */
export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  return runHttpLambda(event, async () => {
    const method = event.requestContext.http.method.toUpperCase();
    const path = event.rawPath;

    if (method === 'POST' && path === '/api/v1/auth/signup') {
      const body = parseJsonBody<{
        email?: string;
        username?: string;
        password?: string;
      }>(event);
      return container.authController.signUp(body);
    }

    if (method === 'POST' && path === '/api/v1/auth/verify-otp') {
      const body = parseJsonBody<{ email?: string; otp_code?: string }>(event);
      return container.authController.verifyOtp(body);
    }

    if (method === 'POST' && path === '/api/v1/auth/resend-otp') {
      return container.authController.resendOtp(parseJsonBody<{ email?: string }>(event));
    }

    if (method === 'POST' && path === '/api/v1/auth/token') {
      const body = parseJsonBody<AuthTokenRequest>(event);
      return container.authController.issueToken(body);
    }

    throw new DomainError(404, 'INVALID_REQUEST', `Unsupported auth route: ${method} ${path}`);
  });
}
