import http from 'node:http';
import crypto from 'node:crypto';
import cors from 'cors';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { Pool } from 'pg';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type {
  AuthTokenRequest,
  ChatMessageDto,
  ChatSendPayload,
  ControlActionPayload,
  ErrorCode,
  ErrorEnvelope,
  MediaItemDto,
  MediaSuggestionsResponse,
  PostMessageRequest,
  QueueAddPayload,
  QueueItemDto,
  QueueReorderPayload,
  RoomJoinPayload,
  RoomModeSwitchPayload,
  SessionType,
  StartSessionRequest,
  StateUpdatedPayload,
} from './types/contracts.js';
import { fetchYoutubeSuggestions, searchYoutubeVideos } from './services/youtube-proxy.js';

dotenv.config();

const PORT = Number(process.env.PORT ?? 4000);
const JWT_SECRET = process.env.JWT_SECRET ?? 'dev-only-secret-change-in-env';

/** Optional PostgreSQL pool used when DATABASE_URL points to a live instance. */
const dbPool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : null;

interface RoomRuntimeState {
  sessionId: string;
  groupId: string;
  inviteCode: string;
  hostUserId: string;
  sessionType: SessionType;
  currentMedia: MediaItemDto | null;
  isPlaying: boolean;
  playbackPositionMs: number;
  updatedAtMs: number;
  queue: QueueItemDto[];
  messages: ChatMessageDto[];
}

interface UserRecord {
  id: string;
  username: string;
  email: string;
  passwordHash: string;
  isVerified: boolean;
}

const usersByEmail = new Map<string, UserRecord>();
const pendingOtps = new Map<string, { code: string; expiresAtMs: number }>();
const roomsByGroupId = new Map<string, RoomRuntimeState>();
const groupIdByInviteCode = new Map<string, string>();
const seenClientMessageIds = new Map<string, ChatMessageDto>();

const mediaCatalog: MediaItemDto[] = [
  {
    id: 'm_987654321',
    title: 'Lo-fi Study Beats Mix',
    type: 'SONG',
    stream_url: 'https://cdn.chilltogether.app/hls/m_987654321/master.m3u8',
    hls_url: 'https://cdn.chilltogether.app/hls/m_987654321/master.m3u8',
    duration_ms: 180000,
    thumbnail_url: 'https://picsum.photos/seed/lofi1/300/300',
  },
  {
    id: 'm_987654322',
    title: 'Midnight City (Chill Edit)',
    type: 'SONG',
    stream_url: 'https://cdn.chilltogether.app/hls/m_987654322/master.m3u8',
    hls_url: 'https://cdn.chilltogether.app/hls/m_987654322/master.m3u8',
    duration_ms: 243000,
    thumbnail_url: 'https://picsum.photos/seed/citypop/300/300',
  },
  {
    id: 'yt_dQw4w9WgXcQ',
    title: 'ChillTogether Cozy Night Watch Party',
    type: 'YOUTUBE',
    stream_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    duration_ms: 212000,
    thumbnail_url: 'https://picsum.photos/seed/synth1/480/270',
  },
];

const mediaRegistryById = new Map<string, MediaItemDto>(
  mediaCatalog.map((item) => [item.id, item]),
);

function createErrorEnvelope(code: ErrorCode, message: string): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      request_id: `req_${crypto.randomBytes(4).toString('hex')}`,
    },
  };
}

function sendError(res: Response, status: number, code: ErrorCode, message: string): void {
  res.status(status).json(createErrorEnvelope(code, message));
}

function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

function signAuthTokens(user: UserRecord) {
  const payload = { sub: user.id, email: user.email, username: user.username };
  const accessToken = jwt.sign(payload, JWT_SECRET, { expiresIn: '1h' });
  const refreshToken = jwt.sign({ sub: user.id, type: 'refresh' }, JWT_SECRET, { expiresIn: '7d' });
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_in: 3600,
    user: { id: user.id, username: user.username, email: user.email, avatar_url: null },
  };
}

interface AuthenticatedRequest extends Request {
  userId?: string;
}

function requireBearerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    if (process.env.ALLOW_DEV_GUEST_AUTH === 'true') {
      req.userId = 'usr_dev_guest';
      next();
      return;
    }
    sendError(res, 401, 'TOKEN_EXPIRED', 'Missing or invalid bearer token.');
    return;
  }
  const token = header.slice('Bearer '.length);
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { sub?: string };
    if (!decoded.sub) {
      sendError(res, 401, 'TOKEN_EXPIRED', 'Token subject is missing.');
      return;
    }
    req.userId = decoded.sub;
    next();
  } catch {
    sendError(res, 401, 'TOKEN_EXPIRED', 'Access token is expired or invalid.');
  }
}

