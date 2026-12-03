import {
  ChatMessage,
  MediaItem,
  QueueItem,
  RoomSession,
  User,
  type ChatMessageType,
  type MediaType,
  type RoomMode,
} from "@enterprise/entities";

/**
 * Layer 3 (Interface Adapters): DTO and SQLite persistence mappers converting
 * raw transport/storage shapes into Layer 1 Enterprise Entities.
 */

export interface RawUserDto {
  id: string;
  username: string;
  email: string;
  avatar_url?: string | null;
  is_verified?: boolean;
}

export interface RawMediaDto {
  id: string;
  title: string;
  type: string;
  stream_url: string;
  hls_url?: string;
  duration_ms: number;
  thumbnail_url?: string | null;
}

export interface RawQueueItemDto {
  id: string;
  media_id: string;
  title: string;
  requester_id: string;
  position: number;
}

export interface RawSessionDto {
  session_id: string;
  group_id: string;
  invite_code: string;
  host_user_id?: string;
  session_type: string;
  current_media: RawMediaDto | null;
  sync_state: {
    is_playing: boolean;
    playback_position_ms: number;
    server_timestamp_ms: number;
  };
  active_participant_count?: number;
}

export interface RawMessageDto {
  id: string;
  client_message_id?: string;
  group_id: string;
  sender_id: string;
  sender_name?: string | null;
  content: string;
  msg_type?: string;
  created_at: string;
}

function normalizeMediaType(rawType: string): MediaType {
  return rawType === "YOUTUBE" || rawType === "VIDEO" ? "YOUTUBE" : "SONG";
}

function normalizeRoomMode(rawMode: string): RoomMode {
  return rawMode === "YOUTUBE" || rawMode === "WATCH_PARTY" ? "YOUTUBE" : "MUSIC";
}

export function mapUserDtoToEntity(dto: RawUserDto): User {
  return new User({
    id: dto.id,
    username: dto.username,
    email: dto.email,
    avatarUrl: dto.avatar_url ?? null,
    isVerified: dto.is_verified ?? true,
  });
}

export function mapMediaDtoToEntity(dto: RawMediaDto): MediaItem {
  return new MediaItem({
    id: dto.id,
    title: dto.title,
    type: normalizeMediaType(dto.type),
    streamUrl: dto.hls_url ?? dto.stream_url,
    durationMs: dto.duration_ms,
    thumbnailUrl: dto.thumbnail_url ?? null,
  });
}

export function mapQueueDtoToEntity(groupId: string, dto: RawQueueItemDto): QueueItem {
  return new QueueItem({
    id: dto.id,
    groupId,
    mediaId: dto.media_id,
    title: dto.title,
    requesterId: dto.requester_id,
    position: dto.position,
  });
}

export function mapQueueDtosToEntities(groupId: string, dtos: RawQueueItemDto[]): QueueItem[] {
  return QueueItem.normalizeOrder(dtos.map((dto) => mapQueueDtoToEntity(groupId, dto)));
}

export function mapSessionDtoToEntity(dto: RawSessionDto): RoomSession {
  return new RoomSession({
    sessionId: dto.session_id,
    groupId: dto.group_id,
    inviteCode: dto.invite_code,
    hostUserId: dto.host_user_id ?? "host_unknown",
    mode: normalizeRoomMode(dto.session_type),
    currentMedia: dto.current_media ? mapMediaDtoToEntity(dto.current_media) : null,
    isPlaying: dto.sync_state.is_playing,
    playbackPositionMs: dto.sync_state.playback_position_ms,
    serverTimestampMs: dto.sync_state.server_timestamp_ms,
    activeParticipantCount: dto.active_participant_count ?? 1,
  });
}

export function mapMessageDtoToEntity(dto: RawMessageDto): ChatMessage {
  const msgType: ChatMessageType =
    dto.msg_type === "SYSTEM" || dto.msg_type === "REACTION" ? dto.msg_type : "TEXT";
  return new ChatMessage({
    id: dto.id,
    clientMessageId: dto.client_message_id ?? dto.id,
    groupId: dto.group_id,
    senderId: dto.sender_id,
    senderName: dto.sender_name ?? null,
    content: dto.content,
    msgType,
    createdAt: dto.created_at,
    syncStatus: "SENT",
  });
}
