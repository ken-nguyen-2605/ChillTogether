import http from 'node:http';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type {
  AuthTokenRequest,
  ChatSendPayload,
  ControlActionPayload,
  PostMessageRequest,
  QueueAddPayload,
  QueueReorderPayload,
  RoomJoinPayload,
  RoomModeSwitchPayload,
  StartSessionRequest,
  SyncPingPayload,
} from '../../types/contracts.js';
import type { IRealtimeBroadcaster } from '../../application-business-rules/services/index.js';
import { resolveAuthenticatedUserId } from '../../interface-adapters/auth/bearer-auth.js';
import {
  mapErrorToHttpResponse,
  mapErrorToWsPayload,
  type HttpResponse,
} from '../../interface-adapters/presenters/response.presenter.js';
import { createServerContainer } from '../container.js';

interface AuthenticatedRequest extends Request {
  userId?: string;
}

class SocketIoBroadcaster implements IRealtimeBroadcaster {
  constructor(private readonly io: SocketIOServer) {}

  async broadcastToRoom(groupId: string, event: string, payload: unknown): Promise<void> {
    this.io.to(groupId).emit(event, payload);
  }
}

class DeferredBroadcaster implements IRealtimeBroadcaster {
  private target: IRealtimeBroadcaster | null = null;

  setTarget(broadcaster: IRealtimeBroadcaster): void {
    this.target = broadcaster;
  }

  async broadcastToRoom(groupId: string, event: string, payload: unknown): Promise<void> {
    await this.target?.broadcastToRoom(groupId, event, payload);
  }
}

function sendHttpResponse(res: Response, response: HttpResponse): void {
  res.status(response.statusCode).json(response.body);
}

/**
 * Layer 4 (Frameworks & Drivers): Unified local Express + Socket.IO dev server
 * sharing the exact same Clean Architecture controllers as AWS Lambda.
 */
