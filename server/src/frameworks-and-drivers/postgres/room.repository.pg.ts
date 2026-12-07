import type { Pool, PoolClient } from "pg";
import type {
  MediaItemDto,
  MessageType,
  QueueItemDto,
  SessionType,
} from "../../types/contracts.js";
import {
  DomainError,
  reorderQueueItems,
  type ChatMessageEntity,
  type RoomRuntimeState,
} from "../../enterprise-business-rules/entities/index.js";
import type {
  IRoomRepository,
  RoomMutation,
} from "../../application-business-rules/repositories/index.js";
import { MemoryRoomRepository } from "../memory/room.repository.memory.js";

interface ActiveRoomRow {
  group_id: string;
  session_id: string;
  invite_code: string;
  host_user_id: string;
  current_media_id: string | null;
  current_media: MediaItemDto | string | null;
  session_type: SessionType;
  is_playing: boolean;
  playback_pos_ms: string | number;
  active_participant_count: string | number;
  queue: QueueItemDto[] | string | null;
  updated_at: Date | string;
}

interface QueueItemRow {
  id: string;
  media_id: string;
  title: string;
  requester_id: string;
  position: number | string;
  thumbnail_url?: string | null;
  duration_ms?: number | string | null;
}

interface RoomMessageRow {
  id: string;
  client_message_id: string;
  group_id: string;
  sender_id: string;
  sender_name?: string | null;
  content: string;
  msg_type: MessageType;
  created_at: Date | string;
}

function parseJsonValue<T>(value: T | string | null, fallback: T): T {
  if (value === null || value === undefined) {
    return fallback;
  }
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value;
}

function mapQueueItemRowToDto(row: QueueItemRow): QueueItemDto {
  return {
    id: row.id,
    media_id: row.media_id,
    title: row.title,
    requester_id: row.requester_id,
    position: Number(row.position) || 0,
    thumbnail_url: row.thumbnail_url ?? null,
    duration_ms: Number(row.duration_ms) || 0,
  };
}

function mapRowToRoomRuntimeState(
  row: ActiveRoomRow,
  queueRows?: QueueItemDto[],
): RoomRuntimeState {
  return {
    sessionId: row.session_id,
    groupId: row.group_id,
    inviteCode: row.invite_code,
    hostUserId: row.host_user_id,
    sessionType: row.session_type,
    currentMedia: parseJsonValue<MediaItemDto | null>(row.current_media, null),
    isPlaying: Boolean(row.is_playing),
    playbackPositionMs: Number(row.playback_pos_ms) || 0,
    updatedAtMs: new Date(row.updated_at).getTime(),
    activeParticipantCount: Math.max(
      1,
      Number(row.active_participant_count) || 1,
    ),
    queue:
      queueRows && queueRows.length > 0
        ? queueRows
        : parseJsonValue<QueueItemDto[]>(row.queue, []),
  };
}

function mapRowToMessageEntity(row: RoomMessageRow): ChatMessageEntity {
  return {
    id: row.id,
    client_message_id: row.client_message_id,
    group_id: row.group_id,
    sender_id: row.sender_id,
    ...(row.sender_name ? { sender_name: row.sender_name } : {}),
    content: row.content,
    msg_type: row.msg_type,
    created_at: new Date(row.created_at).toISOString(),
  };
}

export class PostgresRoomRepository implements IRoomRepository {
  private readonly fallback = new MemoryRoomRepository();
  private pgAvailable: boolean | null = null;
  private schemaInitPromise: Promise<boolean> | null = null;

  constructor(private readonly pool: Pool) {}

