import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { DomainError } from '../../enterprise-business-rules/entities/index.js';
import { resolveAuthenticatedUserId } from '../../interface-adapters/auth/bearer-auth.js';
import { createServerContainer } from '../container.js';
import { getHeader, runHttpLambda } from './http-adapter.js';

const container = createServerContainer();

/**
 * AWS Lambda handler for Media Discovery domain routes:
 * - GET /api/v1/media
 * - GET /api/v1/media/suggestions
 */
export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  return runHttpLambda(event, async () => {
    resolveAuthenticatedUserId(
      getHeader(event, 'authorization'),
      container.tokenService,
      container.allowDevGuestAuth,
    );

    const method = event.requestContext.http.method.toUpperCase();
    const path = event.rawPath;
    const query = event.queryStringParameters?.query;
    const typeFilter = event.queryStringParameters?.type;

    if (method === 'GET' && path === '/api/v1/media') {
      return container.mediaController.search({ query, typeFilter });
    }

    if (method === 'GET' && path === '/api/v1/media/suggestions') {
      return container.mediaController.suggestions({ query });
    }

    throw new DomainError(404, 'INVALID_REQUEST', `Unsupported media route: ${method} ${path}`);
  });
}
