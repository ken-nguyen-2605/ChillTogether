import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { test, type TestContext } from 'node:test';
import type { APIGatewayProxyEventV2, APIGatewayProxyWebsocketEventV2 } from 'aws-lambda';
import { Pool } from 'pg';
import { ApiClient } from '../../mobile/src/frameworks-and-drivers/network/api-client.js';
import { SocketManager } from '../../mobile/src/frameworks-and-drivers/network/socket-manager.js';
import {
  DEFAULT_MEDIA_CATALOG,
  type RoomRuntimeState,
} from '../src/enterprise-business-rules/entities/index.js';
import { startLocalDevServer } from '../src/frameworks-and-drivers/http/local-dev-server.js';
import { PostgresRoomRepository } from '../src/frameworks-and-drivers/postgres/room.repository.pg.js';
import type { StartSessionResponse, ChatMessageDto, QueueItemDto } from '../src/types/contracts.js';

const host = 'guest_host_device';
const member = 'guest_member_device';

async function startServer(t: TestContext) {
  const environment = {
    PORT: '0',
    DATABASE_URL: '',
    DYNAMODB_TABLE_NAME: '',
    MUSIC_PROVIDER: 'none',
    YOUTUBE_API_KEY: '',
  };
  const previous = Object.fromEntries(
    Object.keys(environment).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, environment);
  const server = startLocalDevServer();
  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  await once(server, 'listening');
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const startBody = { media_id: DEFAULT_MEDIA_CATALOG[0].id, session_type: 'MUSIC' };

test('guests can discover media and use room HTTP routes without an account', async (t) => {
  const base = await startServer(t);
  assert.equal((await fetch(base + '/api/v1/media')).status, 200);
  const owner = new ApiClient(base, host);
  const visitor = new ApiClient(base, member);
  const room = await owner.request<StartSessionResponse>('/api/v1/groups/http-room/session/start', {
    method: 'POST',
    body: JSON.stringify(startBody),
  });
  assert.equal((room as StartSessionResponse & { host_user_id: string }).host_user_id, host);
  const joined = await visitor.request<StartSessionResponse>('/api/v1/rooms/join', {
    method: 'POST',
    body: JSON.stringify({ invite_code: room.invite_code }),
  });
  assert.equal(joined.group_id, room.group_id);
  const message = await visitor.request<ChatMessageDto>(
    `/api/v1/groups/${room.group_id}/messages`,
    {
      method: 'POST',
      body: JSON.stringify({
        client_message_id: 'http-message',
        content: 'Hello from a guest',
        msg_type: 'TEXT',
      }),
    },
  );
  assert.equal(message.sender_id, member);
  const history = await owner.request<{ messages: ChatMessageDto[] }>(
    `/api/v1/groups/${room.group_id}/messages`,
  );
  assert.equal(history.messages[0].sender_id, member);
  await assert.rejects(
    new ApiClient(base).request('/api/v1/groups/no-id/session/start', {
      method: 'POST',
      body: JSON.stringify(startBody),
    }),
    { status: 400 },
  );
  await assert.rejects(
    new ApiClient(base, 'invalid').request('/api/v1/rooms/join', { method: 'POST', body: '{}' }),
    { status: 400 },
  );
  for (const route of ['signup', 'verify-otp', 'resend-otp', 'token']) {
    assert.equal((await fetch(base + '/api/v1/auth/' + route, { method: 'POST' })).status, 404);
  }
});

test('two guest sockets keep hosts, chat, queue and mode switching consistent', async (t) => {
  const base = await startServer(t);
  const room = await new ApiClient(base, host).request<StartSessionResponse>(
    '/api/v1/groups/socket-room/session/start',
    { method: 'POST', body: JSON.stringify(startBody) },
  );
  const owner = new SocketManager(base);
  const visitor = new SocketManager(base);
  try {
    await owner.ensureConnected(host);
    await owner.emitWithAck('room:join', { group_id: room.group_id });
    await visitor.ensureConnected(member);
    const joined = await visitor.emitWithAck<{ sync_state: { active_participant_count: number } }>(
      'room:join',
      { group_id: room.group_id, invite_code: room.invite_code },
    );
    assert.equal(joined.sync_state.active_participant_count, 2);
    const added = await visitor.emitWithAck<{ added_item: QueueItemDto }>('queue:add', {
      group_id: room.group_id,
      media_id: startBody.media_id,
      requester_id: 'forged_actor',
    });
    assert.equal(added.added_item.requester_id, member);
    const chat = await visitor.emitWithAck<{ message: ChatMessageDto }>('chat:send', {
      group_id: room.group_id,
      sender_id: 'forged_actor',
      client_message_id: 'socket-message',
      content: 'Guest chat',
      msg_type: 'TEXT',
    });
    assert.equal(chat.message.sender_id, member);
    const switched = await visitor.emitWithAck<{ triggered_by: string; session_type: string }>(
      'room:mode_switch',
      { group_id: room.group_id, target_mode: 'YOUTUBE', triggered_by: 'forged_actor' },
    );
    assert.equal(switched.triggered_by, member);
    assert.equal(switched.session_type, 'YOUTUBE');
    await visitor.emitWithAck('room:leave', { group_id: room.group_id });
    await owner.emitWithAck('room:leave', { group_id: room.group_id });
  } finally {
    owner.disconnect();
    visitor.disconnect();
  }
});

test('Lambda routes accept the same guest identity and public media discovery', async (t) => {
  await startServer(t);
  const rooms = await import('../src/frameworks-and-drivers/lambda/rooms.handler.js');
  const media = await import('../src/frameworks-and-drivers/lambda/media.handler.js');
  const realtime = await import('../src/frameworks-and-drivers/lambda/realtime.handler.js');
  const event = (method: string, path: string, guestId?: string): APIGatewayProxyEventV2 =>
    ({
      version: '2.0',
      rawPath: path,
      headers: guestId ? { 'X-Guest-Id': guestId } : {},
      body: JSON.stringify(startBody),
      requestContext: { http: { method } },
    }) as APIGatewayProxyEventV2;
  assert.equal((await media.handler(event('GET', '/api/v1/media'))).statusCode, 200);
  assert.equal(
    (await rooms.handler(event('POST', '/api/v1/groups/lambda-room/session/start'))).statusCode,
    400,
  );
  const room = await rooms.handler(event('POST', '/api/v1/groups/lambda-room/session/start', host));
  assert.equal(room.statusCode, 200);
  assert.equal(JSON.parse(String(room.body)).host_user_id, host);
  assert.ok(String(room.headers?.['access-control-allow-headers']).includes('X-Guest-Id'));
  const connection = (guestId?: string) =>
    ({
      requestContext: { routeKey: '$connect', connectionId: 'guest-lambda-connection' },
      queryStringParameters: guestId ? { guest_id: guestId } : {},
    }) as unknown as APIGatewayProxyWebsocketEventV2;
  assert.equal((await realtime.handler(connection())).statusCode, 400);
  assert.equal((await realtime.handler(connection(member))).statusCode, 200);
});

test(
  'PostgreSQL guest rooms, queues and chat persist without account tables',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const schema = `guest_test_${crypto.randomUUID().replaceAll('-', '')}`;
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      options: `-csearch_path=${schema}`,
    });
    t.after(async () => {
      await pool.end();
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
      await admin.end();
    });
    await pool.query(await readFile(new URL('../src/db/schema.sql', import.meta.url), 'utf8'));
    const repo = new PostgresRoomRepository(pool);
    const room: RoomRuntimeState = {
      groupId: 'pg-guest-room',
      sessionId: 'pg-guest-session',
      inviteCode: 'GUEST1',
      hostUserId: host,
      sessionType: 'MUSIC',
      currentMedia: DEFAULT_MEDIA_CATALOG[0],
      isPlaying: true,
      playbackPositionMs: 0,
      updatedAtMs: Date.now(),
      activeParticipantCount: 2,
      queue: [
        {
          id: 'guest-queue-item',
          media_id: startBody.media_id,
          title: 'Guest song',
          requester_id: member,
          position: 0,
        },
      ],
    };
    await repo.saveRoom(room);
    await repo.saveMessage({
      id: 'pg-guest-message',
      client_message_id: 'pg-client-message',
      group_id: room.groupId,
      sender_id: member,
      content: 'Persistent guest chat',
      msg_type: 'TEXT',
      created_at: new Date().toISOString(),
    });
    const reopened = new PostgresRoomRepository(pool);
    assert.equal((await reopened.findByInviteCode('GUEST1'))?.hostUserId, host);
    assert.equal((await reopened.findByGroupId(room.groupId))?.queue[0].requester_id, member);
    assert.equal((await reopened.listMessages(room.groupId))[0].sender_id, member);
    const tables = await pool.query<{ tablename: string }>(
      'SELECT tablename FROM pg_tables WHERE schemaname = $1',
      [schema],
    );
    assert.deepEqual(tables.rows.map((row) => row.tablename).sort(), [
      'active_rooms',
      'media_items',
      'queue_items',
      'room_messages',
    ]);
  },
);
