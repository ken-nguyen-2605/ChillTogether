import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { mock, test } from 'node:test';
import { Pool } from 'pg';
import {
  GetRoomMessagesUseCase,
  PostChatMessageUseCase,
} from '../src/application-business-rules/usecases/room.usecases.js';
import { HandleChatSendUseCase } from '../src/application-business-rules/usecases/realtime.usecases.js';
import { MemoryRoomRepository } from '../src/frameworks-and-drivers/memory/room.repository.memory.js';
import { MemoryUserRepository } from '../src/frameworks-and-drivers/memory/user.repository.memory.js';
import { PostgresRoomRepository } from '../src/frameworks-and-drivers/postgres/room.repository.pg.js';
import { startLocalDevServer } from '../src/frameworks-and-drivers/http/local-dev-server.js';
import type { ChatMessageDto, MessageType } from '../src/types/contracts.js';

function createBroadcaster() {
  const broadcastToRoom = mock.fn(
    async (_groupId: string, _event: string, _payload: unknown) => {},
  );
  return { broadcastToRoom };
}

test('PostChatMessageUseCase persists new messages, resolves sender_name, and broadcasts chat:message once', async () => {
  const roomRepo = new MemoryRoomRepository();
  const userRepo = new MemoryUserRepository();
  await userRepo.saveUser({
    id: 'usr_alice',
    username: 'Alice',
    email: 'alice@example.test',
    passwordHash: 'hash',
    avatarUrl: null,
    isVerified: true,
    createdAtIso: new Date().toISOString(),
  });
  const broadcaster = createBroadcaster();
  const usecase = new PostChatMessageUseCase(roomRepo, broadcaster, userRepo);

  const first = await usecase.execute({
    groupId: 'grp_chat_1',
    senderId: 'usr_alice',
    body: {
      client_message_id: 'cm_101',
      content: '  Hello room!  ',
      msg_type: 'TEXT',
    },
  });

  assert.equal(first.client_message_id, 'cm_101');
  assert.equal(first.content, 'Hello room!');
  assert.equal(first.sender_id, 'usr_alice');
  assert.equal(first.sender_name, 'Alice');
  assert.equal(first.msg_type, 'TEXT');
  assert.equal(broadcaster.broadcastToRoom.mock.callCount(), 1);
  assert.deepEqual(broadcaster.broadcastToRoom.mock.calls[0].arguments, [
    'grp_chat_1',
    'chat:message',
    first,
  ]);

  // Retry with the exact same client_message_id is idempotent and does NOT re-broadcast
  const retry = await usecase.execute({
    groupId: 'grp_chat_1',
    senderId: 'usr_alice',
    body: {
      client_message_id: 'cm_101',
      content: 'Hello room!',
      msg_type: 'TEXT',
    },
  });

  assert.deepEqual(retry, first);
  assert.equal(broadcaster.broadcastToRoom.mock.callCount(), 1);
  assert.equal((await roomRepo.listMessages('grp_chat_1')).length, 1);
});

test('PostChatMessageUseCase succeeds even if userRepo.findById fails (e.g. unreachable Postgres or non-UUID guest id)', async () => {
  const roomRepo = new MemoryRoomRepository();
  const brokenUserRepo = new MemoryUserRepository();
  mock.method(brokenUserRepo, 'findById', async () => {
    throw new Error('PostgreSQL connection refused');
  });
  const broadcaster = createBroadcaster();
  const usecase = new PostChatMessageUseCase(roomRepo, broadcaster, brokenUserRepo);

  const msg = await usecase.execute({
    groupId: 'grp_guest_chat',
    senderId: 'usr_dev_guest',
    body: {
      client_message_id: 'cm_guest_1',
      content: 'Hello from guest!',
      msg_type: 'TEXT',
      sender_name: 'Guest',
    },
  });

  assert.equal(msg.sender_id, 'usr_dev_guest');
  assert.equal(msg.sender_name, 'Guest');
  assert.equal(msg.content, 'Hello from guest!');
  assert.equal(broadcaster.broadcastToRoom.mock.callCount(), 1);
});

