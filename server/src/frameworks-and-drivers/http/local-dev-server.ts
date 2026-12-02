import http from 'node:http';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Pool } from 'pg';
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

function sendHttpResponse(res: Response, response: HttpResponse): void {
  res.status(response.statusCode).json(response.body);
}

/**
 * Layer 4 (Frameworks & Drivers): Unified local Express + Socket.IO dev server
 * sharing the exact same Clean Architecture controllers as AWS Lambda.
 */
export function startLocalDevServer(): void {
  const port = Number(process.env.PORT ?? 4000);
  const dbPool = process.env.DATABASE_URL
    ? new Pool({ connectionString: process.env.DATABASE_URL })
    : null;

  const container = createServerContainer();
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  const requireAuth = (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    try {
      req.userId = resolveAuthenticatedUserId(
        req.headers.authorization,
        container.tokenService,
        container.allowDevGuestAuth,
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
    handleAsync((req) =>
      container.roomController.joinByCode({
        inviteCode: (req.body as { invite_code?: string }).invite_code,
      }),
    ),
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
  const io = new SocketIOServer(httpServer, { cors: { origin: '*' } });
  const realtimeController = container.createRealtimeController(new SocketIoBroadcaster(io));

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

    socket.on('room:join', (payload: RoomJoinPayload, ack?: (resp: unknown) => void) => {
      void runSocketAction(async () => {
        const result = await realtimeController.handleRoomJoin(userId, payload);
        await socket.join(result.group_id);
        return result;
      }, ack);
    });

    socket.on(
      'session:control_action',
      (payload: ControlActionPayload, ack?: (resp: unknown) => void) => {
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
}
