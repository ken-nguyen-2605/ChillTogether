import {
  ApiGatewayManagementApiClient,
  GoneException,
  PostToConnectionCommand,
} from '@aws-sdk/client-apigatewaymanagementapi';
import type { IConnectionRepository } from '../../application-business-rules/repositories/index.js';
import type { IRealtimeBroadcaster } from '../../application-business-rules/services/index.js';

/**
 * Layer 4 (Frameworks & Drivers): API Gateway WebSocket Management API broadcaster
 * that fans out room events and cleans up 410 Gone connections automatically.
 */
export class ApiGatewayWsBroadcaster implements IRealtimeBroadcaster {
  private readonly apiClient: ApiGatewayManagementApiClient;

  constructor(
    endpoint: string,
    private readonly connectionRepo: IConnectionRepository,
  ) {
    const normalizedEndpoint = endpoint.startsWith('http') ? endpoint : `https://${endpoint}`;
    this.apiClient = new ApiGatewayManagementApiClient({ endpoint: normalizedEndpoint });
  }

  async broadcastToRoom(groupId: string, event: string, payload: unknown): Promise<void> {
    const connections = await this.connectionRepo.listConnectionsByGroup(groupId);
    if (connections.length === 0) {
      return;
    }

    const encoded = Buffer.from(JSON.stringify({ event, data: payload }), 'utf8');
    await Promise.all(
      connections.map(async (conn) => {
        try {
          await this.apiClient.send(
            new PostToConnectionCommand({
              ConnectionId: conn.connectionId,
              Data: encoded,
            }),
          );
        } catch (err) {
          if (err instanceof GoneException) {
            await this.connectionRepo.removeConnection(conn.connectionId);
          }
        }
      }),
    );
  }
}