test('PostChatMessageUseCase handles concurrent duplicate client_message_id without duplicate storage or broadcast', async () => {
  const roomRepo = new MemoryRoomRepository();
  const broadcaster = createBroadcaster();
  const usecase = new PostChatMessageUseCase(roomRepo, broadcaster);

  const [a, b] = await Promise.all([
    usecase.execute({
      groupId: 'grp_race',
      senderId: 'usr_1',
      body: { client_message_id: 'cm_race_1', content: 'Same msg', msg_type: 'TEXT' },
    }),
    usecase.execute({
      groupId: 'grp_race',
      senderId: 'usr_1',
      body: { client_message_id: 'cm_race_1', content: 'Same msg', msg_type: 'TEXT' },
    }),
  ]);

  assert.equal(a.id, b.id);
  assert.equal((await roomRepo.listMessages('grp_race')).length, 1);
  assert.equal(broadcaster.broadcastToRoom.mock.callCount(), 1);
});

test('PostChatMessageUseCase rejects empty content, oversized messages, and invalid msg_type without broadcasting', async () => {
  const roomRepo = new MemoryRoomRepository();
  const broadcaster = createBroadcaster();
  const usecase = new PostChatMessageUseCase(roomRepo, broadcaster);

  await assert.rejects(
    usecase.execute({
      groupId: 'grp_val',
      senderId: 'usr_1',
      body: { client_message_id: 'cm_empty', content: '   ', msg_type: 'TEXT' },
    }),
    { code: 'INVALID_REQUEST' },
  );

  await assert.rejects(
    usecase.execute({
      groupId: 'grp_val',
      senderId: 'usr_1',
      body: { client_message_id: 'cm_long', content: 'a'.repeat(1001), msg_type: 'TEXT' },
    }),
    { code: 'INVALID_REQUEST' },
  );

  await assert.rejects(
    usecase.execute({
      groupId: 'grp_val',
      senderId: 'usr_1',
      body: {
        client_message_id: 'cm_bad_type',
        content: 'hello',
        msg_type: 'IMAGE' as unknown as MessageType,
      },
    }),
    { code: 'INVALID_REQUEST' },
  );

  assert.equal(broadcaster.broadcastToRoom.mock.callCount(), 0);
});

test('GetRoomMessagesUseCase clamps limit to [1, 100] and preserves chronological order', async () => {
  const roomRepo = new MemoryRoomRepository();
  const postUseCase = new PostChatMessageUseCase(roomRepo);
  const listUseCase = new GetRoomMessagesUseCase(roomRepo);

  for (let i = 1; i <= 110; i += 1) {
    await postUseCase.execute({
      groupId: 'grp_cap',
      senderId: 'usr_1',
      body: {
        client_message_id: `cm_cap_${i}`,
        content: `Message #${i}`,
        msg_type: 'TEXT',
      },
    });
  }

  const latestDefault = await listUseCase.execute({ groupId: 'grp_cap' });
  assert.equal(latestDefault.length, 100);
  assert.equal(latestDefault[0].content, 'Message #11');
  assert.equal(latestDefault[99].content, 'Message #110');

  const clampedHigh = await listUseCase.execute({ groupId: 'grp_cap', limit: 500 });
  assert.equal(clampedHigh.length, 100);

  const clampedLow = await listUseCase.execute({ groupId: 'grp_cap', limit: 0 });
  assert.equal(clampedLow.length, 1);
  assert.equal(clampedLow[0].content, 'Message #110');
});

