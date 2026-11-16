import * as SecureStore from 'expo-secure-store';
import type {
  ChatMessage,
  ChatMessageType,
  MediaItem,
  QueueItem,
  RoomMode,
  RoomSession,
  YoutubeLandscapeChatOption,
} from '@enterprise/entities';
import type {
  AuthSessionResult,
  IAuthRepository,
  IChatRepository,
  IMediaRepository,
  IRoomSyncRepository,
  ISongQueueRepository,
  MediaDiscoveryResult,
  PlaybackControlInput,
} from '@application/repositories/interfaces';
import {
  mapMediaDtoToEntity,
  mapMessageDtoToEntity,
  mapQueueDtoToEntity,
  mapSessionDtoToEntity,
  mapUserDtoToEntity,
  type RawMediaDto,
  type RawMessageDto,
  type RawQueueItemDto,
  type RawSessionDto,
  type RawUserDto,
} from '@interface/mappers/dtoMappers';
import { ApiClient } from '../network/ApiClient';
import { SocketManager } from '../network/SocketManager';

/**
 * Layer 4 (Frameworks & Drivers): Concrete repository implementations bridging
 * Layer 2 contracts to REST, Socket.IO, and hardware-backed SecureStore.
 */

const SECURE_PREF_YT_CHAT_KEY = 'chilltogether_yt_landscape_chat';
const SECURE_ACCESS_TOKEN_KEY = 'chilltogether_access_token';
const SECURE_REFRESH_TOKEN_KEY = 'chilltogether_refresh_token';

interface AuthTokenResponseDto {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: RawUserDto;
}

export class AuthRepositoryImpl implements IAuthRepository {
  private fallbackYtPref: YoutubeLandscapeChatOption = 'OPTION_B_AUTO_ROTATE_PORTRAIT';

  constructor(private readonly api: ApiClient) {}

  async requestEmailOtp(email: string, username: string, password: string): Promise<void> {
    await this.api.request('/api/v1/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, username, password }),
    });
  }

  async verifyEmailOtp(email: string, otpCode: string): Promise<AuthSessionResult> {
    const dto = await this.api.request<AuthTokenResponseDto>('/api/v1/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, otp_code: otpCode }),
    });
    return this.persistTokensAndMap(dto);
  }

  async loginWithPassword(email: string, password: string): Promise<AuthSessionResult> {
    const dto = await this.api.request<AuthTokenResponseDto>('/api/v1/auth/token', {
      method: 'POST',
      body: JSON.stringify({ grant_type: 'password', email, password }),
    });
    return this.persistTokensAndMap(dto);
  }

  async loginWithGoogleOAuth(idToken: string): Promise<AuthSessionResult> {
    const dto = await this.api.request<AuthTokenResponseDto>('/api/v1/auth/token', {
      method: 'POST',
      body: JSON.stringify({ grant_type: 'google_oauth', id_token: idToken }),
    });
    return this.persistTokensAndMap(dto);
  }

  async getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption> {
    try {
      const stored = await SecureStore.getItemAsync(SECURE_PREF_YT_CHAT_KEY);
      if (stored === 'OPTION_A_HIDE_VIDEO' || stored === 'OPTION_B_AUTO_ROTATE_PORTRAIT') {
        return stored;
      }
    } catch {
      // Fallback for non-native web/test runtimes where SecureStore is unavailable.
    }
    return this.fallbackYtPref;
  }

  async saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void> {
    this.fallbackYtPref = option;
    try {
      await SecureStore.setItemAsync(SECURE_PREF_YT_CHAT_KEY, option);
    } catch {
      // No-op when running outside native SecureStore runtime.
    }
  }

  private async persistTokensAndMap(dto: AuthTokenResponseDto): Promise<AuthSessionResult> {
    this.api.setAccessToken(dto.access_token);
    try {
      await SecureStore.setItemAsync(SECURE_ACCESS_TOKEN_KEY, dto.access_token);
      await SecureStore.setItemAsync(SECURE_REFRESH_TOKEN_KEY, dto.refresh_token);
    } catch {
      // Keep in-memory token active if native keychain is unavailable.
    }
    return {
      accessToken: dto.access_token,
      refreshToken: dto.refresh_token,
      expiresIn: dto.expires_in,
      user: mapUserDtoToEntity(dto.user),
    };
  }
}

export class MediaRepositoryImpl implements IMediaRepository {
  constructor(private readonly api: ApiClient) {}

