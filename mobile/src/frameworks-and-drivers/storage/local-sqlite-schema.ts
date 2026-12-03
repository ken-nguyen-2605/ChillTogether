/**
 * Layer 4 (Frameworks & Drivers): On-device SQLite DDL and retention schema
 * matching Chapter 5 Table "Proposed on-device storage schema and policy".
 */

export const LOCAL_SQLITE_DDL: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS cached_groups (
    group_id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    avatar TEXT,
    last_synced_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS messages (
    message_id TEXT PRIMARY KEY NOT NULL,
    client_message_id TEXT NOT NULL UNIQUE,
    group_id TEXT NOT NULL,
    sender TEXT NOT NULL,
    sender_name TEXT,
    content TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('TEXT', 'SYSTEM', 'REACTION')),
    created_at TEXT NOT NULL,
    sync_status TEXT NOT NULL CHECK (sync_status IN ('PENDING', 'SENT', 'FAILED'))
  );`,
  `CREATE INDEX IF NOT EXISTS idx_local_messages_group_created
    ON messages (group_id, created_at DESC);`,
  `CREATE TABLE IF NOT EXISTS playlists (
    playlist_id TEXT PRIMARY KEY NOT NULL,
    user_id TEXT NOT NULL,
    media_ids TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS media_cache_metadata (
    media_id TEXT NOT NULL,
    segment TEXT NOT NULL,
    size INTEGER NOT NULL,
    last_used TEXT NOT NULL,
    license_expiry TEXT,
    PRIMARY KEY (media_id, segment)
  );`,
  `CREATE TABLE IF NOT EXISTS recent_searches (
    query TEXT PRIMARY KEY NOT NULL,
    searched_at INTEGER NOT NULL
  );`,
  `CREATE INDEX IF NOT EXISTS idx_recent_searches_time
    ON recent_searches (searched_at DESC);`,
];

export const MAX_LOCAL_CHAT_HISTORY_PER_GROUP = 100;
export const MAX_MEDIA_CACHE_BYTES = 500 * 1024 * 1024;
export const MAX_RECENT_SEARCHES = 15;