function buildStateUpdate(room: RoomRuntimeState, triggeredBy: string, action: 'PLAY' | 'PAUSE' | 'SEEK'): StateUpdatedPayload {
  return {
    group_id: room.groupId,
    triggered_by: triggeredBy,
    action,
    is_playing: room.isPlaying,
    playback_position_ms: room.playbackPositionMs,
    server_timestamp_ms: Date.now(),
  };
}

function getOrCreateRoom(groupId: string, hostUserId: string, sessionType: SessionType): RoomRuntimeState {
  const existing = roomsByGroupId.get(groupId);
  if (existing) {
    return existing;
  }
  let inviteCode = generateInviteCode();
  while (groupIdByInviteCode.has(inviteCode)) {
    inviteCode = generateInviteCode();
  }
  const room: RoomRuntimeState = {
    sessionId: `sess_${crypto.randomBytes(4).toString('hex')}`,
    groupId,
    inviteCode,
    hostUserId,
    sessionType,
    currentMedia: null,
    isPlaying: false,
    playbackPositionMs: 0,
    updatedAtMs: Date.now(),
    queue: [],
    messages: [],
  };
  roomsByGroupId.set(groupId, room);
  groupIdByInviteCode.set(inviteCode, groupId);
  return room;
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '256kb' }));

/** Health check verifying unified server process and optional Postgres connectivity. */
app.get('/health', async (_req: Request, res: Response) => {
  let dbStatus: 'connected' | 'unconfigured' | 'unreachable' = dbPool ? 'connected' : 'unconfigured';
  if (dbPool) {
    try {
      await dbPool.query('SELECT 1');
    } catch {
      dbStatus = 'unreachable';
    }
  }
  res.json({ status: 'ok', service: 'chilltogether-server', database: dbStatus });
});

