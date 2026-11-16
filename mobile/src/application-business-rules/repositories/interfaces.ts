import type {
  ChatMessage,
  ChatMessageType,
  MediaItem,
  QueueItem,
  RoomMode,
  RoomSession,
  User,
  YoutubeLandscapeChatOption,
} from '@enterprise/entities';

/**
 * Layer 2 (Application Business Rules): Abstract repository interfaces.
 * Outer layers implement these contracts via Dependency Inversion.
 */

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: User;
}

export interface MediaDiscoveryResult {
  topResult: MediaItem | null;
  songs: MediaItem[];
  youtube: MediaItem[];
}

export interface PlaybackControlInput {
  groupId: string;
  action: 'PLAY' | 'PAUSE' | 'SEEK';
  targetPositionMs: number;
}

export interface IAuthRepository {
  requestEmailOtp(email: string, username: string, password: string): Promise<void>;
  verifyEmailOtp(email: string, otpCode: string): Promise<AuthSessionResult>;
  loginWithPassword(email: string, password: string): Promise<AuthSessionResult>;
  loginWithGoogleOAuth(idToken: string): Promise<AuthSessionResult>;
  getYoutubeChatPreference(): Promise<YoutubeLandscapeChatOption>;
  saveYoutubeChatPreference(option: YoutubeLandscapeChatOption): Promise<void>;
}

export interface IMediaRepository {
  searchUnifiedCatalog(query: string): Promise<MediaDiscoveryResult>;
}

export interface IRoomSyncRepository {
  createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession>;
  joinRoomByInviteCode(inviteCode: string): Promise<RoomSession>;
  emitPlaybackControl(input: PlaybackControlInput): Promise<void>;
  switchRoomMode(groupId: string, targetMode: RoomMode): Promise<void>;
  copyInviteCodeToClipboard(inviteCode: string): Promise<void>;
}

export interface ISongQueueRepository {
  addSongToQueue(groupId: string, mediaId: string): Promise<QueueItem[]>;
  reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]>;
}

export interface IChatRepository {
  sendMessage(groupId: string, content: string, msgType?: ChatMessageType): Promise<ChatMessage>;
  loadCachedMessages(groupId: string, limit?: number): Promise<ChatMessage[]>;
}