test('HandleChatSendUseCase resolves sender_name and avoids duplicate broadcast after REST persistence', async () => {
  const roomRepo = new MemoryRoomRepository();
  await roomRepo.saveRoom({
    sessionId: 'sess_1',
    groupId: 'grp_ws',
    inviteCode: 'CHAT01',
    hostUserId: 'usr_host',
    sessionType: 'MUSIC',
    currentMedia: null,
    isPlaying: false,
    playbackPositionMs: 0,
    updatedAtMs: Date.now(),
    activeParticipantCount: 2,
    queue: [],
  });
  const broadcaster = createBroadcaster();
  const postUseCase = new PostChatMessageUseCase(roomRepo, broadcaster);
  const wsUseCase = new HandleChatSendUseCase(roomRepo, broadcaster);

  const created = await postUseCase.execute({
    groupId: 'grp_ws',
    senderId: 'usr_host',
    body: {
      client_message_id: 'cm_shared_1',
      content: 'Hi via REST',
      msg_type: 'TEXT',
      sender_name: 'Host',
    },
  });
  assert.equal(broadcaster.broadcastToRoom.mock.callCount(), 1);

  const wsDup = await wsUseCase.execute({
    userId: 'usr_host',
    payload: {
      group_id: 'grp_ws',
      sender_id: 'usr_host',
      client_message_id: 'cm_shared_1',
      content: 'Hi via REST',
      msg_type: 'TEXT',
    },
  });
  assert.deepEqual(wsDup.message, created);
  assert.equal(broadcaster.broadcastToRoom.mock.callCount(), 1);
});

test('HTTP POST /api/v1/groups/:id/messages persists idempotently and broadcasts chat:message over Socket.IO', async () => {
  const previousPort = process.env.PORT;
  const previousGuest = process.env.ALLOW_DEV_GUEST_AUTH;
  const previousDb = process.env.DATABASE_URL;
  const previousDdb = process.env.DYNAMODB_TABLE_NAME;
  process.env.PORT = '0';
  process.env.ALLOW_DEV_GUEST_AUTH = 'true';
  process.env.DATABASE_URL = '';
  process.env.DYNAMODB_TABLE_NAME = '';

  const server = startLocalDevServer();
  await once(server, 'listening');
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const wsUrl = `ws://127.0.0.1:${address.port}/socket.io/?EIO=4&transport=websocket`;

  const ws = new WebSocket(wsUrl);
  const received: ChatMessageDto[] = [];
  let resolveConnected!: () => void;
  let resolveJoined!: () => void;
  let resolveTwoMessages!: () => void;
  const connectedPromise = new Promise<void>((r) => {
    resolveConnected = r;
  });
  const joinedPromise = new Promise<void>((r) => {
    resolveJoined = r;
  });
  let broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  const twoMessagesPromise = new Promise<void>((r, reject) => {
    broadcastTimer = setTimeout(
      () => reject(new Error('Timed out waiting for 2 chat:message broadcasts')),
      2500,
    );
    resolveTwoMessages = () => {
      if (broadcastTimer) {
        clearTimeout(broadcastTimer);
        broadcastTimer = null;
      }
      r();
    };
  });

  ws.addEventListener('message', (event) => {
    const text = String(event.data);
    if (text.startsWith('0')) {
      ws.send('40{"userId":"usr_listener_b"}');
      return;
    }
    if (text.startsWith('40')) {
      resolveConnected();
      return;
    }
    if (text.startsWith('430')) {
      resolveJoined();
      return;
    }
    if (text.startsWith('42')) {
      const [evtName, payload] = JSON.parse(text.slice(2)) as [string, ChatMessageDto];
      if (evtName === 'chat:message') {
        received.push(payload);
        if (received.length >= 2) {
          resolveTwoMessages();
        }
      }
    }
  });

  try {
    await connectedPromise;

    // Start a room so socketB can join via room:join
    const startRes = await fetch(`${baseUrl}/api/v1/groups/grp_live_chat/session/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_id: 'm_987654321',
        session_type: 'MUSIC',
        initial_position_ms: 0,
        permission_mode: 'HOST_ONLY',
      }),
    });
    assert.equal(startRes.status, 200);

    ws.send('420["room:join",{"group_id":"grp_live_chat"}]');
    await joinedPromise;

    const postText = await fetch(`${baseUrl}/api/v1/groups/grp_live_chat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_message_id: 'cm_live_1',
        content: 'Streaming sounds great!',
        msg_type: 'TEXT',
        sender_name: 'Alice',
      }),
    });
    assert.equal(postText.status, 201);
    const createdText = (await postText.json()) as ChatMessageDto;
    assert.equal(createdText.sender_name, 'Alice');

    // Retry the exact same client_message_id: must NOT trigger a second broadcast
    const retryText = await fetch(`${baseUrl}/api/v1/groups/grp_live_chat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_message_id: 'cm_live_1',
        content: 'Streaming sounds great!',
        msg_type: 'TEXT',
        sender_name: 'Alice',
      }),
    });
    assert.equal(retryText.status, 201);
    const retriedBody = (await retryText.json()) as ChatMessageDto;
    assert.equal(retriedBody.id, createdText.id);

    // Send a reaction
    const postReaction = await fetch(`${baseUrl}/api/v1/groups/grp_live_chat/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_message_id: 'cm_live_2',
        content: '🔥',
        msg_type: 'REACTION',
        sender_name: 'Alice',
      }),
    });
    assert.equal(postReaction.status, 201);

    await twoMessagesPromise;
    assert.equal(received.length, 2);
    assert.equal(received[0].client_message_id, 'cm_live_1');
    assert.equal(received[0].content, 'Streaming sounds great!');
    assert.equal(received[1].client_message_id, 'cm_live_2');
    assert.equal(received[1].msg_type, 'REACTION');

    const historyRes = await fetch(`${baseUrl}/api/v1/groups/grp_live_chat/messages?limit=100`);
    assert.equal(historyRes.status, 200);
    const historyBody = (await historyRes.json()) as { messages: ChatMessageDto[] };
    assert.equal(historyBody.messages.length, 2);
    assert.equal(historyBody.messages[0].id, createdText.id);
    assert.equal(historyBody.messages[1].content, '🔥');
  } finally {
    if (broadcastTimer) {
      clearTimeout(broadcastTimer);
    }
    ws.close();
    server.close();
    if (previousPort === undefined) delete process.env.PORT;
    else process.env.PORT = previousPort;
    if (previousGuest === undefined) delete process.env.ALLOW_DEV_GUEST_AUTH;
    else process.env.ALLOW_DEV_GUEST_AUTH = previousGuest;
    if (previousDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDb;
    if (previousDdb === undefined) delete process.env.DYNAMODB_TABLE_NAME;
    else process.env.DYNAMODB_TABLE_NAME = previousDdb;
  }
});

