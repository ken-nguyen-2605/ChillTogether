import type {
  ChatMessage,
  MediaItem,
  QueueItem,
  RoomMode,
  RoomSession,
  YoutubeLandscapeChatOption,
} from '@enterprise/entities';
import type { MediaDiscoveryResult } from '@application/repositories/interfaces';
import {
  AddSongToQueueInteractor,
  ChangeRoomTypeInteractor,
  ChatWhilePlayingInteractor,
  ConfigureYoutubeChatOptionUseCase,
  JoinRoomByCodeInteractor,
  ReorderSongQueueInteractor,
  SearchAndPlayMediaInteractor,
  ShareInviteCodeUseCase,
  SyncPlayStateInteractor,
} from '@application/usecases';

/**
 * Layer 3 (Interface Adapters): Dispatches UI events from React Native screens
 * into Layer 2 Application Interactors.
 */

export interface RoomControllerDeps {
  searchAndPlay: SearchAndPlayMediaInteractor;
  shareInviteCode: ShareInviteCodeUseCase;
  joinByCode: JoinRoomByCodeInteractor;
  syncPlayState: SyncPlayStateInteractor;
  addSongToQueue: AddSongToQueueInteractor;
  reorderQueue: ReorderSongQueueInteractor;
  chatInteractor: ChatWhilePlayingInteractor;
  changeRoomType: ChangeRoomTypeInteractor;
  configureYoutubeChat: ConfigureYoutubeChatOptionUseCase;
}

export class RoomController {
  constructor(private readonly deps: RoomControllerDeps) {}

  searchCatalog(query: string): Promise<MediaDiscoveryResult> {
    return this.deps.searchAndPlay.search(query);
  }

  playMediaAndCreateRoom(groupId: string, media: MediaItem): Promise<RoomSession> {
    return this.deps.searchAndPlay.playAndInitiateRoom(groupId, media);
  }

  shareCode(inviteCode: string): Promise<string> {
    return this.deps.shareInviteCode.execute(inviteCode);
  }

  joinRoom(inviteCode: string): Promise<RoomSession> {
    return this.deps.joinByCode.execute(inviteCode);
  }

  togglePlayPause(groupId: string, shouldPlay: boolean, currentPositionMs: number): Promise<void> {
    return this.deps.syncPlayState.execute({
      groupId,
      action: shouldPlay ? 'PLAY' : 'PAUSE',
      targetPositionMs: currentPositionMs,
    });
  }

  seekTo(groupId: string, targetPositionMs: number): Promise<void> {
    return this.deps.syncPlayState.execute({
      groupId,
      action: 'SEEK',
      targetPositionMs,
    });
  }

  addSong(session: RoomSession, media: MediaItem): Promise<QueueItem[]> {
    return this.deps.addSongToQueue.execute(session, media);
  }

  reorderSong(session: RoomSession, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    return this.deps.reorderQueue.execute(session, fromIndex, toIndex);
  }

  sendChatMessage(groupId: string, content: string): Promise<ChatMessage> {
    return this.deps.chatInteractor.send(groupId, content, 'TEXT');
  }

  switchMode(groupId: string, targetMode: RoomMode): Promise<void> {
    return this.deps.changeRoomType.execute(groupId, targetMode);
  }

  getYoutubeChatOption(): Promise<YoutubeLandscapeChatOption> {
    return this.deps.configureYoutubeChat.getOption();
  }

  setYoutubeChatOption(option: YoutubeLandscapeChatOption): Promise<void> {
    return this.deps.configureYoutubeChat.setOption(option);
  }
}
