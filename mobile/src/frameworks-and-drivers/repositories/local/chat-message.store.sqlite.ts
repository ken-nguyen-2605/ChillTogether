import { ChatMessage, type ChatMessageType, type MessageSyncStatus } from "@enterprise/entities";
import {
  LOCAL_SQLITE_DDL,
  MAX_LOCAL_CHAT_HISTORY_PER_GROUP,
} from "../../storage/local-sqlite-schema";

/**
 * Subset of expo-sqlite's SQLiteDatabase async API so the store runs directly
 * on expo-sqlite in React Native and on node:sqlite in unit tests.
 */
export interface SqliteAsyncDriver {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: unknown[]): Promise<unknown>;
  getAllAsync<T>(source: string, ...params: unknown[]): Promise<T[]>;
  getFirstAsync<T>(source: string, ...params: unknown[]): Promise<T | null>;
}

export interface IChatMessageStore {
  upsertMessage(message: ChatMessage): Promise<void>;
  upsertMessages(groupId: string, messages: readonly ChatMessage[]): Promise<void>;
  listMessages(groupId: string, limit?: number): Promise<ChatMessage[]>;
  listPendingMessages(groupId: string): Promise<ChatMessage[]>;
  findByClientMessageId(groupId: string, clientMessageId: string): Promise<ChatMessage | null>;
  updateSyncStatus(
    groupId: string,
    clientMessageId: string,
    syncStatus: MessageSyncStatus,
  ): Promise<ChatMessage | null>;
}

interface SqliteMessageRow {
  message_id: string;
  client_message_id: string | null;
  group_id: string;
  sender: string;
  sender_name: string | null;
  content: string;
  type: string;
  created_at: string;
  sync_status: string;
}

function rowToEntity(row: SqliteMessageRow): ChatMessage {
  const msgType: ChatMessageType =
    row.type === "SYSTEM" || row.type === "REACTION" ? row.type : "TEXT";
  const syncStatus: MessageSyncStatus =
    row.sync_status === "PENDING" || row.sync_status === "FAILED" ? row.sync_status : "SENT";
  return new ChatMessage({
    id: row.message_id,
    clientMessageId: row.client_message_id ?? row.message_id,
    groupId: row.group_id,
    senderId: row.sender,
    senderName: row.sender_name,
    content: row.content,
    msgType,
    createdAt: row.created_at,
    syncStatus,
  });
}

export class MemoryChatMessageStore implements IChatMessageStore {
  private readonly byGroup = new Map<string, ChatMessage[]>();

  async upsertMessage(message: ChatMessage): Promise<void> {
    const existing = this.byGroup.get(message.groupId) ?? [];
    const merged = ChatMessage.merge(existing, [message], MAX_LOCAL_CHAT_HISTORY_PER_GROUP);
    this.byGroup.set(message.groupId, merged);
  }

  async upsertMessages(groupId: string, messages: readonly ChatMessage[]): Promise<void> {
    if (messages.length === 0) {
      return;
    }
    const existing = this.byGroup.get(groupId) ?? [];
    const merged = ChatMessage.merge(existing, messages, MAX_LOCAL_CHAT_HISTORY_PER_GROUP);
    this.byGroup.set(groupId, merged);
  }

  async listMessages(
    groupId: string,
    limit = MAX_LOCAL_CHAT_HISTORY_PER_GROUP,
  ): Promise<ChatMessage[]> {
    const list = this.byGroup.get(groupId) ?? [];
    return ChatMessage.merge([], list, limit);
  }

  async listPendingMessages(groupId: string): Promise<ChatMessage[]> {
    const list = this.byGroup.get(groupId) ?? [];
    return list.filter((msg) => msg.syncStatus === "PENDING");
  }

  async findByClientMessageId(
    groupId: string,
    clientMessageId: string,
  ): Promise<ChatMessage | null> {
    const list = this.byGroup.get(groupId) ?? [];
    return list.find((msg) => msg.clientMessageId === clientMessageId) ?? null;
  }