test(
  'PostgreSQL persists room messages with sender_name and deduplicates client_message_id',
  { skip: !process.env.TEST_DATABASE_URL },
  async () => {
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
    const repo = new PostgresRoomRepository(pool);
    const groupId = `grp_pg_chat_${Date.now()}`;
    const clientMessageId = `cm_pg_${Date.now()}`;
    try {
      const msg: ChatMessageDto = {
        id: `msg_pg_${Date.now()}`,
        client_message_id: clientMessageId,
        group_id: groupId,
        sender_id: 'usr_pg_1',
        sender_name: 'PgUser',
        content: 'Persisted in Postgres',
        msg_type: 'TEXT',
        created_at: new Date().toISOString(),
      };
      await repo.saveMessage(msg);
      await repo.saveMessage({ ...msg, id: `msg_pg_dup_${Date.now()}` });

      const found = await repo.findMessageByClientId(clientMessageId);
      assert.ok(found);
      assert.equal(found.id, msg.id);
      assert.equal(found.sender_name, 'PgUser');

      const listed = await repo.listMessages(groupId, 100);
      assert.equal(listed.length, 1);
      assert.equal(listed[0].content, 'Persisted in Postgres');
    } finally {
      await pool.query('DELETE FROM room_messages WHERE group_id = $1', [groupId]).catch(() => {});
      await pool.end();
    }
  },
);