  private async ensureSchema(): Promise<boolean> {
    if (this.pgAvailable === true) {
      return true;
    }
    if (this.pgAvailable === false) {
      return false;
    }
    if (!this.schemaInitPromise) {
      this.schemaInitPromise = (async () => {
        try {
          await this.pool.query(`
            CREATE TABLE IF NOT EXISTS active_rooms (
              group_id VARCHAR(128) PRIMARY KEY,
              session_id VARCHAR(128) NOT NULL,
              invite_code VARCHAR(6) NOT NULL UNIQUE,
              host_user_id VARCHAR(128) NOT NULL,
              current_media_id VARCHAR(128),
              current_media JSONB,
              session_type VARCHAR(16) NOT NULL CHECK (session_type IN ('MUSIC', 'YOUTUBE', 'WATCH_PARTY')),
              is_playing BOOLEAN NOT NULL DEFAULT FALSE,
              playback_pos_ms BIGINT NOT NULL DEFAULT 0,
              active_participant_count INT NOT NULL DEFAULT 1 CHECK (active_participant_count >= 1),
              queue JSONB NOT NULL DEFAULT '[]'::jsonb,
              updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            CREATE INDEX IF NOT EXISTS idx_active_rooms_invite_code
              ON active_rooms (invite_code);

            CREATE TABLE IF NOT EXISTS queue_items (
              id VARCHAR(128) PRIMARY KEY,
              group_id VARCHAR(128) NOT NULL REFERENCES active_rooms(group_id) ON DELETE CASCADE,
              media_id VARCHAR(128) NOT NULL,
              title VARCHAR(255) NOT NULL,
              requester_id VARCHAR(128) NOT NULL,
              position INT NOT NULL CHECK (position >= 0),
              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            ALTER TABLE queue_items
              ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
              ADD COLUMN IF NOT EXISTS duration_ms BIGINT NOT NULL DEFAULT 0;

            CREATE INDEX IF NOT EXISTS idx_queue_items_group_pos
              ON queue_items (group_id, position);

            CREATE TABLE IF NOT EXISTS room_messages (
              id VARCHAR(128) PRIMARY KEY,
              client_message_id VARCHAR(128) NOT NULL UNIQUE,
              group_id VARCHAR(128) NOT NULL,
              sender_id VARCHAR(128) NOT NULL,
              sender_name VARCHAR(64),
              content TEXT NOT NULL,
              msg_type VARCHAR(16) NOT NULL CHECK (msg_type IN ('TEXT', 'SYSTEM', 'REACTION')),
              created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );

            ALTER TABLE room_messages
              ADD COLUMN IF NOT EXISTS sender_name VARCHAR(64);

            CREATE INDEX IF NOT EXISTS idx_room_messages_group_created
              ON room_messages (group_id, created_at DESC);
          `);
          this.pgAvailable = true;
          return true;
        } catch (err) {
          this.pgAvailable = false;
          console.warn(
            `[PostgresRoomRepository] PostgreSQL unavailable (${err instanceof Error ? err.message : "unknown error"}); falling back to in-memory room repository.`,
          );
          return false;
        }
      })();
    }
    return this.schemaInitPromise;
  }