  async updateSyncStatus(
    groupId: string,
    clientMessageId: string,
    syncStatus: MessageSyncStatus,
  ): Promise<ChatMessage | null> {
    const list = this.byGroup.get(groupId) ?? [];
    let updatedMessage: ChatMessage | null = null;
    const next = list.map((msg) => {
      if (msg.clientMessageId !== clientMessageId) {
        return msg;
      }
      if (msg.syncStatus === "SENT" && syncStatus !== "SENT") {
        updatedMessage = msg;
        return msg;
      }
      updatedMessage = msg.withSyncStatus(syncStatus);
      return updatedMessage;
    });
    this.byGroup.set(groupId, next);
    return updatedMessage;
  }
}

/**
 * Layer 4 (Frameworks & Drivers): Local SQLite chat cache enforcing a 100-SENT-message
 * retention cap per group while keeping unsent PENDING/FAILED messages for idempotent retry.
 * Falls back to in-memory storage if native SQLite cannot be opened.
 */
export class SqliteChatMessageStore implements IChatMessageStore {
  private dbPromise: Promise<SqliteAsyncDriver> | null = null;
  private useMemoryFallback = false;
  private readonly fallback = new MemoryChatMessageStore();

  constructor(private readonly openDatabase: () => Promise<SqliteAsyncDriver>) {}

  private async getDb(): Promise<SqliteAsyncDriver | null> {
    if (this.useMemoryFallback) {
      return null;
    }
    if (!this.dbPromise) {
      this.dbPromise = (async () => {
        const db = await this.openDatabase();
        await db.execAsync(LOCAL_SQLITE_DDL.join("\n"));
        await this.ensureMigrations(db);
        return db;
      })();
    }
    try {
      return await this.dbPromise;
    } catch {
      this.useMemoryFallback = true;
      return null;
    }
  }

  private async ensureMigrations(db: SqliteAsyncDriver): Promise<void> {
    const columns = await db.getAllAsync<{ name: string }>("PRAGMA table_info(messages);");
    const names = new Set(columns.map((col) => col.name));

    if (!names.has("client_message_id")) {
      await db.execAsync("ALTER TABLE messages ADD COLUMN client_message_id TEXT;");
      await db.execAsync(
        "UPDATE messages SET client_message_id = message_id WHERE client_message_id IS NULL;",
      );
    }
    if (!names.has("sender_name")) {
      await db.execAsync("ALTER TABLE messages ADD COLUMN sender_name TEXT;");
    }
    await db.execAsync(
      "CREATE UNIQUE INDEX IF NOT EXISTS idx_local_messages_client_id ON messages (client_message_id);",
    );
  }

