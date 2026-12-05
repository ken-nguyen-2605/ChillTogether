import type {
  ChatMessage,
  ChatMessageType,
  MediaItem,
  QueueItem,
  RoomMode,
  RoomSession,
  YoutubeLandscapeChatOption,
} from "@enterprise/entities";
import type { MediaDiscoveryResult, TrackChangeDirection } from "@application/repositories";
import type {
  AddSongToQueueUseCase,
  AutoCreateRoomUseCase,
  ChangeRoomTypeUseCase,
  ChangeTrackUseCase,
  ChatWhilePlayingSubscription,
  ChatWhilePlayingUseCase,
  GetRecentSearchesUseCase,
  GetSearchSuggestionsUseCase,
  GetYoutubeChatOptionUseCase,
  JoinRoomByCodeOutput,
  JoinRoomByCodeUseCase,
  LoadCachedChatHistoryUseCase,
  ObserveRoomSyncInput,
  ObserveRoomSyncUseCase,
  ObserveSongQueueInput,
  ObserveSongQueueUseCase,
  RemoveRecentSearchUseCase,
  ReorderSongQueueUseCase,
  ResyncRoomOutput,
  ResyncRoomUseCase,
  RoomSyncSubscription,
  SearchMediaUseCase,
  SendChatMessageUseCase,
  SendLiveChatMessageInput,
  SetYoutubeChatOptionUseCase,
  ShareInviteCodeOutput,
  ShareInviteCodeUseCase,
  SongQueueSubscription,
  SyncPlayStateUseCase,
} from "@application/usecases";

export interface RoomControllerDeps {
  searchMedia: SearchMediaUseCase;
  getSearchSuggestions: GetSearchSuggestionsUseCase;
  getRecentSearches: GetRecentSearchesUseCase;
  removeRecentSearch: RemoveRecentSearchUseCase;
  autoCreateRoom: AutoCreateRoomUseCase;
  shareInviteCode: ShareInviteCodeUseCase;
  joinByCode: JoinRoomByCodeUseCase;
  syncPlayState: SyncPlayStateUseCase;
  changeTrack?: ChangeTrackUseCase;
  resyncRoom: ResyncRoomUseCase;
  observeRoomSync: ObserveRoomSyncUseCase;
  addSongToQueue: AddSongToQueueUseCase;
  observeSongQueue: ObserveSongQueueUseCase;
  reorderQueue: ReorderSongQueueUseCase;
  sendChatMessage: SendChatMessageUseCase;
  loadChatHistory: LoadCachedChatHistoryUseCase;
  chatWhilePlaying?: ChatWhilePlayingUseCase;
  changeRoomType: ChangeRoomTypeUseCase;
  getYoutubeChatOption: GetYoutubeChatOptionUseCase;
  setYoutubeChatOption: SetYoutubeChatOptionUseCase;
}

export class RoomController {
  constructor(private readonly deps: RoomControllerDeps) {}

  searchCatalog(query: string): Promise<MediaDiscoveryResult> {
    return this.deps.searchMedia.execute({ query });
  }

  getSearchSuggestions(query: string): Promise<string[]> {
    return this.deps.getSearchSuggestions.execute({ query });
  }

  getRecentSearches(limit?: number): Promise<string[]> {
    return this.deps.getRecentSearches.execute(limit ? { limit } : undefined);
  }

  removeRecentSearch(query: string): Promise<void> {
    return this.deps.removeRecentSearch.execute({ query });
  }

  playMediaAndCreateRoom(groupId: string, selectedMedia: MediaItem): Promise<RoomSession> {
    return this.deps.autoCreateRoom.execute({ groupId, selectedMedia });
  }

  /** Copy the invite code to the clipboard only (no share sheet). */
  copyCode(inviteCode: string): Promise<ShareInviteCodeOutput> {
    return this.deps.shareInviteCode.execute({ inviteCode, action: "COPY" });
  }

  /** Open the native share sheet only (does not touch the clipboard). */
  shareCode(inviteCode: string, roomTitle?: string): Promise<ShareInviteCodeOutput> {
    return this.deps.shareInviteCode.execute({ inviteCode, roomTitle, action: "SHARE" });
  }

  joinRoom(inviteCode: string): Promise<JoinRoomByCodeOutput> {
    return this.deps.joinByCode.execute({ inviteCode });
  }