  private async insertQueueItems(
    client: PoolClient,
    groupId: string,
    queue: readonly QueueItemDto[],
  ): Promise<void> {
    for (let i = 0; i < queue.length; i += 1) {
      const item = queue[i];
      await client.query(
        `INSERT INTO queue_items
           (id, group_id, media_id, title, requester_id, position, thumbnail_url, duration_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          item.id,
          groupId,
          item.media_id,
          item.title,
          item.requester_id,
          i,
          item.thumbnail_url ?? null,
          item.duration_ms ?? 0,
        ],
      );
    }
  }

  async findByGroupId(groupId: string): Promise<RoomRuntimeState | null> {
    if (!(await this.ensureSchema())) {
      return this.fallback.findByGroupId(groupId);
    }
    const res = await this.pool.query<ActiveRoomRow>(
      `SELECT group_id, session_id, invite_code, host_user_id, current_media_id, current_media,
              session_type, is_playing, playback_pos_ms, active_participant_count, queue, updated_at
       FROM active_rooms
       WHERE group_id = $1 AND active_participant_count >= 1`,
      [groupId],
    );
    if (!res.rows[0]) {
      return null;
    }
    const queueRes = await this.pool.query<QueueItemRow>(
      `SELECT id, media_id, title, requester_id, position, thumbnail_url, duration_ms
       FROM queue_items
       WHERE group_id = $1
       ORDER BY position ASC`,
      [groupId],
    );
    return mapRowToRoomRuntimeState(
      res.rows[0],
      queueRes.rows.map(mapQueueItemRowToDto),
    );
  }

  async findByInviteCode(inviteCode: string): Promise<RoomRuntimeState | null> {
    if (!(await this.ensureSchema())) {
      return this.fallback.findByInviteCode(inviteCode);
    }
    const res = await this.pool.query<ActiveRoomRow>(
      `SELECT group_id, session_id, invite_code, host_user_id, current_media_id, current_media,
              session_type, is_playing, playback_pos_ms, active_participant_count, queue, updated_at
       FROM active_rooms
       WHERE invite_code = $1 AND active_participant_count >= 1`,
      [inviteCode.trim().toUpperCase()],
    );
    if (!res.rows[0]) {
      return null;
    }
    const queueRes = await this.pool.query<QueueItemRow>(
      `SELECT id, media_id, title, requester_id, position, thumbnail_url, duration_ms
       FROM queue_items
       WHERE group_id = $1
       ORDER BY position ASC`,
      [res.rows[0].group_id],
    );
    return mapRowToRoomRuntimeState(
      res.rows[0],
      queueRes.rows.map(mapQueueItemRowToDto),
    );
  }

  async saveRoom(room: RoomRuntimeState): Promise<void> {
    if (!(await this.ensureSchema())) {
      return this.fallback.saveRoom(room);
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await this.writeRoom(client, room);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * One transaction per update: an advisory lock on the group ID serializes updates of the same
   * room (also while the room does not exist yet), and `FOR UPDATE` orders them with
   * `reorderQueue` and the participant-count update.
   */
  async updateRoom<T>(groupId: string, mutate: RoomMutation<T>): Promise<T> {
    if (!(await this.ensureSchema())) {
      return this.fallback.updateRoom(groupId, mutate);
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `room:${groupId}`,
      ]);
      const roomRes = await client.query<ActiveRoomRow>(
        `SELECT group_id, session_id, invite_code, host_user_id, current_media_id, current_media,
                session_type, is_playing, playback_pos_ms, active_participant_count, queue, updated_at
         FROM active_rooms
         WHERE group_id = $1 AND active_participant_count >= 1
         FOR UPDATE`,
        [groupId],
      );
      let current: RoomRuntimeState | null = null;
      if (roomRes.rows[0]) {
        const queueRes = await client.query<QueueItemRow>(
          `SELECT id, media_id, title, requester_id, position, thumbnail_url, duration_ms
           FROM queue_items
           WHERE group_id = $1
           ORDER BY position ASC`,
          [groupId],
        );
        current = mapRowToRoomRuntimeState(
          roomRes.rows[0],
          queueRes.rows.map(mapQueueItemRowToDto),
        );
      }
      const { room, result } = await mutate(current);
      if (room) {
        if (room.groupId !== groupId) {
          throw new Error(`updateRoom(${groupId}) cannot write room ${room.groupId}.`);
        }
        await this.writeRoom(client, room);
      }
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  /** Upserts the room row and replaces its queue rows; the caller owns the transaction. */
  private async writeRoom(client: PoolClient, room: RoomRuntimeState): Promise<void> {
    const participantCount = Math.max(1, room.activeParticipantCount);
    await client.query(
      `INSERT INTO active_rooms (
         group_id, session_id, invite_code, host_user_id, current_media_id, current_media,
         session_type, is_playing, playback_pos_ms, active_participant_count, queue, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10, $11::jsonb, $12)
       ON CONFLICT (group_id) DO UPDATE SET
         session_id = EXCLUDED.session_id,
         invite_code = EXCLUDED.invite_code,
         host_user_id = EXCLUDED.host_user_id,
         current_media_id = EXCLUDED.current_media_id,
         current_media = EXCLUDED.current_media,
         session_type = EXCLUDED.session_type,
         is_playing = EXCLUDED.is_playing,
         playback_pos_ms = EXCLUDED.playback_pos_ms,
         active_participant_count = EXCLUDED.active_participant_count,
         queue = EXCLUDED.queue,
         updated_at = EXCLUDED.updated_at`,
      [
        room.groupId,
        room.sessionId,
        room.inviteCode.trim().toUpperCase(),
        room.hostUserId,
        room.currentMedia?.id ?? null,
        room.currentMedia ? JSON.stringify(room.currentMedia) : null,
        room.sessionType,
        room.isPlaying,
        Math.max(0, Math.round(room.playbackPositionMs)),
        participantCount,
        JSON.stringify(room.queue),
        new Date(room.updatedAtMs),
      ],
    );
    await client.query("DELETE FROM queue_items WHERE group_id = $1", [
      room.groupId,
    ]);
    if (room.queue.length > 0) {
      await this.insertQueueItems(client, room.groupId, room.queue);
    }
  }

  async reorderQueue(
    groupId: string,
    fromIndex: number,
    toIndex: number,
  ): Promise<QueueItemDto[]> {
    if (!(await this.ensureSchema())) {
      return this.fallback.reorderQueue(groupId, fromIndex, toIndex);
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const roomRes = await client.query<{
        session_type: SessionType;
        queue: QueueItemDto[] | string | null;
      }>(
        `SELECT session_type, queue
         FROM active_rooms
         WHERE group_id = $1 AND active_participant_count >= 1
         FOR UPDATE`,
        [groupId],
      );
      const roomRow = roomRes.rows[0];
      if (!roomRow) {
        throw new DomainError(404, "ROOM_NOT_FOUND", "Active room not found.");
      }

      const queueRes = await client.query<QueueItemRow>(
        `SELECT id, media_id, title, requester_id, position, thumbnail_url, duration_ms
         FROM queue_items
         WHERE group_id = $1
         ORDER BY position ASC
         FOR UPDATE`,
        [groupId],
      );

      let currentQueue = queueRes.rows.map(mapQueueItemRowToDto);
      if (currentQueue.length === 0) {
        const fallbackQueue = parseJsonValue<QueueItemDto[]>(roomRow.queue, []);
        if (fallbackQueue.length > 0) {
          await this.insertQueueItems(client, groupId, fallbackQueue);
          currentQueue = fallbackQueue.map((item, idx) => ({
            ...item,
            position: idx,
          }));
        }
      }

      const reordered = reorderQueueItems(currentQueue, fromIndex, toIndex);

      if (reordered.length > 0) {
        await client.query(
          `UPDATE queue_items AS q
           SET position = v.pos
           FROM unnest($1::varchar[], $2::int[]) AS v(id, pos)
           WHERE q.id = v.id AND q.group_id = $3`,
          [
            reordered.map((item) => item.id),
            reordered.map((item) => item.position),
            groupId,
          ],
        );
      }

      await client.query(
        `UPDATE active_rooms
         SET queue = $2::jsonb
         WHERE group_id = $1`,
        [groupId, JSON.stringify(reordered)],
      );

      await client.query("COMMIT");
      return reordered;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async updateParticipantCount(
    groupId: string,
    activeParticipantCount: number,
  ): Promise<RoomRuntimeState | null> {
    if (!(await this.ensureSchema())) {
      return this.fallback.updateParticipantCount(
        groupId,
        activeParticipantCount,
      );
    }
    if (activeParticipantCount <= 0) {
      await this.deleteRoom(groupId);
      return null;
    }
    const res = await this.pool.query<ActiveRoomRow>(
      `UPDATE active_rooms
       SET active_participant_count = $2
       WHERE group_id = $1
       RETURNING group_id, session_id, invite_code, host_user_id, current_media_id, current_media,
                 session_type, is_playing, playback_pos_ms, active_participant_count, queue, updated_at`,
      [groupId, activeParticipantCount],
    );
    if (!res.rows[0]) {
      return null;
    }
    const queueRes = await this.pool.query<QueueItemRow>(
      `SELECT id, media_id, title, requester_id, position, thumbnail_url, duration_ms
       FROM queue_items
       WHERE group_id = $1
       ORDER BY position ASC`,
      [groupId],
    );
    return mapRowToRoomRuntimeState(
      res.rows[0],
      queueRes.rows.map(mapQueueItemRowToDto),
    );
  }

  async deleteRoom(groupId: string): Promise<void> {
    if (!(await this.ensureSchema())) {
      return this.fallback.deleteRoom(groupId);
    }
    await this.pool.query("DELETE FROM active_rooms WHERE group_id = $1", [
      groupId,
    ]);
  }

  async findMessageByClientId(
    clientMessageId: string,
  ): Promise<ChatMessageEntity | null> {
    if (!(await this.ensureSchema())) {
      return this.fallback.findMessageByClientId(clientMessageId);
    }
    const res = await this.pool.query<RoomMessageRow>(
      `SELECT id, client_message_id, group_id, sender_id, sender_name, content, msg_type, created_at
       FROM room_messages
       WHERE client_message_id = $1`,
      [clientMessageId],
    );
    return res.rows[0] ? mapRowToMessageEntity(res.rows[0]) : null;
  }

  async saveMessage(message: ChatMessageEntity): Promise<void> {
    if (!(await this.ensureSchema())) {
      return this.fallback.saveMessage(message);
    }
    await this.pool.query(
      `INSERT INTO room_messages (
         id, client_message_id, group_id, sender_id, sender_name, content, msg_type, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (client_message_id) DO NOTHING`,
      [
        message.id,
        message.client_message_id,
        message.group_id,
        message.sender_id,
        message.sender_name ?? null,
        message.content,
        message.msg_type,
        new Date(message.created_at),
      ],
    );
  }

  async listMessages(
    groupId: string,
    limit = 100,
  ): Promise<ChatMessageEntity[]> {
    if (!(await this.ensureSchema())) {
      return this.fallback.listMessages(groupId, limit);
    }
    const res = await this.pool.query<RoomMessageRow>(
      `SELECT id, client_message_id, group_id, sender_id, sender_name, content, msg_type, created_at
       FROM room_messages
       WHERE group_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [groupId, limit],
    );
    return res.rows.map(mapRowToMessageEntity).reverse();
  }
}