  private async writeSingleRow(db: SqliteAsyncDriver, message: ChatMessage): Promise<void> {
    const existing = await db.getFirstAsync<{ message_id: string; sync_status: string }>(
      "SELECT message_id, sync_status FROM messages WHERE client_message_id = ?;",
      message.clientMessageId,
    );

    if (existing) {
      if (existing.sync_status === "SENT" && message.syncStatus !== "SENT") {
        return;
      }
      await db.runAsync(
        `UPDATE messages
         SET message_id = ?, sender = ?, sender_name = ?, content = ?, type = ?, created_at = ?, sync_status = ?
         WHERE client_message_id = ?;`,
        message.id,
        message.senderId,
        message.senderName,
        message.content,
        message.msgType,
        message.createdAt,
        message.syncStatus,
        message.clientMessageId,
      );
      return;
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO messages (
         message_id, client_message_id, group_id, sender, sender_name, content, type, created_at, sync_status
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      message.id,
      message.clientMessageId,
      message.groupId,
      message.senderId,
      message.senderName,
      message.content,
      message.msgType,
      message.createdAt,
      message.syncStatus,
    );
  }

  private async pruneSentMessages(db: SqliteAsyncDriver, groupId: string): Promise<void> {
    await db.runAsync(
      `DELETE FROM messages
       WHERE group_id = ?
         AND sync_status = 'SENT'
         AND client_message_id NOT IN (
           SELECT client_message_id
           FROM messages
           WHERE group_id = ? AND sync_status = 'SENT'
           ORDER BY created_at DESC, client_message_id DESC
           LIMIT ?
         );`,
      groupId,
      groupId,
      MAX_LOCAL_CHAT_HISTORY_PER_GROUP,
    );
  }

  async upsertMessage(message: ChatMessage): Promise<void> {
    const db = await this.getDb();
    if (!db) {
      return this.fallback.upsertMessage(message);
    }
    await this.writeSingleRow(db, message);
    if (message.syncStatus === "SENT") {
      await this.pruneSentMessages(db, message.groupId);
    }
  }

  async upsertMessages(groupId: string, messages: readonly ChatMessage[]): Promise<void> {
    if (messages.length === 0) {
      return;
    }
    const db = await this.getDb();
    if (!db) {
      return this.fallback.upsertMessages(groupId, messages);
    }
    for (const msg of messages) {
      await this.writeSingleRow(db, msg);
    }
    await this.pruneSentMessages(db, groupId);
  }

  async listMessages(
    groupId: string,
    limit = MAX_LOCAL_CHAT_HISTORY_PER_GROUP,
  ): Promise<ChatMessage[]> {
    const db = await this.getDb();
    if (!db) {
      return this.fallback.listMessages(groupId, limit);
    }
    const safeLimit = Math.max(1, Math.min(MAX_LOCAL_CHAT_HISTORY_PER_GROUP, Math.floor(limit)));
    const sentRows = await db.getAllAsync<SqliteMessageRow>(
      `SELECT message_id, client_message_id, group_id, sender, sender_name, content, type, created_at, sync_status
       FROM messages
       WHERE group_id = ? AND sync_status = 'SENT'
       ORDER BY created_at DESC, client_message_id DESC
       LIMIT ?;`,
      groupId,
      safeLimit,
    );
    const unsentRows = await db.getAllAsync<SqliteMessageRow>(
      `SELECT message_id, client_message_id, group_id, sender, sender_name, content, type, created_at, sync_status
       FROM messages
       WHERE group_id = ? AND sync_status != 'SENT'
       ORDER BY created_at ASC, client_message_id ASC;`,
      groupId,
    );
    return ChatMessage.merge(
      sentRows.reverse().map(rowToEntity),
      unsentRows.map(rowToEntity),
      safeLimit,
    );
  }

  async listPendingMessages(groupId: string): Promise<ChatMessage[]> {
    const db = await this.getDb();
    if (!db) {
      return this.fallback.listPendingMessages(groupId);
    }
    const rows = await db.getAllAsync<SqliteMessageRow>(
      `SELECT message_id, client_message_id, group_id, sender, sender_name, content, type, created_at, sync_status
       FROM messages
       WHERE group_id = ? AND sync_status = 'PENDING'
       ORDER BY created_at ASC, client_message_id ASC;`,
      groupId,
    );
    return rows.map(rowToEntity);
  }

  async findByClientMessageId(
    groupId: string,
    clientMessageId: string,
  ): Promise<ChatMessage | null> {
    const db = await this.getDb();
    if (!db) {
      return this.fallback.findByClientMessageId(groupId, clientMessageId);
    }
    const row = await db.getFirstAsync<SqliteMessageRow>(
      `SELECT message_id, client_message_id, group_id, sender, sender_name, content, type, created_at, sync_status
       FROM messages
       WHERE group_id = ? AND client_message_id = ?;`,
      groupId,
      clientMessageId,
    );
    return row ? rowToEntity(row) : null;
  }

  async updateSyncStatus(
    groupId: string,
    clientMessageId: string,
    syncStatus: MessageSyncStatus,
  ): Promise<ChatMessage | null> {
    const db = await this.getDb();
    if (!db) {
      return this.fallback.updateSyncStatus(groupId, clientMessageId, syncStatus);
    }
    const existing = await this.findByClientMessageId(groupId, clientMessageId);
    if (!existing) {
      return null;
    }
    if (existing.syncStatus === "SENT" && syncStatus !== "SENT") {
      return existing;
    }
    await db.runAsync(
      "UPDATE messages SET sync_status = ? WHERE group_id = ? AND client_message_id = ?;",
      syncStatus,
      groupId,
      clientMessageId,
    );
    return existing.withSyncStatus(syncStatus);
  }
}
