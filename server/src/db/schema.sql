-- ChillTogether PostgreSQL Relational Schema
-- Aligned with Assignment 01 Specification (Chapters 4 & 5)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(64) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT,
  avatar_url TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS email_otps (
  email VARCHAR(255) PRIMARY KEY,
  otp_code CHAR(6) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_code VARCHAR(6) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id UUID NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(16) NOT NULL CHECK (role IN ('ADMIN', 'MEMBER')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (group_id, user_id)
);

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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_queue_items_group_pos
  ON queue_items (group_id, position);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_message_id VARCHAR(64) NOT NULL UNIQUE,
  group_id UUID NOT NULL REFERENCES chat_groups(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  msg_type VARCHAR(16) NOT NULL CHECK (msg_type IN ('TEXT', 'SYSTEM', 'REACTION')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_group_created
  ON messages (group_id, created_at DESC);
