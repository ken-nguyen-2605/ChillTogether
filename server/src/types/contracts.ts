/**
 * Shared REST and Socket.IO contract definitions aligned with Chapter 5
 * of the ChillTogether Assignment 01 specification.
 */

export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'INVALID_MEDIA_ID'
  | 'TOKEN_EXPIRED'
  | 'AUTH_ERROR'
  | 'FORBIDDEN'
  | 'NOT_GROUP_MEMBER'
  | 'ROOM_NOT_FOUND'
  | 'SESSION_ALREADY_ACTIVE'
  | 'INVALID_ACTION'
  | 'INVALID_OTP'
  | 'EMAIL_ALREADY_EXISTS'
  | 'ACCOUNT_UNVERIFIED'
  | 'OTP_RATE_LIMITED'
  | 'EMAIL_DELIVERY_FAILED';

export interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message: string;
    request_id: string;
  };
}

export type SessionType = 'MUSIC' | 'YOUTUBE' | 'WATCH_PARTY';
export type PermissionMode = 'HOST_ONLY' | 'ALL_MEMBERS';
export type PlaybackAction = 'PLAY' | 'PAUSE' | 'SEEK';
export type MessageType = 'TEXT' | 'SYSTEM' | 'REACTION';
export type MediaItemType = 'AUDIO' | 'VIDEO' | 'SONG' | 'YOUTUBE';

export interface UserSummary {
  id: string;
  username: string;
  email: string;
  avatar_url?: string | null;
}

export interface MediaItemDto {
  id: string;
  title: string;
  type: MediaItemType;
  stream_url: string;
  hls_url?: string;
  duration_ms: number;
  thumbnail_url: string | null;
}

export interface SyncStateDto {
  is_playing: boolean;
  playback_position_ms: number;
  server_timestamp_ms: number;
}

export interface QueueItemDto {
  id: string;
  media_id: string;
  title: string;
  requester_id: string;
  position: number;
}

export interface AuthTokenRequest {
  grant_type: 'password' | 'refresh_token' | 'google_oauth';
  email?: string;
  password?: string;
  refresh_token?: string;
  id_token?: string;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: UserSummary;
}

export interface MediaSearchResponse {
  top_result: MediaItemDto | null;
  songs: MediaItemDto[];
  youtube: MediaItemDto[];
  items: MediaItemDto[];
  next_page: number | null;
}

export interface MediaSuggestionsResponse {
  query: string;
  suggestions: string[];
}

export interface StartSessionRequest {
  media_id: string;
  session_type: SessionType;
  initial_position_ms: number;
  permission_mode: PermissionMode;
}

export interface StartSessionResponse {
  session_id: string;
  group_id: string;
  invite_code: string;
  host_user_id?: string;
  session_type: SessionType;
  current_media: MediaItemDto | null;
  sync_state: SyncStateDto;
  active_participant_count?: number;
  queue: QueueItemDto[];
}

export interface PostMessageRequest {
  client_message_id: string;
  content: string;
  msg_type: MessageType;
  sender_name?: string;
}

export interface ChatMessageDto {
  id: string;
  client_message_id: string;
  group_id: string;
  sender_id: string;
  sender_name?: string;
  content: string;
  msg_type: MessageType;
  created_at: string;
}

export interface RoomJoinPayload {
  group_id: string;
  invite_code?: string;
}

export interface ControlActionPayload {
  group_id: string;
  action: PlaybackAction;
  target_position_ms: number;
  client_sent_at_ms: number;
}

export interface StateUpdatedPayload {
  group_id: string;
  triggered_by: string;
  action: PlaybackAction;
  is_playing: boolean;
  playback_position_ms: number;
  server_timestamp_ms: number;
  active_participant_count?: number;
  session_type: SessionType;
  current_media: MediaItemDto | null;
}

export interface SyncPingPayload {
  client_sent_at_ms: number;
}

export interface SyncPongResponse {
  client_sent_at_ms: number;
  server_received_at_ms: number;
  server_sent_at_ms: number;
}

export interface RoomParticipantsPayload {
  group_id: string;
  active_participant_count: number;
}

export interface QueueAddPayload {
  group_id: string;
  media_id: string;
  requester_id: string;
}

export interface QueueUpdatedPayload {
  group_id: string;
  queue: QueueItemDto[];
  added_item?: QueueItemDto;
  server_timestamp_ms: number;
}

export interface QueueReorderPayload {
  group_id: string;
  from_index: number;
  to_index: number;
}

export interface ChatSendPayload {
  group_id: string;
  sender_id: string;
  sender_name?: string;
  client_message_id: string;
  content: string;
  msg_type: MessageType;
}

export interface RoomModeSwitchPayload {
  group_id: string;
  target_mode: 'MUSIC' | 'YOUTUBE';
  triggered_by: string;
}