  togglePlayPause(groupId: string, shouldPlay: boolean, currentPositionMs: number): Promise<void> {
    return this.deps.syncPlayState.execute({
      groupId,
      action: shouldPlay ? "PLAY" : "PAUSE",
      targetPositionMs: currentPositionMs,
    });
  }

  seekTo(groupId: string, targetPositionMs: number): Promise<void> {
    return this.deps.syncPlayState.execute({
      groupId,
      action: "SEEK",
      targetPositionMs,
    });
  }

  changeTrack(
    groupId: string,
    direction: TrackChangeDirection,
    expectedMediaId?: string,
  ): Promise<void> {
    if (!this.deps.changeTrack) {
      return Promise.resolve();
    }
    return this.deps.changeTrack.execute({ groupId, direction, expectedMediaId });
  }

  resyncRoom(groupId: string, inviteCode?: string): Promise<ResyncRoomOutput> {
    return this.deps.resyncRoom.execute({ groupId, inviteCode });
  }

  observeRoomSync(input: ObserveRoomSyncInput): Promise<RoomSyncSubscription> {
    return this.deps.observeRoomSync.execute(input);
  }

  addSong(session: RoomSession, media: MediaItem, requesterId?: string): Promise<QueueItem[]> {
    return this.deps.addSongToQueue.execute({ session, media, requesterId });
  }

  observeSongQueue(input: ObserveSongQueueInput): Promise<SongQueueSubscription> {
    return this.deps.observeSongQueue.execute(input);
  }

  reorderSong(
    session: RoomSession,
    fromIndex: number,
    toIndex: number,
    options?: {
      currentQueue?: QueueItem[];
      onOptimisticUpdate?: (queue: QueueItem[]) => void;
      onRollback?: (queue: QueueItem[]) => void;
    },
  ): Promise<QueueItem[]> {
    return this.deps.reorderQueue.execute({
      session,
      fromIndex,
      toIndex,
      ...options,
    });
  }

  sendChatMessage(
    groupId: string,
    content: string,
    msgType: ChatMessageType = "TEXT",
    options?: Omit<SendLiveChatMessageInput, "groupId" | "content" | "msgType">,
  ): Promise<ChatMessage> {
    if (this.deps.chatWhilePlaying) {
      return this.deps.chatWhilePlaying.sendMessage({
        groupId,
        content,
        msgType,
        ...options,
      });
    }
    return this.deps.sendChatMessage.execute({ groupId, content, msgType });
  }

  loadChatHistory(groupId: string, limit?: number): Promise<ChatMessage[]> {
    if (this.deps.chatWhilePlaying) {
      return this.deps.chatWhilePlaying.loadCachedHistory(groupId, limit);
    }
    return this.deps.loadChatHistory.execute({ groupId, limit });
  }

  syncChatHistory(groupId: string, limit?: number): Promise<ChatMessage[]> {
    if (this.deps.chatWhilePlaying) {
      return this.deps.chatWhilePlaying.syncHistory(groupId, limit);
    }
    return this.deps.loadChatHistory.execute({ groupId, limit });
  }

  flushPendingChatMessages(groupId: string): Promise<ChatMessage[]> {
    if (this.deps.chatWhilePlaying) {
      return this.deps.chatWhilePlaying.flushPending(groupId);
    }
    return this.deps.loadChatHistory.execute({ groupId });
  }

  retryChatMessage(groupId: string, clientMessageId: string): Promise<ChatMessage | null> {
    if (this.deps.chatWhilePlaying) {
      return this.deps.chatWhilePlaying.retryMessage(groupId, clientMessageId);
    }
    return Promise.resolve(null);
  }

  observeChatMessages(
    groupId: string,
    onMessage: (message: ChatMessage) => void,
  ): ChatWhilePlayingSubscription {
    if (this.deps.chatWhilePlaying) {
      return this.deps.chatWhilePlaying.observeMessages(groupId, onMessage);
    }
    return { unsubscribe: () => {} };
  }

  switchMode(groupId: string, targetMode: RoomMode): Promise<void> {
    return this.deps.changeRoomType.execute({ groupId, targetMode });
  }

  getYoutubeChatOption(): Promise<YoutubeLandscapeChatOption> {
    return this.deps.getYoutubeChatOption.execute();
  }

  setYoutubeChatOption(option: YoutubeLandscapeChatOption): Promise<void> {
    return this.deps.setYoutubeChatOption.execute({ option });
  }
}