export function startLocalDevServer(): http.Server {
  const port = Number(process.env.PORT ?? 4000);
  const roomBroadcaster = new DeferredBroadcaster();
  const container = createServerContainer({ broadcaster: roomBroadcaster });
  const dbPool = container.pgPool;
  const pendingCloseTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const cancelPendingClose = (groupId: string): void => {
    const timer = pendingCloseTimers.get(groupId);
    if (timer) {
      clearTimeout(timer);
      pendingCloseTimers.delete(groupId);
    }
  };

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    try {
      const devGuestHeader = req.headers['x-dev-guest-id'];
      req.userId = resolveAuthenticatedUserId(
        req.headers.authorization,
        container.tokenService,
        container.allowDevGuestAuth,
        Array.isArray(devGuestHeader) ? devGuestHeader[0] : devGuestHeader,
      );
      next();
    } catch (err) {
      sendHttpResponse(res, mapErrorToHttpResponse(err));
    }
  };

  const handleAsync =
    (fn: (req: AuthenticatedRequest) => Promise<HttpResponse>) =>
    async (req: AuthenticatedRequest, res: Response): Promise<void> => {
      try {
        const result = await fn(req);
        sendHttpResponse(res, result);
      } catch (err) {
        sendHttpResponse(res, mapErrorToHttpResponse(err));
      }
    };

  app.get(
    '/health',
    handleAsync(() =>
      container.roomController.health(async () => {
        if (container.storageMode === 'dynamodb') {
          return 'connected';
        }
        if (!dbPool) {
          return 'unconfigured';
        }
        try {
          await dbPool.query('SELECT 1');
          return 'connected';
        } catch {
          return 'unreachable';
        }
      }),
    ),
  );

  app.post(
    '/api/v1/auth/signup',
    handleAsync((req) =>
      container.authController.signUp(
        req.body as { email?: string; username?: string; password?: string },
      ),
    ),
  );

  app.post(
    '/api/v1/auth/verify-otp',
    handleAsync((req) =>
      container.authController.verifyOtp(req.body as { email?: string; otp_code?: string }),
    ),
  );

  app.post(
    '/api/v1/auth/token',
    handleAsync((req) => container.authController.issueToken(req.body as AuthTokenRequest)),
  );

  app.post(
    '/api/v1/auth/resend-otp',
    handleAsync((req) => container.authController.resendOtp(req.body as { email?: string })),
  );

  app.get(
    '/api/v1/media',
    requireAuth,
    handleAsync((req) =>
      container.mediaController.search({
        query: String(req.query.query ?? ''),
        typeFilter: String(req.query.type ?? ''),
      }),
    ),
  );

  app.get(
    '/api/v1/media/suggestions',
    requireAuth,
    handleAsync((req) =>
      container.mediaController.suggestions({
        query: String(req.query.query ?? ''),
      }),
    ),
  );

  app.post(
    '/api/v1/groups/:id/session/start',
    requireAuth,
    handleAsync((req) =>
      container.roomController.startSession({
        groupId: String(req.params.id),
        hostUserId: req.userId ?? 'usr_unknown',
        body: req.body as StartSessionRequest,
      }),
    ),
  );

  app.post(
    '/api/v1/rooms/join',
    requireAuth,
    handleAsync(async (req) => {
      const response = await container.roomController.joinByCode({
        inviteCode: (req.body as { invite_code?: string }).invite_code,
      });
      const body = response.body as { group_id?: string };
      if (response.statusCode === 200 && body?.group_id) {
        cancelPendingClose(body.group_id);
      }
      return response;
    }),
  );

  app.post(
    '/api/v1/groups/:id/messages',
    requireAuth,
    handleAsync((req) =>
      container.roomController.postMessage({
        groupId: String(req.params.id),
        senderId: req.userId ?? 'usr_unknown',
        body: req.body as PostMessageRequest,
      }),
    ),
  );

  app.get(
    '/api/v1/groups/:id/messages',
    requireAuth,
    handleAsync((req) =>
      container.roomController.listMessages({
        groupId: String(req.params.id),
        limit: Number(req.query.limit ?? 100),
      }),
    ),
  );

  const httpServer = http.createServer(app);
  if (dbPool) {
    httpServer.on('close', () => { void dbPool.end(); });
  }
  const io = new SocketIOServer(httpServer, { cors: { origin: '*' } });
  const socketBroadcaster = new SocketIoBroadcaster(io);
  roomBroadcaster.setTarget(socketBroadcaster);
  const realtimeController = container.createRealtimeController(socketBroadcaster);

  io.on('connection', (socket: Socket) => {
    const userId = String(socket.handshake.auth?.userId ?? 'usr_anonymous');

    const runSocketAction = async (
      action: () => Promise<unknown>,
      ack?: (resp: unknown) => void,
    ): Promise<void> => {
      try {
        const result = await action();
        ack?.(result);
      } catch (err) {
        ack?.(mapErrorToWsPayload(err));
      }
    };

    const emitParticipantCount = (groupId: string): number => {
      const count = Math.max(1, io.sockets.adapter.rooms.get(groupId)?.size ?? 1);
      io.to(groupId).emit('room:participants_updated', {
        group_id: groupId,
        active_participant_count: count,
      });
      return count;
    };

    socket.on('sync:ping', (payload: SyncPingPayload, ack?: (resp: unknown) => void) => {
      void runSocketAction(async () => realtimeController.handleSyncPing(payload), ack);
    });

    socket.on('room:join', (payload: RoomJoinPayload, ack?: (resp: unknown) => void) => {
      void runSocketAction(async () => {
        const result = await realtimeController.handleRoomJoin(userId, payload);
        cancelPendingClose(result.group_id);
        await socket.join(result.group_id);
        const activeParticipantCount = Math.max(
          1,
          io.sockets.adapter.rooms.get(result.group_id)?.size ?? 1,
        );
        await realtimeController.handleRoomPresence(result.group_id, activeParticipantCount);
        emitParticipantCount(result.group_id);
        console.info(
          `[SERVER-SYNC] room:join ${JSON.stringify({
            socketId: socket.id,
            userId,
            groupId: result.group_id,
            participants: activeParticipantCount,
            posMs: result.sync_state?.playback_position_ms ?? null,
            isPlaying: result.sync_state?.is_playing ?? null,
          })}`,
        );
        return {
          ...result,
          sync_state: result.sync_state
            ? { ...result.sync_state, active_participant_count: activeParticipantCount }
            : null,
        };
      }, ack);
    });

    socket.on('room:leave', (payload: { group_id?: string }, ack?: (resp: unknown) => void) => {
      void runSocketAction(async () => {
        if (payload?.group_id) {
          const groupId = payload.group_id;
          cancelPendingClose(groupId);
          await socket.leave(groupId);
          const remaining = io.sockets.adapter.rooms.get(groupId)?.size ?? 0;
          await realtimeController.handleRoomPresence(groupId, remaining);
          if (remaining > 0) {
            io.to(groupId).emit('room:participants_updated', {
              group_id: groupId,
              active_participant_count: remaining,
            });
          }
        }
        return { ok: true };
      }, ack);
    });

    socket.on('disconnecting', () => {
      for (const roomId of socket.rooms) {
        if (roomId === socket.id) {
          continue;
        }
        const remaining = Math.max(0, (io.sockets.adapter.rooms.get(roomId)?.size ?? 1) - 1);
        if (remaining >= 1) {
          void realtimeController.handleRoomPresence(roomId, remaining);
          io.to(roomId).emit('room:participants_updated', {
            group_id: roomId,
            active_participant_count: remaining,
          });
        } else {
          cancelPendingClose(roomId);
          const timer = setTimeout(() => {
            pendingCloseTimers.delete(roomId);
            const currentCount = io.sockets.adapter.rooms.get(roomId)?.size ?? 0;
            if (currentCount === 0) {
              void realtimeController.handleRoomPresence(roomId, 0);
            }
          }, 5000);
          pendingCloseTimers.set(roomId, timer);
        }
      }
    });

    socket.on(
      'session:control_action',
      (payload: ControlActionPayload, ack?: (resp: unknown) => void) => {
        console.info(
          `[SERVER-SYNC] session:control_action ${JSON.stringify({
            socketId: socket.id,
            userId,
            groupId: payload.group_id,
            action: payload.action,
            targetPosMs: payload.target_position_ms,
            clientSentAtMs: payload.client_sent_at_ms ?? null,
            transitMs:
              typeof payload.client_sent_at_ms === 'number'
                ? Date.now() - payload.client_sent_at_ms
                : null,
          })}`,
        );
        void runSocketAction(() => realtimeController.handlePlaybackControl(userId, payload), ack);
      },
    );

    socket.on('queue:add', (payload: QueueAddPayload, ack?: (resp: unknown) => void) => {
      void runSocketAction(() => realtimeController.handleQueueAdd(userId, payload), ack);
    });

    socket.on('queue:reorder', (payload: QueueReorderPayload, ack?: (resp: unknown) => void) => {
      void runSocketAction(() => realtimeController.handleQueueReorder(payload), ack);
    });

    socket.on('chat:send', (payload: ChatSendPayload, ack?: (resp: unknown) => void) => {
      void runSocketAction(() => realtimeController.handleChatSend(userId, payload), ack);
    });

    socket.on(
      'room:mode_switch',
      (payload: RoomModeSwitchPayload, ack?: (resp: unknown) => void) => {
        void runSocketAction(() => realtimeController.handleRoomModeSwitch(userId, payload), ack);
      },
    );
  });

  httpServer.listen(port, () => {
    console.log(
      `ChillTogether unified server listening on http://localhost:${port} (storage=${container.storageMode})`,
    );
  });
  return httpServer;
}
