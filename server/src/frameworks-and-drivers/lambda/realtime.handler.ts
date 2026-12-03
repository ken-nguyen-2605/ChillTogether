import type { APIGatewayProxyResultV2, APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import type {
  ChatSendPayload,
  ControlActionPayload,
  QueueAddPayload,
  QueueReorderPayload,
  RoomJoinPayload,
  RoomModeSwitchPayload,
  SyncPingPayload,
  TrackChangePayload,
} from '../../types/contracts.js';
import { mapErrorToWsPayload } from '../../interface-adapters/presenters/response.presenter.js';
import { DomainError } from '../../enterprise-business-rules/entities/index.js';
import { resolveGuestId } from '../../interface-adapters/identity/guest-identity.js';
import { createServerContainer } from '../container.js';
import { ApiGatewayWsBroadcaster } from './ws-broadcaster.js';

const container = createServerContainer();

function getBroadcaster(event: APIGatewayProxyWebsocketEventV2): ApiGatewayWsBroadcaster {
  const endpoint =
    process.env.WS_MANAGEMENT_ENDPOINT?.trim() ||
    `https://${event.requestContext.domainName}/${event.requestContext.stage}`;
  return new ApiGatewayWsBroadcaster(endpoint, container.connectionRepo);
}

/**
 * AWS Lambda handler for API Gateway WebSocket API ($connect, $disconnect, $default).
 */
export async function handler(
  event: APIGatewayProxyWebsocketEventV2,
): Promise<APIGatewayProxyResultV2> {
  const routeKey = event.requestContext.routeKey;
  const connectionId = event.requestContext.connectionId;

  if (routeKey === '$connect') {
    const query = (
      event as APIGatewayProxyWebsocketEventV2 & {
        queryStringParameters?: Record<string, string | undefined>;
      }
    ).queryStringParameters;
    let guestId: string;
    try {
      guestId = resolveGuestId(query?.guest_id);
    } catch (err) {
      return { statusCode: 400, body: JSON.stringify(mapErrorToWsPayload(err)) };
    }
    await container.connectionRepo.saveConnection({
      connectionId,
      userId: guestId,
      groupId: null,
      connectedAtMs: Date.now(),
    });
    return { statusCode: 200, body: 'Connected' };
  }

  if (routeKey === '$disconnect') {
    await container.connectionRepo.removeConnection(connectionId);
    return { statusCode: 200, body: 'Disconnected' };
  }

  try {
    const existingConn = await container.connectionRepo.getConnection(connectionId);
    if (!existingConn) {
      throw new DomainError(400, 'INVALID_REQUEST', 'Connection not found. Please reconnect.');
    }
    const userId = existingConn.userId;
    const parsed = event.body
      ? (JSON.parse(event.body) as { action?: string; payload?: unknown })
      : {};
    const action = parsed.action ?? '';
    const payload = parsed.payload ?? parsed;

    const controller = container.createRealtimeController(getBroadcaster(event));

    if (action === 'sync:ping') {
      const result = controller.handleSyncPing(payload as SyncPingPayload);
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    if (action === 'room:join') {
      const result = await controller.handleRoomJoin(userId, payload as RoomJoinPayload);
      await container.connectionRepo.saveConnection({
        connectionId,
        userId,
        groupId: result.group_id,
        connectedAtMs: existingConn?.connectedAtMs ?? Date.now(),
      });
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    if (action === 'session:control_action') {
      const result = await controller.handlePlaybackControl(
        userId,
        payload as ControlActionPayload,
      );
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    if (action === 'session:change_track') {
      const result = await controller.handleTrackChange(userId, payload as TrackChangePayload);
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    if (action === 'queue:add') {
      const result = await controller.handleQueueAdd(userId, payload as QueueAddPayload);
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    if (action === 'queue:reorder') {
      const result = await controller.handleQueueReorder(payload as QueueReorderPayload);
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    if (action === 'chat:send') {
      const result = await controller.handleChatSend(userId, payload as ChatSendPayload);
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    if (action === 'room:mode_switch') {
      const result = await controller.handleRoomModeSwitch(
        userId,
        payload as RoomModeSwitchPayload,
      );
      return { statusCode: 200, body: JSON.stringify(result) };
    }

    return {
      statusCode: 400,
      body: JSON.stringify({
        error: { code: 'INVALID_ACTION', message: `Unknown action: ${action}` },
      }),
    };
  } catch (err) {
    return {
      statusCode: 400,
      body: JSON.stringify(mapErrorToWsPayload(err)),
    };
  }
}
