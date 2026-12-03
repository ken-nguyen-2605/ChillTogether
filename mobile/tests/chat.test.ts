import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { test } from "node:test";
import { ChatMessage } from "../src/enterprise-business-rules/entities/chat-message.entity";
import { MediaItem } from "../src/enterprise-business-rules/entities/media-item.entity";
import { ChatWhilePlayingInteractor } from "../src/application-business-rules/interactors/chat-while-playing.interactor";
import { ApiClient } from "../src/frameworks-and-drivers/network/api-client";
import { SocketManager } from "../src/frameworks-and-drivers/network/socket-manager";
import { ApiChatRepository } from "../src/frameworks-and-drivers/repositories/api/chat.repository.api";
import {
  DisplayNameStore,
  MAX_DISPLAY_NAME_LENGTH,
  normalizeDisplayName,
  type DisplayNameStorage,
} from "../src/frameworks-and-drivers/repositories/local/display-name.store";
import {
  MAX_RECENT_MEDIA,
  RecentMediaStore,
} from "../src/frameworks-and-drivers/repositories/local/recent-media.store";
import {
  SqliteChatMessageStore,
  type SqliteAsyncDriver,
} from "../src/frameworks-and-drivers/repositories/local/chat-message.store.sqlite";
import { MAX_LOCAL_CHAT_HISTORY_PER_GROUP } from "../src/frameworks-and-drivers/storage/local-sqlite-schema";

function createNodeSqliteDriver(db = new DatabaseSync(":memory:")): {
  db: DatabaseSync;
  driver: SqliteAsyncDriver;
} {
  const driver: SqliteAsyncDriver = {
    async execAsync(source: string) {
      db.exec(source);
    },
    async runAsync(source: string, ...params: unknown[]) {
      db.prepare(source).run(...(params as SQLInputValue[]));
    },
    async getAllAsync<T>(source: string, ...params: unknown[]) {
      return db.prepare(source).all(...(params as SQLInputValue[])) as T[];
    },
    async getFirstAsync<T>(source: string, ...params: unknown[]) {
      return (db.prepare(source).get(...(params as SQLInputValue[])) as T | undefined) ?? null;
    },
  };
  return { db, driver };
}

test("SqliteChatMessageStore caches latest 100 SENT messages per group while keeping PENDING messages", async () => {
  const { driver } = createNodeSqliteDriver();
  const store = new SqliteChatMessageStore(async () => driver);
  const baseMs = Date.UTC(2026, 11, 3, 12, 0, 0);

  for (let i = 1; i <= 115; i += 1) {
    await store.upsertMessage(
      new ChatMessage({
        id: `msg_${i}`,
        clientMessageId: `cm_${i}`,
        groupId: "grp_1",
        senderId: "usr_a",
        senderName: "Alice",
        content: `Sent #${i}`,
        msgType: "TEXT",
        createdAt: new Date(baseMs + i * 1000).toISOString(),
        syncStatus: "SENT",
      }),
    );
  }

  // Also add an unsent PENDING message and another group's message
  await store.upsertMessage(
    new ChatMessage({
      id: "local_pending_1",
      clientMessageId: "cm_pending_1",
      groupId: "grp_1",
      senderId: "usr_a",
      senderName: "Alice",
      content: "Queued while offline",
      msgType: "TEXT",
      createdAt: new Date(baseMs + 200_000).toISOString(),
      syncStatus: "PENDING",
    }),
  );
  await store.upsertMessage(
    new ChatMessage({
      id: "msg_other_1",
      clientMessageId: "cm_other_1",
      groupId: "grp_2",
      senderId: "usr_b",
      senderName: "Bob",
      content: "Different room",
      msgType: "TEXT",
      createdAt: new Date(baseMs + 500).toISOString(),
      syncStatus: "SENT",
    }),
  );

  const cached = await store.listMessages("grp_1", MAX_LOCAL_CHAT_HISTORY_PER_GROUP);
  const sent = cached.filter((m) => m.syncStatus === "SENT");
  const pending = cached.filter((m) => m.syncStatus === "PENDING");

  assert.equal(sent.length, 100);
  assert.equal(sent[0].content, "Sent #16");
  assert.equal(sent[99].content, "Sent #115");
  assert.equal(sent[99].senderName, "Alice");
  assert.equal(pending.length, 1);
  assert.equal(pending[0].content, "Queued while offline");

  const otherRoom = await store.listMessages("grp_2", 100);
  assert.equal(otherRoom.length, 1);
  assert.equal(otherRoom[0].content, "Different room");
});