  async searchUnifiedCatalog(query: string): Promise<MediaDiscoveryResult> {
    const encoded = encodeURIComponent(query.trim());
    const dto = await this.api.request<{
      top_result: RawMediaDto | null;
      songs: RawMediaDto[];
      youtube: RawMediaDto[];
    }>(`/api/v1/media?query=${encoded}`);

    return {
      topResult: dto.top_result ? mapMediaDtoToEntity(dto.top_result) : null,
      songs: dto.songs.map(mapMediaDtoToEntity),
      youtube: dto.youtube.map(mapMediaDtoToEntity),
    };
  }
}

export class RoomSyncRepositoryImpl implements IRoomSyncRepository {
  constructor(
    private readonly api: ApiClient,
    private readonly socket: SocketManager,
  ) {}

  async createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession> {
    const dto = await this.api.request<RawSessionDto>(`/api/v1/groups/${groupId}/session/start`, {
      method: 'POST',
      body: JSON.stringify({
        media_id: media.id,
        session_type: media.type === 'YOUTUBE' ? 'YOUTUBE' : 'MUSIC',
        initial_position_ms: 0,
        permission_mode: 'HOST_ONLY',
      }),
    });
    const session = mapSessionDtoToEntity(dto);
    await this.socket.emitWithAck('room:join', { group_id: session.groupId });
    return session;
  }

  async joinRoomByInviteCode(inviteCode: string): Promise<RoomSession> {
    const dto = await this.api.request<RawSessionDto>('/api/v1/rooms/join', {
      method: 'POST',
      body: JSON.stringify({ invite_code: inviteCode }),
    });
    const session = mapSessionDtoToEntity(dto);
    await this.socket.emitWithAck('room:join', {
      group_id: session.groupId,
      invite_code: session.inviteCode,
    });
    return session;
  }

  async emitPlaybackControl(input: PlaybackControlInput): Promise<void> {
    await this.socket.emitWithAck('session:control_action', {
      group_id: input.groupId,
      action: input.action,
      target_position_ms: input.targetPositionMs,
      client_sent_at_ms: Date.now(),
    });
  }

  async switchRoomMode(groupId: string, targetMode: RoomMode): Promise<void> {
    await this.socket.emitWithAck('room:mode_switch', {
      group_id: groupId,
      target_mode: targetMode,
    });
  }

  async copyInviteCodeToClipboard(_inviteCode: string): Promise<void> {
    // Platform clipboard/share sheet hook wired when Expo Clipboard/Share is mounted.
  }
}

export class SongQueueRepositoryImpl implements ISongQueueRepository {
  constructor(private readonly socket: SocketManager) {}

  async addSongToQueue(groupId: string, mediaId: string): Promise<QueueItem[]> {
    const resp = await this.socket.emitWithAck<{ queue: RawQueueItemDto[] }>('queue:add', {
      group_id: groupId,
      media_id: mediaId,
    });
    return resp.queue.map((item) => mapQueueDtoToEntity(groupId, item));
  }

  async reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    const resp = await this.socket.emitWithAck<{ queue: RawQueueItemDto[] }>('queue:reorder', {
      group_id: groupId,
      from_index: fromIndex,
      to_index: toIndex,
    });
    return resp.queue.map((item) => mapQueueDtoToEntity(groupId, item));
  }
}

export class ChatRepositoryImpl implements IChatRepository {
  private readonly inMemoryCache = new Map<string, ChatMessage[]>();

  constructor(
    private readonly api: ApiClient,
    private readonly socket: SocketManager,
  ) {}

  async sendMessage(
    groupId: string,
    content: string,
    msgType: ChatMessageType = 'TEXT',
  ): Promise<ChatMessage> {
    const clientMessageId = `cm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const dto = await this.api.request<RawMessageDto>(`/api/v1/groups/${groupId}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        client_message_id: clientMessageId,
        content,
        msg_type: msgType,
      }),
    });
    const entity = mapMessageDtoToEntity(dto);
    const existing = this.inMemoryCache.get(groupId) ?? [];
    this.inMemoryCache.set(groupId, [...existing, entity].slice(-100));
    this.socket.emitWithAck('chat:send', {
      group_id: groupId,
      sender_id: entity.senderId,
      client_message_id: clientMessageId,
      content,
      msg_type: msgType,
    }).catch(() => undefined);
    return entity;
  }

  async loadCachedMessages(groupId: string, limit = 100): Promise<ChatMessage[]> {
    const cached = this.inMemoryCache.get(groupId) ?? [];
    return cached.slice(-limit);
  }
}
