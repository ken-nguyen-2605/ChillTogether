-- ChillTogether PostgreSQL Relational Schema
-- Guest room persistence (room, queue and chat data).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS media_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(255) NOT NULL,
  type VARCHAR(16) NOT NULL CHECK (type IN ('AUDIO', 'VIDEO', 'SONG', 'YOUTUBE')),
  stream_url TEXT NOT NULL,
  duration_ms BIGINT NOT NULL CHECK (duration_ms >= 0),
  thumbnail_url TEXT
);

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

CREATE INDEX IF NOT EXISTS idx_room_messages_group_created
  ON room_messages (group_id, created_at DESC);

CREATE TABLE IF NOT EXISTS queue_items (
  id VARCHAR(128) PRIMARY KEY,
  group_id VARCHAR(128) NOT NULL REFERENCES active_rooms(group_id) ON DELETE CASCADE,
  media_id VARCHAR(128) NOT NULL,
  title VARCHAR(255) NOT NULL,
  requester_id VARCHAR(128) NOT NULL,
  position INT NOT NULL CHECK (position >= 0),
  thumbnail_url TEXT,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Existing databases created before thumbnails were stored on queue rows.
ALTER TABLE queue_items
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT,
  ADD COLUMN IF NOT EXISTS duration_ms BIGINT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_queue_items_group_pos
  ON queue_items (group_id, position);
