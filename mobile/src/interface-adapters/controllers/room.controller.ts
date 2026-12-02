import type {
  ChatMessage,
  MediaItem,
  QueueItem,
  RoomMode,
  RoomSession,
  YoutubeLandscapeChatOption,
} from "@enterprise/entities";
import type { MediaDiscoveryResult } from "@application/repositories";
import type {
  AddSongToQueueUseCase,
  AutoCreateRoomUseCase,
  ChangeRoomTypeUseCase,
  GetRecentSearchesUseCase,
  GetSearchSuggestionsUseCase,
  GetYoutubeChatOptionUseCase,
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
  SetYoutubeChatOptionUseCase,
  ShareInviteCodeUseCase,
  SongQueueSubscription,
  SyncPlayStateUseCase,
} from "@application/usecases";

/**
 * Layer 3 (Interface Adapters): Dispatches UI events from React Native screens
 * into Layer 2 Single-Responsibility Use Cases (implemented by Interactors).
 */

export interface RoomControllerDeps {
  searchMedia: SearchMediaUseCase;
  getSearchSuggestions: GetSearchSuggestionsUseCase;
  getRecentSearches: GetRecentSearchesUseCase;
  removeRecentSearch: RemoveRecentSearchUseCase;
  autoCreateRoom: AutoCreateRoomUseCase;
  shareInviteCode: ShareInviteCodeUseCase;
  joinByCode: JoinRoomByCodeUseCase;
  syncPlayState: SyncPlayStateUseCase;
  resyncRoom: ResyncRoomUseCase;
  observeRoomSync: ObserveRoomSyncUseCase;
  addSongToQueue: AddSongToQueueUseCase;
  observeSongQueue: ObserveSongQueueUseCase;
  reorderQueue: ReorderSongQueueUseCase;
  sendChatMessage: SendChatMessageUseCase;
  loadChatHistory: LoadCachedChatHistoryUseCase;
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

  shareCode(inviteCode: string): Promise<string> {
    return this.deps.shareInviteCode.execute({ inviteCode });
  }

  joinRoom(inviteCode: string): Promise<RoomSession> {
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

  reorderSong(session: RoomSession, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    return this.deps.reorderQueue.execute({ session, fromIndex, toIndex });
  }

  sendChatMessage(groupId: string, content: string): Promise<ChatMessage> {
    return this.deps.sendChatMessage.execute({ groupId, content, msgType: "TEXT" });
  }

  loadChatHistory(groupId: string, limit?: number): Promise<ChatMessage[]> {
    return this.deps.loadChatHistory.execute({ groupId, limit });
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