test("SqliteChatMessageStore migrates legacy messages table missing client_message_id and sender_name", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE messages (
      message_id TEXT PRIMARY KEY NOT NULL,
      group_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      content TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('TEXT', 'SYSTEM', 'REACTION')),
      created_at TEXT NOT NULL,
      sync_status TEXT NOT NULL CHECK (sync_status IN ('PENDING', 'SENT', 'FAILED'))
    );
    INSERT INTO messages (message_id, group_id, sender, content, type, created_at, sync_status)
    VALUES ('legacy_1', 'grp_legacy', 'usr_old', 'Legacy cached line', 'TEXT', '2026-12-03T10:00:00.000Z', 'SENT');
  `);
  const { driver } = createNodeSqliteDriver(db);
  const store = new SqliteChatMessageStore(async () => driver);

  const initial = await store.listMessages("grp_legacy", 100);
  assert.equal(initial.length, 1);
  assert.equal(initial[0].clientMessageId, "legacy_1");

  await store.upsertMessage(
    new ChatMessage({
      id: "msg_new_1",
      clientMessageId: "cm_new_1",
      groupId: "grp_legacy",
      senderId: "usr_new",
      senderName: "Nora",
      content: "After migration",
      msgType: "TEXT",
      createdAt: "2026-12-03T10:01:00.000Z",
      syncStatus: "SENT",
    }),
  );

  const updated = await store.listMessages("grp_legacy", 100);
  assert.equal(updated.length, 2);
  assert.equal(updated[1].senderName, "Nora");
});

test("ChatWhilePlayingInteractor queues PENDING messages offline and flushes idempotently on reconnect", async (t) => {
  const { driver } = createNodeSqliteDriver();
  const store = new SqliteChatMessageStore(async () => driver);
  const api = new ApiClient("http://chat.test");
  const socket = new SocketManager("http://chat.test");
  const repo = new ApiChatRepository(api, socket, store);
  const interactor = new ChatWhilePlayingInteractor(repo);

  let online = false;
  const postedBodies: { client_message_id: string; content: string; msg_type: string }[] = [];

  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (!online) {
      throw new TypeError("Network offline");
    }
    if (String(url).includes("/messages") && init?.method === "POST") {
      const body = JSON.parse(String(init.body)) as {
        client_message_id: string;
        content: string;
        msg_type: string;
        sender_name?: string;
      };
      postedBodies.push(body);
      return Response.json(
        {
          id: `srv_${body.client_message_id}`,
          client_message_id: body.client_message_id,
          group_id: "grp_offline",
          sender_id: "usr_1",
          sender_name: body.sender_name ?? "Alice",
          content: body.content,
          msg_type: body.msg_type,
          created_at: "2026-12-03T12:10:00.000Z",
        },
        { status: 201 },
      );
    }
    return Response.json({ messages: [] });
  });

  // 1. Send while offline -> persisted as PENDING in SQLite
  const optimisticSeen: ChatMessage[] = [];
  const pendingResult = await interactor.sendMessage({
    groupId: "grp_offline",
    content: "Sent on subway",
    msgType: "TEXT",
    senderId: "usr_1",
    senderName: "Alice",
    onOptimistic: (m) => optimisticSeen.push(m),
  });

  assert.equal(optimisticSeen.length, 1);
  assert.equal(pendingResult.syncStatus, "PENDING");
  assert.equal(pendingResult.clientMessageId, optimisticSeen[0].clientMessageId);

  const cachedOffline = await interactor.loadCachedHistory("grp_offline");
  assert.equal(cachedOffline.length, 1);
  assert.equal(cachedOffline[0].syncStatus, "PENDING");

  // 2. Come back online and flush pending messages concurrently (must send only once with same client_message_id)
  online = true;
  const [flushedA, flushedB] = await Promise.all([
    interactor.flushPending("grp_offline"),
    interactor.flushPending("grp_offline"),
  ]);

  assert.equal(postedBodies.length, 1);
  assert.equal(postedBodies[0].client_message_id, pendingResult.clientMessageId);
  assert.equal(flushedA.length, 1);
  assert.equal(flushedA[0].syncStatus, "SENT");
  assert.equal(flushedA[0].id, `srv_${pendingResult.clientMessageId}`);
  assert.equal(flushedB.length, 1);
  assert.equal(flushedB[0].syncStatus, "SENT");
});

test("ChatWhilePlayingInteractor marks 4xx failures as FAILED and retries with the same client_message_id", async (t) => {
  const { driver } = createNodeSqliteDriver();
  const store = new SqliteChatMessageStore(async () => driver);
  const api = new ApiClient("http://chat.test");
  const socket = new SocketManager("http://chat.test");
  const repo = new ApiChatRepository(api, socket, store);
  const interactor = new ChatWhilePlayingInteractor(repo);

  let attempt = 0;
  const seenClientIds: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url, init) => {
    attempt += 1;
    const body = JSON.parse(String(init?.body)) as {
      client_message_id: string;
      content: string;
      msg_type: string;
    };
    seenClientIds.push(body.client_message_id);
    if (attempt === 1) {
      return Response.json(
        { error: { code: "FORBIDDEN", message: "Temporarily blocked" } },
        { status: 403 },
      );
    }
    return Response.json(
      {
        id: "srv_retried_1",
        client_message_id: body.client_message_id,
        group_id: "grp_retry",
        sender_id: "usr_1",
        content: body.content,
        msg_type: body.msg_type,
        created_at: "2026-12-03T12:15:00.000Z",
      },
      { status: 201 },
    );
  });

  const failed = await interactor.sendMessage({
    groupId: "grp_retry",
    content: "Try again",
    msgType: "TEXT",
    senderId: "usr_1",
  });
  assert.equal(failed.syncStatus, "FAILED");

  const retried = await interactor.retryMessage("grp_retry", failed.clientMessageId);
  assert.ok(retried);
  assert.equal(retried.syncStatus, "SENT");
  assert.equal(retried.id, "srv_retried_1");
  assert.deepEqual(seenClientIds, [failed.clientMessageId, failed.clientMessageId]);
});

test("End-to-end: two mobile clients sync live room chat + reactions + offline cache against real server", async () => {
  const prevPort = process.env.PORT;
  const prevGuest = process.env.ALLOW_DEV_GUEST_AUTH;
  const prevDb = process.env.DATABASE_URL;
  const prevDdb = process.env.DYNAMODB_TABLE_NAME;
  process.env.PORT = "0";
  process.env.ALLOW_DEV_GUEST_AUTH = "true";
  process.env.DATABASE_URL = "";
  process.env.DYNAMODB_TABLE_NAME = "";

  const { startLocalDevServer } =
    await import("../../server/src/frameworks-and-drivers/http/local-dev-server.js");
  const server = startLocalDevServer();
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const socketA = new SocketManager(baseUrl);
  const socketB = new SocketManager(baseUrl);

  try {
    const apiA = new ApiClient(baseUrl, "guest_alice_e2e");
    const apiB = new ApiClient(baseUrl, "guest_bob_e2e_01");
    const { driver: driverA } = createNodeSqliteDriver();
    const { driver: driverB } = createNodeSqliteDriver();
    const storeA = new SqliteChatMessageStore(async () => driverA);
    const storeB = new SqliteChatMessageStore(async () => driverB);
    const chatA = new ChatWhilePlayingInteractor(new ApiChatRepository(apiA, socketA, storeA));
    const chatB = new ChatWhilePlayingInteractor(new ApiChatRepository(apiB, socketB, storeB));

    // Start room & join both sockets
    await apiA.request("/api/v1/groups/grp_e2e_chat/session/start", {
      method: "POST",
      body: JSON.stringify({
        media_id: "m_987654321",
        session_type: "MUSIC",
        initial_position_ms: 0,
        permission_mode: "HOST_ONLY",
      }),
    });

    await socketA.ensureConnected("guest_alice_e2e");
    await socketA.emitWithAck("room:join", { group_id: "grp_e2e_chat" });
    await socketB.ensureConnected("guest_bob_e2e_01");
    await socketB.emitWithAck("room:join", { group_id: "grp_e2e_chat" });

    const receivedByB: ChatMessage[] = [];
    let resolveBoth!: () => void;
    const waitBoth = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for live messages on B")),
        2500,
      );
      resolveBoth = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    const subB = chatB.observeMessages("grp_e2e_chat", (msg) => {
      receivedByB.push(msg);
      if (receivedByB.length >= 2) {
        resolveBoth();
      }
    });

    const sentText = await chatA.sendMessage({
      groupId: "grp_e2e_chat",
      content: "Playing Lo-fi beats!",
      msgType: "TEXT",
      senderId: "usr_alice",
      senderName: "Alice",
    });
    const sentReaction = await chatA.sendMessage({
      groupId: "grp_e2e_chat",
      content: "💜",
      msgType: "REACTION",
      senderId: "usr_alice",
      senderName: "Alice",
    });

    await waitBoth;
    subB.unsubscribe();

    assert.equal(sentText.syncStatus, "SENT");
    assert.equal(sentReaction.syncStatus, "SENT");
    assert.equal(receivedByB.length, 2);
    assert.equal(receivedByB[0].content, "Playing Lo-fi beats!");
    assert.equal(receivedByB[0].senderName, "Alice");
    assert.equal(receivedByB[1].msgType, "REACTION");
    assert.equal(receivedByB[1].content, "💜");

    // Verify B's local SQLite cache has both messages even offline
    const cachedOnB = await chatB.loadCachedHistory("grp_e2e_chat");
    assert.equal(cachedOnB.length, 2);
    assert.equal(cachedOnB[0].id, sentText.id);
    assert.equal(cachedOnB[1].id, sentReaction.id);

    // Cold-start client C syncs history from server into fresh SQLite cache
    const { driver: driverC } = createNodeSqliteDriver();
    const chatC = new ChatWhilePlayingInteractor(
      new ApiChatRepository(
        new ApiClient(baseUrl, "guest_charlie_e2e"),
        new SocketManager(baseUrl),
        new SqliteChatMessageStore(async () => driverC),
      ),
    );
    const syncedOnC = await chatC.syncHistory("grp_e2e_chat");
    assert.equal(syncedOnC.length, 2);
    assert.equal(syncedOnC[0].content, "Playing Lo-fi beats!");
    assert.equal(syncedOnC[1].content, "💜");
  } finally {
    socketA.disconnect();
    socketB.disconnect();
    server.close();
    if (prevPort === undefined) delete process.env.PORT;
    else process.env.PORT = prevPort;
    if (prevGuest === undefined) delete process.env.ALLOW_DEV_GUEST_AUTH;
    else process.env.ALLOW_DEV_GUEST_AUTH = prevGuest;
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevDdb === undefined) delete process.env.DYNAMODB_TABLE_NAME;
    else process.env.DYNAMODB_TABLE_NAME = prevDdb;
  }
});

test("DisplayNameStore prompts on first launch, persists normalized name, allows updates, and keeps stable guest id", async () => {
  const values = new Map<string, string>();
  const storage: DisplayNameStorage = {
    async getItemAsync(key) {
      return values.get(key) ?? null;
    },
    async setItemAsync(key, value) {
      values.set(key, value);
    },
    async deleteItemAsync(key) {
      values.delete(key);
    },
  };

  const store = new DisplayNameStore(storage);
  assert.equal(await store.loadDisplayName(), null);

  assert.throws(() => normalizeDisplayName("   "), /enter your display name/i);
  assert.throws(
    () => normalizeDisplayName("a".repeat(MAX_DISPLAY_NAME_LENGTH + 1)),
    /characters or fewer/i,
  );

  const saved = await store.saveDisplayName("  Ken   Nguyen  ");
  assert.equal(saved, "Ken Nguyen");

  const reloadedStore = new DisplayNameStore(storage);
  assert.equal(await reloadedStore.loadDisplayName(), "Ken Nguyen");

  const updated = await reloadedStore.saveDisplayName("Thang");
  assert.equal(updated, "Thang");
  assert.equal(await store.loadDisplayName(), "Thang");

  const guestId1 = await store.loadOrCreateGuestId();
  const guestId2 = await reloadedStore.loadOrCreateGuestId();
  assert.match(guestId1, /^usr_guest_/);
  assert.equal(guestId2, guestId1);
});

test("RecentMediaStore keeps latest 10 unique played songs/videos in most-recent-first order", async () => {
  const values = new Map<string, string>();
  const storage: DisplayNameStorage = {
    async getItemAsync(key) {
      return values.get(key) ?? null;
    },
    async setItemAsync(key, value) {
      values.set(key, value);
    },
    async deleteItemAsync(key) {
      values.delete(key);
    },
  };

  const store = new RecentMediaStore(storage);
  assert.deepEqual(await store.loadRecentMedia(), []);

  for (let i = 1; i <= 12; i += 1) {
    await store.recordPlayedMedia(
      new MediaItem({
        id: `media_${i}`,
        title: `Track ${i}`,
        type: i % 2 === 0 ? "YOUTUBE" : "SONG",
        streamUrl: `https://example.test/${i}`,
        durationMs: i * 1000,
        thumbnailUrl: null,
      }),
    );
  }

  // Replaying media_5 should move it to the top without duplicating
  await store.recordPlayedMedia(
    new MediaItem({
      id: "media_5",
      title: "Track 5",
      type: "SONG",
      streamUrl: "https://example.test/5",
      durationMs: 5000,
      thumbnailUrl: null,
    }),
  );

  const loaded = await new RecentMediaStore(storage).loadRecentMedia();
  assert.equal(loaded.length, MAX_RECENT_MEDIA);
  assert.equal(loaded[0].id, "media_5");
  assert.equal(loaded[1].id, "media_12");
  assert.equal(loaded[9].id, "media_3");

  await store.clearRecentMedia();
  assert.deepEqual(await store.loadRecentMedia(), []);
});
