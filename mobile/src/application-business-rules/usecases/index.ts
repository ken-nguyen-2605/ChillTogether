import type {
  ChatMessage,
  ChatMessageType,
  MediaItem,
  QueueItem,
  RoomMode,
  RoomSession,
  YoutubeLandscapeChatOption,
} from '@enterprise/entities';
import { INVITE_CODE_PATTERN } from '@enterprise/entities';
import type {
  AuthSessionResult,
  IAuthRepository,
  IChatRepository,
  IMediaRepository,
  IRoomSyncRepository,
  ISongQueueRepository,
  MediaDiscoveryResult,
  PlaybackControlInput,
} from '../repositories/interfaces';

/** UC-01: Sign up with 6-digit email OTP verification. */
export class SignUpWithOtpUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  async requestOtp(email: string, username: string, password: string): Promise<void> {
    if (!email.includes('@') || password.length < 6) {
      throw new Error('Valid email and password (>= 6 characters) are required.');
    }
    await this.authRepo.requestEmailOtp(email.trim().toLowerCase(), username.trim(), password);
  }

  async verifyOtp(email: string, otpCode: string): Promise<AuthSessionResult> {
    if (!/^\d{6}$/.test(otpCode.trim())) {
      throw new Error('OTP code must be exactly 6 digits.');
    }
    return this.authRepo.verifyEmailOtp(email.trim().toLowerCase(), otpCode.trim());
  }
}

/** UC-02: Log in via Email/Password or Google OAuth 2.0. */
export class LoginUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  loginWithPassword(email: string, password: string): Promise<AuthSessionResult> {
    if (!email.includes('@') || !password) {
      throw new Error('Email and password are required.');
    }
    return this.authRepo.loginWithPassword(email.trim().toLowerCase(), password);
  }

  loginWithGoogle(idToken: string): Promise<AuthSessionResult> {
    if (!idToken.trim()) {
      throw new Error('Google OAuth token is required.');
    }
    return this.authRepo.loginWithGoogleOAuth(idToken.trim());
  }
}

/** UC-03/UC-04: Automatically provision a room when a host starts playing media. */
export class AutoCreateRoomInteractor {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  execute(groupId: string, selectedMedia: MediaItem): Promise<RoomSession> {
    return this.roomRepo.createRoomWithMedia(groupId, selectedMedia);
  }
}

/** UC-03: Search unified catalog (Top Result + Songs/YouTube carousels) and play to start a room. */
export class SearchAndPlayMediaInteractor {
  constructor(
    private readonly mediaRepo: IMediaRepository,
    private readonly autoCreateRoom: AutoCreateRoomInteractor,
  ) {}

  search(query: string): Promise<MediaDiscoveryResult> {
    return this.mediaRepo.searchUnifiedCatalog(query);
  }

  playAndInitiateRoom(groupId: string, media: MediaItem): Promise<RoomSession> {
    return this.autoCreateRoom.execute(groupId, media);
  }
}

/** UC-04: Share/copy the room's 6-character invite code. */
export class ShareInviteCodeUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(inviteCode: string): Promise<string> {
    const normalized = inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      throw new Error('Invite code must be 6 alphanumeric characters.');
    }
    await this.roomRepo.copyInviteCodeToClipboard(normalized);
    return normalized;
  }
}

/** UC-05: Join an active room via invite code and trigger initial playback sync (includes UC-06). */
export class JoinRoomByCodeInteractor {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  execute(inviteCode: string): Promise<RoomSession> {
    const normalized = inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalized)) {
      throw new Error('Invite code must be 6 alphanumeric characters.');
    }
    return this.roomRepo.joinRoomByInviteCode(normalized);
  }
}

/** UC-06: Synchronize play, pause, and seek actions across room participants. */
export class SyncPlayStateInteractor {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  execute(input: PlaybackControlInput): Promise<void> {
    if (input.targetPositionMs < 0) {
      throw new Error('Target playback position must be non-negative.');
    }
    return this.roomRepo.emitPlaybackControl(input);
  }
}

/** UC-07: Append a song to the collaborative Music queue (Music mode only). */
export class AddSongToQueueInteractor {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  execute(session: RoomSession, media: MediaItem): Promise<QueueItem[]> {
    if (session.mode !== 'MUSIC' || !media.supportsQueue()) {
      throw new Error('Only songs in a Music room can be added to the shared queue.');
    }
    return this.queueRepo.addSongToQueue(session.groupId, media.id);
  }
}

/** UC-08: Reorder songs in the collaborative Music queue. */
export class ReorderSongQueueInteractor {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  execute(session: RoomSession, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    if (session.mode !== 'MUSIC') {
      throw new Error('Queue reordering is only supported in Music mode.');
    }
    if (fromIndex < 0 || toIndex < 0) {
      throw new Error('Queue indices must be non-negative.');
    }
    return this.queueRepo.reorderQueue(session.groupId, fromIndex, toIndex);
  }
}

/** UC-09: Send real-time chat messages and retrieve cached history while media plays. */
export class ChatWhilePlayingInteractor {
  constructor(private readonly chatRepo: IChatRepository) {}

  send(groupId: string, content: string, msgType: ChatMessageType = 'TEXT'): Promise<ChatMessage> {
    if (!content.trim()) {
      throw new Error('Message content cannot be empty.');
    }
    return this.chatRepo.sendMessage(groupId, content.trim(), msgType);
  }

  loadRecentHistory(groupId: string, limit = 100): Promise<ChatMessage[]> {
    return this.chatRepo.loadCachedMessages(groupId, limit);
  }
}

/** UC-10: Switch active room mode between MUSIC and YOUTUBE, clearing previous queue/media. */
export class ChangeRoomTypeInteractor {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  execute(groupId: string, targetMode: RoomMode): Promise<void> {
    return this.roomRepo.switchRoomMode(groupId, targetMode);
  }
}

/** UC-11: Configure and resolve landscape YouTube chat layout behavior. */
export class ConfigureYoutubeChatOptionUseCase {
  constructor(private readonly authRepo: IAuthRepository) {}

  getOption(): Promise<YoutubeLandscapeChatOption> {
    return this.authRepo.getYoutubeChatPreference();
  }

  setOption(option: YoutubeLandscapeChatOption): Promise<void> {
    return this.authRepo.saveYoutubeChatPreference(option);
  }
}