/** UC-01: Register account and issue 6-digit email verification OTP. */
app.post('/api/v1/auth/signup', (req: Request, res: Response) => {
  const { email, username, password } = req.body as { email?: string; username?: string; password?: string };
  if (!email || !password || password.length < 6) {
    sendError(res, 400, 'INVALID_REQUEST', 'Valid email and password (>= 6 chars) are required.');
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  const user: UserRecord = {
    id: `usr_${crypto.randomBytes(4).toString('hex')}`,
    username: username?.trim() || normalizedEmail.split('@')[0],
    email: normalizedEmail,
    passwordHash: crypto.createHash('sha256').update(password).digest('hex'),
    isVerified: false,
  };
  usersByEmail.set(normalizedEmail, user);
  const otp = String(crypto.randomInt(100000, 999999));
  pendingOtps.set(normalizedEmail, { code: otp, expiresAtMs: Date.now() + 10 * 60_000 });
  res.status(201).json({ message: 'Verification OTP generated.', email: normalizedEmail });
});

/** UC-01: Verify 6-digit OTP and activate account. */
app.post('/api/v1/auth/verify-otp', (req: Request, res: Response) => {
  const { email, otp_code } = req.body as { email?: string; otp_code?: string };
  const normalizedEmail = email?.trim().toLowerCase() ?? '';
  const pending = pendingOtps.get(normalizedEmail);
  const user = usersByEmail.get(normalizedEmail);
  if (!pending || !user || pending.code !== otp_code || pending.expiresAtMs < Date.now()) {
    sendError(res, 400, 'INVALID_OTP', 'Invalid or expired 6-digit OTP code.');
    return;
  }
  user.isVerified = true;
  pendingOtps.delete(normalizedEmail);
  res.json(signAuthTokens(user));
});

/** UC-02: Authenticate via Email/Password, Refresh Token, or Google OAuth. */
app.post('/api/v1/auth/token', (req: Request, res: Response) => {
  const body = req.body as AuthTokenRequest;
  if (body.grant_type === 'password') {
    const normalizedEmail = body.email?.trim().toLowerCase() ?? '';
    const user = usersByEmail.get(normalizedEmail);
    const passwordHash = body.password ? crypto.createHash('sha256').update(body.password).digest('hex') : '';
    if (!user || !user.isVerified || user.passwordHash !== passwordHash) {
      sendError(res, 401, 'AUTH_ERROR', 'Invalid credentials or unverified account.');
      return;
    }
    res.json(signAuthTokens(user));
    return;
  }

  if (body.grant_type === 'refresh_token' && body.refresh_token) {
    try {
      const decoded = jwt.verify(body.refresh_token, JWT_SECRET) as { sub?: string; type?: string };
      const user = Array.from(usersByEmail.values()).find((u) => u.id === decoded.sub);
      if (!user || decoded.type !== 'refresh') {
        sendError(res, 401, 'TOKEN_EXPIRED', 'Invalid refresh token.');
        return;
      }
      res.json(signAuthTokens(user));
      return;
    } catch {
      sendError(res, 401, 'TOKEN_EXPIRED', 'Refresh token expired.');
      return;
    }
  }

  sendError(res, 400, 'INVALID_REQUEST', 'Unsupported or incomplete grant_type.');
});

/** UC-03: Unified media catalog search returning Top Result Hero Card + Songs/YouTube carousels. */
app.get('/api/v1/media', requireBearerAuth, async (req: Request, res: Response) => {
  const rawQuery = String(req.query.query ?? '').trim();
  const query = rawQuery.toLowerCase();
  const typeFilter = String(req.query.type ?? '').trim().toUpperCase();

  const localFiltered = mediaCatalog.filter((item) => {
    const matchesQuery = !query || item.title.toLowerCase().includes(query);
    const matchesType = !typeFilter || item.type === typeFilter;
    return matchesQuery && matchesType;
  });

  const songs = localFiltered.filter((item) => item.type === 'SONG' || item.type === 'AUDIO');
  const localYoutube = localFiltered.filter(
    (item) => item.type === 'YOUTUBE' || item.type === 'VIDEO',
  );

  const youtubeApiKey = process.env.YOUTUBE_API_KEY?.trim() ?? '';
  let liveYoutube: MediaItemDto[] = [];
  if (rawQuery && youtubeApiKey && typeFilter !== 'SONG' && typeFilter !== 'AUDIO') {
    liveYoutube = await searchYoutubeVideos(rawQuery, youtubeApiKey);
    for (const item of liveYoutube) {
      mediaRegistryById.set(item.id, item);
    }
  }

  const seenYoutubeIds = new Set(liveYoutube.map((item) => item.id));
  const youtube = [...liveYoutube, ...localYoutube.filter((item) => !seenYoutubeIds.has(item.id))];
  const items = [...songs, ...youtube];

  const prefixMatch = query
    ? items.find((item) => item.title.toLowerCase().startsWith(query))
    : undefined;
  const topResult = prefixMatch ?? songs[0] ?? youtube[0] ?? null;

  res.json({
    top_result: topResult,
    songs,
    youtube,
    items,
    next_page: null,
  });
});

/** UC-03: YouTube-style search autocomplete suggestions combining catalog + YouTube suggest proxy. */
app.get('/api/v1/media/suggestions', requireBearerAuth, async (req: Request, res: Response) => {
  const rawQuery = String(req.query.query ?? '').trim();
  if (!rawQuery) {
    const emptyPayload: MediaSuggestionsResponse = { query: '', suggestions: [] };
    res.json(emptyPayload);
    return;
  }

  const normalized = rawQuery.toLowerCase();
  const localSuggestions = mediaCatalog
    .filter((item) => item.title.toLowerCase().includes(normalized))
    .map((item) => item.title);
  const remoteSuggestions = await fetchYoutubeSuggestions(rawQuery, 8);

  const seen = new Set<string>();
  const merged: string[] = [];
  for (const candidate of [...remoteSuggestions, ...localSuggestions]) {
    const key = candidate.trim().toLowerCase();
    if (key && !seen.has(key)) {
      seen.add(key);
      merged.push(candidate.trim());
    }
    if (merged.length >= 8) {
      break;
    }
  }

  const payload: MediaSuggestionsResponse = {
    query: rawQuery,
    suggestions: merged,
  };
  res.json(payload);
});

/** UC-03/UC-04: Start a synchronized Music or Watch Party session and auto-provision invite code. */
app.post('/api/v1/groups/:id/session/start', requireBearerAuth, (req: AuthenticatedRequest, res: Response) => {
  const groupId = String(req.params.id);
  const body = req.body as StartSessionRequest;
  const media = mediaRegistryById.get(body.media_id);
  if (!media) {
    sendError(res, 400, 'INVALID_MEDIA_ID', 'Requested media_id was not found in authorized catalog.');
    return;
  }
  const existing = roomsByGroupId.get(groupId);
  if (existing && existing.currentMedia) {
    sendError(res, 409, 'SESSION_ALREADY_ACTIVE', 'An active session already exists for this group.');
    return;
  }
  const room = getOrCreateRoom(groupId, req.userId ?? 'usr_unknown', body.session_type ?? 'MUSIC');
  room.sessionType = body.session_type ?? 'MUSIC';
  room.currentMedia = media;
  room.isPlaying = true;
  room.playbackPositionMs = Math.max(0, body.initial_position_ms ?? 0);
  room.updatedAtMs = Date.now();

  res.json({
    session_id: room.sessionId,
    group_id: room.groupId,
    invite_code: room.inviteCode,
    host_user_id: room.hostUserId,
    session_type: room.sessionType,
    current_media: room.currentMedia,
    sync_state: {
      is_playing: room.isPlaying,
      playback_position_ms: room.playbackPositionMs,
      server_timestamp_ms: Date.now(),
    },
    active_participant_count: 1,
    queue: room.queue,
  });
});

/** UC-05: Join an active room by its 6-character invite code. */
app.post('/api/v1/rooms/join', requireBearerAuth, (req: Request, res: Response) => {
  const { invite_code } = req.body as { invite_code?: string };
  const normalizedCode = invite_code?.trim().toUpperCase() ?? '';
  const groupId = groupIdByInviteCode.get(normalizedCode);
  const room = groupId ? roomsByGroupId.get(groupId) : undefined;
  if (!room) {
    sendError(res, 404, 'ROOM_NOT_FOUND', 'Room not found or session ended.');
    return;
  }
  res.json({
    session_id: room.sessionId,
    group_id: room.groupId,
    invite_code: room.inviteCode,
    session_type: room.sessionType,
    current_media: room.currentMedia,
    sync_state: {
      is_playing: room.isPlaying,
      playback_position_ms: room.playbackPositionMs,
      server_timestamp_ms: Date.now(),
    },
    queue: room.queue,
  });
});

/** UC-09: Persist a chat message idempotently via client_message_id. */
app.post('/api/v1/groups/:id/messages', requireBearerAuth, (req: AuthenticatedRequest, res: Response) => {
  const groupId = String(req.params.id);
  const body = req.body as PostMessageRequest;
  if (!body.client_message_id || !body.content?.trim()) {
    sendError(res, 400, 'INVALID_REQUEST', 'client_message_id and non-empty content are required.');
    return;
  }
  const deduplicated = seenClientMessageIds.get(body.client_message_id);
  if (deduplicated) {
    res.status(201).json(deduplicated);
    return;
  }
  const room = getOrCreateRoom(groupId, req.userId ?? 'usr_unknown', 'MUSIC');
  const message: ChatMessageDto = {
    id: `msg_${crypto.randomBytes(4).toString('hex')}`,
    client_message_id: body.client_message_id,
    group_id: groupId,
    sender_id: req.userId ?? 'usr_unknown',
    content: body.content.trim(),
    msg_type: body.msg_type ?? 'TEXT',
    created_at: new Date().toISOString(),
  };
  seenClientMessageIds.set(body.client_message_id, message);
  room.messages.push(message);
  res.status(201).json(message);
});

/** Single unified HTTP server shared between Express REST API and Socket.IO WSS gateway. */
const httpServer = http.createServer(app);
const io = new SocketIOServer(httpServer, {
  cors: { origin: '*' },
});

io.on('connection', (socket: Socket) => {
  const userId = String(socket.handshake.auth?.userId ?? 'usr_anonymous');

  socket.on('room:join', (payload: RoomJoinPayload, ack?: (resp: unknown) => void) => {
    const targetGroupId = payload.group_id || (payload.invite_code ? groupIdByInviteCode.get(payload.invite_code.toUpperCase()) : undefined);
    if (!targetGroupId) {
      ack?.(createErrorEnvelope('ROOM_NOT_FOUND', 'Room not found or session ended.'));
      return;
    }
    void socket.join(targetGroupId);
    const room = roomsByGroupId.get(targetGroupId);
    ack?.({ ok: true, group_id: targetGroupId, sync_state: room ? buildStateUpdate(room, userId, 'PLAY') : null });
  });

  /** UC-06: Synchronized Play / Pause / Seek broadcast with authoritative server timestamp. */
  socket.on('session:control_action', (payload: ControlActionPayload, ack?: (resp: unknown) => void) => {
    const room = roomsByGroupId.get(payload.group_id);
    if (!room) {
      ack?.(createErrorEnvelope('ROOM_NOT_FOUND', 'Active room not found.'));
      return;
    }
    if (!['PLAY', 'PAUSE', 'SEEK'].includes(payload.action) || payload.target_position_ms < 0) {
      ack?.(createErrorEnvelope('INVALID_ACTION', 'Unsupported playback action or negative target position.'));
      return;
    }
    room.isPlaying = payload.action === 'PAUSE' ? false : true;
    room.playbackPositionMs = payload.target_position_ms;
    room.updatedAtMs = Date.now();
    const stateUpdate = buildStateUpdate(room, userId, payload.action);
    io.to(payload.group_id).emit('session:state_updated', stateUpdate);
    ack?.({ ok: true, state: stateUpdate });
  });

  /** UC-07: Append a song to the shared Music queue. */
  socket.on('queue:add', (payload: QueueAddPayload, ack?: (resp: unknown) => void) => {
    const room = roomsByGroupId.get(payload.group_id);
    const media = mediaCatalog.find((m) => m.id === payload.media_id);
    if (!room || room.sessionType !== 'MUSIC') {
      ack?.(createErrorEnvelope('INVALID_ACTION', 'Queue operations are only valid in Music rooms.'));
      return;
    }
    if (!media || (media.type !== 'SONG' && media.type !== 'AUDIO')) {
      ack?.(createErrorEnvelope('INVALID_MEDIA_ID', 'Only audio/song items can be queued.'));
      return;
    }
    const item: QueueItemDto = {
      id: `q_${crypto.randomBytes(4).toString('hex')}`,
      media_id: media.id,
      title: media.title,
      requester_id: payload.requester_id || userId,
      position: room.queue.length,
    };
    room.queue.push(item);
    io.to(payload.group_id).emit('queue:updated', { group_id: payload.group_id, queue: room.queue });
    ack?.({ ok: true, queue: room.queue });
  });

  /** UC-08: Reorder songs in the shared Music queue. */
  socket.on('queue:reorder', (payload: QueueReorderPayload, ack?: (resp: unknown) => void) => {
    const room = roomsByGroupId.get(payload.group_id);
    if (!room || room.sessionType !== 'MUSIC') {
      ack?.(createErrorEnvelope('INVALID_ACTION', 'Queue operations are only valid in Music rooms.'));
      return;
    }
    const { from_index: fromIndex, to_index: toIndex } = payload;
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= room.queue.length || toIndex >= room.queue.length) {
      ack?.(createErrorEnvelope('INVALID_ACTION', 'Queue indices out of range.'));
      return;
    }
    const [moved] = room.queue.splice(fromIndex, 1);
    room.queue.splice(toIndex, 0, moved);
    room.queue = room.queue.map((entry, idx) => ({ ...entry, position: idx }));
    io.to(payload.group_id).emit('queue:updated', { group_id: payload.group_id, queue: room.queue });
    ack?.({ ok: true, queue: room.queue });
  });

  /** UC-09: Broadcast live room chat message. */
  socket.on('chat:send', (payload: ChatSendPayload, ack?: (resp: unknown) => void) => {
    const room = roomsByGroupId.get(payload.group_id);
    if (!room || !payload.content.trim()) {
      ack?.(createErrorEnvelope('INVALID_REQUEST', 'Valid room and non-empty message content required.'));
      return;
    }
    const existing = seenClientMessageIds.get(payload.client_message_id);
    if (existing) {
      ack?.({ ok: true, message: existing });
      return;
    }
    const message: ChatMessageDto = {
      id: `msg_${crypto.randomBytes(4).toString('hex')}`,
      client_message_id: payload.client_message_id,
      group_id: payload.group_id,
      sender_id: payload.sender_id || userId,
      content: payload.content.trim(),
      msg_type: payload.msg_type ?? 'TEXT',
      created_at: new Date().toISOString(),
    };
    seenClientMessageIds.set(payload.client_message_id, message);
    room.messages.push(message);
    io.to(payload.group_id).emit('chat:message', message);
    ack?.({ ok: true, message });
  });

  /** UC-10: Atomically switch room mode (Music <-> YouTube), clearing active media & song queue. */
  socket.on('room:mode_switch', (payload: RoomModeSwitchPayload, ack?: (resp: unknown) => void) => {
    const room = roomsByGroupId.get(payload.group_id);
    if (!room) {
      ack?.(createErrorEnvelope('ROOM_NOT_FOUND', 'Active room not found.'));
      return;
    }
    room.sessionType = payload.target_mode;
    room.currentMedia = null;
    room.isPlaying = false;
    room.playbackPositionMs = 0;
    room.queue = [];
    room.updatedAtMs = Date.now();
    const event = {
      group_id: room.groupId,
      session_type: room.sessionType,
      triggered_by: payload.triggered_by || userId,
      server_timestamp_ms: Date.now(),
    };
    io.to(payload.group_id).emit('room:mode_switched', event);
    ack?.({ ok: true, ...event });
  });
});

httpServer.listen(PORT, () => {
  console.log(`ChillTogether unified server listening on http://localhost:${PORT}`);
});
