import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import type { PostMessageRequest, StartSessionRequest } from '../../types/contracts.js';
import { DomainError } from '../../enterprise-business-rules/entities/index.js';
import { resolveAuthenticatedUserId } from '../../interface-adapters/auth/bearer-auth.js';
import { createServerContainer } from '../container.js';
import { getHeader, parseJsonBody, runHttpLambda } from './http-adapter.js';

const container = createServerContainer();

/**
 * AWS Lambda handler for Rooms & Chat REST routes:
 * - GET /health
 * - POST /api/v1/groups/{id}/session/start
 * - POST /api/v1/rooms/join
 * - POST /api/v1/groups/{id}/messages
 * - GET /api/v1/groups/{id}/messages
 */
export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  return runHttpLambda(event, async () => {
    const method = event.requestContext.http.method.toUpperCase();
    const path = event.rawPath;

    if (method === 'GET' && path === '/health') {
      return container.roomController.health(async () =>
        container.storageMode === 'dynamodb' ? 'connected' : 'unconfigured',
      );
    }

    const userId = resolveAuthenticatedUserId(
      getHeader(event, 'authorization'),
      container.tokenService,
      container.allowDevGuestAuth,
    );

    const startMatch = /^\/api\/v1\/groups\/([^/]+)\/session\/start$/.exec(path);
    if (method === 'POST' && startMatch) {
      const groupId = decodeURIComponent(startMatch[1]);
      const body = parseJsonBody<StartSessionRequest>(event);
      return container.roomController.startSession({ groupId, hostUserId: userId, body });
    }

    if (method === 'POST' && path === '/api/v1/rooms/join') {
      const body = parseJsonBody<{ invite_code?: string }>(event);
      return container.roomController.joinByCode({ inviteCode: body.invite_code });
    }

    const messagesMatch = /^\/api\/v1\/groups\/([^/]+)\/messages$/.exec(path);
    if (method === 'POST' && messagesMatch) {
      const groupId = decodeURIComponent(messagesMatch[1]);
      const body = parseJsonBody<PostMessageRequest>(event);
      return container.roomController.postMessage({ groupId, senderId: userId, body });
    }

    if (method === 'GET' && messagesMatch) {
      const groupId = decodeURIComponent(messagesMatch[1]);
      const limit = Number(event.queryStringParameters?.limit ?? 100);
      return container.roomController.listMessages({ groupId, limit });
    }

    throw new DomainError(404, 'INVALID_REQUEST', `Unsupported room route: ${method} ${path}`);
  });
}
