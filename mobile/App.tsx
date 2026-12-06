import "./global.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, StatusBar, StyleSheet, Text, View } from "react-native";
import { keyValueStorage } from "./src/frameworks-and-drivers/repositories/local/key-value-storage";
import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  ChatMessage,
  QueueItem,
  type RoomSession,
  type MediaItem,
} from "./src/enterprise-business-rules/entities";
import {
  AddSongToQueueInteractor,
  AutoCreateRoomInteractor,
  ChangeRoomTypeInteractor,
  ChangeTrackInteractor,
  ChatWhilePlayingInteractor,
  GetRecentSearchesInteractor,
  GetSearchSuggestionsInteractor,
  JoinRoomByCodeInteractor,
  LoadCachedChatHistoryInteractor,
  ObserveRoomSyncInteractor,
  ObserveSongQueueInteractor,
  RemoveRecentSearchInteractor,
  ReorderSongQueueInteractor,
  ResyncRoomInteractor,
  SearchMediaInteractor,
  SendChatMessageInteractor,
  ShareInviteCodeInteractor,
  SyncPlayStateInteractor,
} from "./src/application-business-rules/interactors";
import type { RoomSyncSubscription } from "./src/application-business-rules/usecases";
import { RoomController } from "./src/interface-adapters/controllers/room.controller";
import {
  RoomPresenter,
  type RoomConnectionStatus,
} from "./src/interface-adapters/presenters/room.presenter";
import { ApiClient } from "./src/frameworks-and-drivers/network/api-client";
import { resolveApiBaseUrl } from "./src/frameworks-and-drivers/network/api-base-url";
import { SocketManager } from "./src/frameworks-and-drivers/network/socket-manager";
import {
  ApiChatRepository,
  ApiMediaRepository,
  ApiRoomSyncRepository,
  ApiSongQueueRepository,
} from "./src/frameworks-and-drivers/repositories/api";
import { DisplayNameStore } from "./src/frameworks-and-drivers/repositories/local/display-name.store";
import { RecentMediaStore } from "./src/frameworks-and-drivers/repositories/local/recent-media.store";
import { SqliteChatMessageStore } from "./src/frameworks-and-drivers/repositories/local/chat-message.store.sqlite";
import { openExpoChatDatabase } from "./src/frameworks-and-drivers/repositories/local/expo-sqlite-chat.driver";
import { SqliteSearchHistoryRepository } from "./src/frameworks-and-drivers/repositories/local/search-history.repository.sqlite";
import { DevicePreferencesRepository } from "./src/frameworks-and-drivers/repositories/local/device-preferences.repository";
import { resetLocalAppData } from "./src/frameworks-and-drivers/repositories/local/local-data-reset";
import { DEFAULT_THEME_PREFERENCE } from "./src/frameworks-and-drivers/repositories/local/theme-preference.store";
import { MainTabNavigator } from "./src/frameworks-and-drivers/ui/navigation/MainTabNavigator";
import { RoomScreen } from "./src/frameworks-and-drivers/ui/screens/RoomScreen";
import { WelcomeNameScreen } from "./src/frameworks-and-drivers/ui/screens/WelcomeNameScreen";
import {
  MockChatRepository,
  MockMediaRepository,
  MockRoomSyncRepository,
  MockSongQueueRepository,
} from "@frameworks/repositories/mock";
import { colors } from "./src/frameworks-and-drivers/ui/theme/colors";
import { ThemeProvider, useTheme } from "./src/frameworks-and-drivers/ui/theme/ThemeProvider";

const USE_MOCK_REPOSITORIES = process.env.EXPO_PUBLIC_USE_MOCKS !== "false";
const API_BASE_URL = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000");

function logRoomSync(event: string, data: Record<string, unknown>): void {
  if (__DEV__) {
    console.info(`[ROOM-SYNC] ${event} ${JSON.stringify(data)}`);
  }
}

export default function App(): React.JSX.Element {
  return (
    <ThemeProvider>
      <AppContent />
    </ThemeProvider>
  );
}

function AppContent(): React.JSX.Element {
  const { scheme, colors: themeColors, setScheme } = useTheme();
  const navigationTheme = useMemo(() => {
    const base = scheme === "dark" ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        background: themeColors.background,
        card: themeColors.surface,
        border: themeColors.line,
        text: themeColors.fg,
        primary: themeColors.primary,
      },
    };
  }, [scheme, themeColors]);
  const [activeSession, setActiveSession] = useState<RoomSession | null>(null);
  const [guestId, setGuestId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [recentMedia, setRecentMedia] = useState<MediaItem[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);
  const preferencesRepo = useMemo(() => new DevicePreferencesRepository(keyValueStorage), []);
  const displayNameStore = useMemo(() => new DisplayNameStore(keyValueStorage), []);
  const recentMediaStore = useMemo(() => new RecentMediaStore(keyValueStorage), []);
  const [roomMessages, setRoomMessages] = useState<ChatMessage[]>([]);
  const [roomQueue, setRoomQueue] = useState<QueueItem[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<RoomConnectionStatus>("CONNECTED");
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const clockOffsetMsRef = useRef(0);
  const syncSubscriptionRef = useRef<RoomSyncSubscription | null>(null);
  const previousConnectionStatusRef = useRef<RoomConnectionStatus>("CONNECTED");
  const [isInitialSyncPending, setIsInitialSyncPending] = useState(false);
  const resyncInFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    clockOffsetMsRef.current = clockOffsetMs;
  }, [clockOffsetMs]);

  const { controller, presenter } = useMemo(() => {
    const { mediaRepo, roomRepo, queueRepo, chatRepo } = (() => {
      if (USE_MOCK_REPOSITORIES) {
        return {
          mediaRepo: new MockMediaRepository(),
          roomRepo: new MockRoomSyncRepository(guestId ?? "guest_mock_local"),
          queueRepo: new MockSongQueueRepository(),
          chatRepo: new MockChatRepository(guestId ?? "guest_mock_local"),
        };
      }
      const api = new ApiClient(API_BASE_URL, guestId ?? undefined);
      const socket = new SocketManager(API_BASE_URL);
      const chatStore = new SqliteChatMessageStore(openExpoChatDatabase);
      return {
        mediaRepo: new ApiMediaRepository(api),
        roomRepo: new ApiRoomSyncRepository(api, socket, guestId ?? ""),
        queueRepo: new ApiSongQueueRepository(socket),
        chatRepo: new ApiChatRepository(api, socket, chatStore),
      };
    })();

    const searchHistoryRepo = new SqliteSearchHistoryRepository();

    const ctrl = new RoomController({
      searchMedia: new SearchMediaInteractor(mediaRepo, searchHistoryRepo),
      getSearchSuggestions: new GetSearchSuggestionsInteractor(mediaRepo),
      getRecentSearches: new GetRecentSearchesInteractor(searchHistoryRepo),
      removeRecentSearch: new RemoveRecentSearchInteractor(searchHistoryRepo),
      autoCreateRoom: new AutoCreateRoomInteractor(roomRepo),
      shareInviteCode: new ShareInviteCodeInteractor(roomRepo),
      joinByCode: new JoinRoomByCodeInteractor(roomRepo),
      syncPlayState: new SyncPlayStateInteractor(roomRepo),
      changeTrack: new ChangeTrackInteractor(roomRepo),
      resyncRoom: new ResyncRoomInteractor(roomRepo),
      observeRoomSync: new ObserveRoomSyncInteractor(roomRepo),
      addSongToQueue: new AddSongToQueueInteractor(queueRepo),
      observeSongQueue: new ObserveSongQueueInteractor(queueRepo),
      reorderQueue: new ReorderSongQueueInteractor(queueRepo),
      sendChatMessage: new SendChatMessageInteractor(chatRepo),
      loadChatHistory: new LoadCachedChatHistoryInteractor(chatRepo),
      chatWhilePlaying: new ChatWhilePlayingInteractor(chatRepo),
      changeRoomType: new ChangeRoomTypeInteractor(roomRepo, queueRepo),
    });

    return {
      controller: ctrl,
      presenter: new RoomPresenter(),
    };
  }, [guestId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      preferencesRepo.getGuestId(),
      displayNameStore.loadDisplayName().catch(() => null),
      recentMediaStore.loadRecentMedia().catch(() => []),
    ])
      .then(([id, savedName, savedRecentMedia]) => {
        if (!active) return;
        setGuestId(id);
        setDisplayName(savedName);
        setRecentMedia(savedRecentMedia);
      })
      .finally(() => {
        if (active) setIsInitializing(false);
      });
    return () => {
      active = false;
    };
  }, [displayNameStore, preferencesRepo, recentMediaStore]);

  const handleSaveDisplayName = useCallback(
    async (nextName: string): Promise<void> => {
      const saved = await displayNameStore.saveDisplayName(nextName);
      setDisplayName(saved);
    },
    [displayNameStore],
  );

  // Development only: wipe local profile/appearance/caches and return to onboarding.
  const handleResetLocalData = useCallback(async (): Promise<void> => {
    await resetLocalAppData();
    setScheme(DEFAULT_THEME_PREFERENCE);
    setRecentMedia([]);
    setDisplayName(null);
  }, [setScheme]);

  const handleClearRecentMedia = useCallback(async (): Promise<void> => {
    await recentMediaStore.clearRecentMedia();
    setRecentMedia([]);
  }, [recentMediaStore]);

  const activeGroupId = activeSession?.groupId ?? null;
  const activeInviteCode = activeSession?.inviteCode ?? undefined;
  const activeMode = activeSession?.mode ?? null;
  const activeGroupIdRef = useRef<string | null>(activeGroupId);
  useEffect(() => {
    activeGroupIdRef.current = activeGroupId;
  }, [activeGroupId]);
  const effectiveUserName = displayName ?? "Guest";

  const reconcileRoomChat = useCallback(
    async (groupId: string) => {
      try {
        await controller.flushPendingChatMessages(groupId);
        const synced = await controller.syncChatHistory(groupId, 100);
        if (activeGroupIdRef.current === groupId) {
          setRoomMessages((prev) => ChatMessage.merge(prev, synced, 100));
        }
      } catch {
        // Offline: cached SQLite messages stay displayed until reconnect
      }
    },
    [controller],
  );

  const syncRoomFromServer = useCallback(
    async (groupId: string, inviteCode?: string) => {
      try {
        const resync = await controller.resyncRoom(groupId, inviteCode);
        setClockOffsetMs(resync.clockOffsetMs);
        logRoomSync("resync", {
          groupId,
          clockOffsetMs: resync.clockOffsetMs,
          isPlaying: resync.state?.isPlaying ?? null,
          playbackPositionMs: resync.state?.playbackPositionMs ?? null,
          serverTimestampMs: resync.state?.serverTimestampMs ?? null,
        });
        if (resync.state) {
          const syncedState = resync.state;
          setActiveSession((prev) =>
            prev && prev.groupId === groupId ? prev.withPlaybackState(syncedState) : prev,
          );
        }
        setConnectionStatus("CONNECTED");
        void reconcileRoomChat(groupId);
      } catch {
        if (inviteCode) {
          try {
            const { session: refreshed, clockOffsetMs: refreshedOffset } =
              await controller.joinRoom(inviteCode);
            setClockOffsetMs(refreshedOffset);
            clockOffsetMsRef.current = refreshedOffset;
            setActiveSession(refreshed);
            setConnectionStatus("CONNECTED");
            void reconcileRoomChat(refreshed.groupId);
            return;
          } catch {}
        }
        setConnectionStatus("CONNECTION_LOST");
      } finally {
        setIsInitialSyncPending(false);
      }
    },
    [controller, reconcileRoomChat],
  );

  // Coalesce overlapping resync requests so reconnect events can't stack up and re-trigger each other.
  const performRoomResync = useCallback(
    (groupId: string, inviteCode?: string): Promise<void> => {
      if (resyncInFlightRef.current) {
        return resyncInFlightRef.current;
      }
      setConnectionStatus("SYNCING");
      const run = syncRoomFromServer(groupId, inviteCode).finally(() => {
        resyncInFlightRef.current = null;
      });
      resyncInFlightRef.current = run;
      return run;
    },
    [syncRoomFromServer],
  );

  useEffect(() => {
    if (!activeGroupId) {
      return;
    }
    let active = true;

    const chatSub = controller.observeChatMessages(activeGroupId, (incoming) => {
      if (active) {
        setRoomMessages((prev) => ChatMessage.merge(prev, [incoming], 100));
      }
    });

    controller
      .loadChatHistory(activeGroupId, 100)
      .then((cached) => {
        if (active) {
          setRoomMessages((prev) => ChatMessage.merge(prev, cached, 100));
        }
        return controller.flushPendingChatMessages(activeGroupId);
      })
      .then(() => controller.syncChatHistory(activeGroupId, 100))
      .then((synced) => {
        if (active) {
          setRoomMessages((prev) => ChatMessage.merge(prev, synced, 100));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      chatSub.unsubscribe();
    };
  }, [activeGroupId, controller]);

  useEffect(() => {
    if (!activeGroupId) {
      return;
    }
    let cancelled = false;

    void controller
      .observeRoomSync({
        groupId: activeGroupId,
        onPlaybackState: (event) => {
          logRoomSync("recv_state", {
            action: event.action,
            triggeredBy: event.triggeredBy,
            isPlaying: event.isPlaying,
            posMs: event.playbackPositionMs,
            serverTs: event.serverTimestampMs,
            clockOffsetMs: clockOffsetMsRef.current,
            estAgeMs: Date.now() + clockOffsetMsRef.current - event.serverTimestampMs,
          });
          setActiveSession((prev) =>
            prev && prev.groupId === event.groupId ? prev.withPlaybackState(event) : prev,
          );
          if (event.currentMedia) {
            void recentMediaStore
              .recordPlayedMedia(event.currentMedia)
              .then(setRecentMedia)
              .catch(() => {});
          }
        },
        onConnectionState: (nextState) => {
          const prevState = previousConnectionStatusRef.current;
          if (nextState !== "SYNCING") {
            previousConnectionStatusRef.current = nextState;
          }
          if (nextState === "CONNECTED" && prevState === "CONNECTION_LOST") {
            // Resync owns the status (SYNCING -> CONNECTED) so we don't flash "Synced" before it finishes.
            void performRoomResync(activeGroupId, activeInviteCode);
            return;
          }
          if (resyncInFlightRef.current && nextState === "CONNECTED") {
            return;
          }
          setConnectionStatus(nextState);
        },
        onParticipantCount: (count) => {
          setActiveSession((prev) =>
            prev && prev.groupId === activeGroupId ? prev.withParticipantCount(count) : prev,
          );
        },
      })
      .then((subscription) => {
        if (cancelled) {
          subscription.unsubscribe();
          return;
        }
        syncSubscriptionRef.current = subscription;
        void syncRoomFromServer(activeGroupId, activeInviteCode);
      });

    return () => {
      cancelled = true;
      syncSubscriptionRef.current?.unsubscribe();
      syncSubscriptionRef.current = null;
    };
  }, [
    activeGroupId,
    activeInviteCode,
    controller,
    performRoomResync,
    recentMediaStore,
    syncRoomFromServer,
  ]);

  useEffect(() => {
    // Re-subscribes on mode switch (activeMode dep): each mode starts with a fresh queue.
    if (!activeGroupId || !activeMode) {
      return;
    }
    let cancelled = false;
    let unsubscribeQueue: (() => void) | null = null;

    void controller
      .observeSongQueue({
        groupId: activeGroupId,
        onQueueUpdated: (nextQueue) => {
          if (!cancelled) {
            setRoomQueue(nextQueue);
          }
        },
      })
      .then(({ initialQueue, unsubscribe }) => {
        if (cancelled) {
          unsubscribe();
          return;
        }
        unsubscribeQueue = unsubscribe;
        setRoomQueue(initialQueue);
      })
      .catch(() => {
        if (!cancelled) {
          setRoomQueue([]);
        }
      });

    return () => {
      cancelled = true;
      unsubscribeQueue?.();
    };
  }, [activeGroupId, activeMode, controller]);

  // Silent background retry while offline: no user action needed, the UI only shows "Reconnecting".
  useEffect(() => {
    if (!activeGroupId || connectionStatus !== "CONNECTION_LOST") {
      return;
    }
    const timer = setInterval(() => {
      if (!resyncInFlightRef.current) {
        void syncRoomFromServer(activeGroupId, activeInviteCode);
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [activeGroupId, activeInviteCode, connectionStatus, syncRoomFromServer]);

  // Returning from background: the socket may have been suspended/dropped and our cached room
  // state is stale, so re-join and pull the authoritative state instead of trusting local state.
  useEffect(() => {
    if (!activeGroupId) {
      return;
    }
    let wasBackgrounded = AppState.currentState !== "active";
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") {
        wasBackgrounded = true;
        return;
      }
      if (wasBackgrounded) {
        wasBackgrounded = false;
        void performRoomResync(activeGroupId, activeInviteCode);
      }
    });
    return () => sub.remove();
  }, [activeGroupId, activeInviteCode, performRoomResync]);

  function handleEnteredRoom(session: RoomSession, initialClockOffsetMs = 0): void {
    setRoomMessages([]);
    setRoomQueue([]);
    setClockOffsetMs(initialClockOffsetMs);
    clockOffsetMsRef.current = initialClockOffsetMs;
    setConnectionStatus("SYNCING");
    setIsInitialSyncPending(true);
    previousConnectionStatusRef.current = "SYNCING";
    setActiveSession(session);
    if (session.currentMedia) {
      void recentMediaStore
        .recordPlayedMedia(session.currentMedia)
        .then(setRecentMedia)
        .catch(() => {});
    }
  }

  const handleSearchQueueSongs = useCallback(
    async (query: string): Promise<MediaItem[]> => {
      const mode = activeMode ?? "MUSIC";
      // Only ask the server for this room's media type: a Music room never spends YouTube quota.
      const discovery = await controller.searchCatalog(
        query,
        mode === "MUSIC" ? "SONG" : "YOUTUBE",
      );
      const candidates = mode === "MUSIC" ? discovery.songs : discovery.youtube;
      return candidates.filter((item) => item.isPlayableIn(mode));
    },
    [activeMode, controller],
  );

  const handleAddSongToQueue = useCallback(
    async (media: MediaItem): Promise<void> => {
      if (!activeSession || !guestId) {
        return;
      }
      if (!activeSession.canQueue(media)) {
        throw new Error(
          activeSession.mode === "MUSIC"
            ? "Only songs can be added in a Music room."
            : "Only YouTube videos can be added in a Watch Party.",
        );
      }

      const previousQueue = roomQueue;
      const optimisticItemId = `optimistic_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setRoomQueue((prev) =>
        QueueItem.append(prev, {
          id: optimisticItemId,
          groupId: activeSession.groupId,
          mediaId: media.id,
          title: media.title,
          requesterId: guestId,
          thumbnailUrl: media.thumbnailUrl,
          durationMs: media.durationMs,
        }),
      );

      try {
        const authoritativeQueue = await controller.addSong(activeSession, media, guestId);
        setRoomQueue(authoritativeQueue);
      } catch (err) {
        setRoomQueue(previousQueue);
        throw err;
      }
    },
    [activeSession, controller, guestId, roomQueue],
  );

  const handleReorderSongQueue = useCallback(
    async (fromIndex: number, toIndex: number): Promise<void> => {
      if (!activeSession) {
        return;
      }
      const authoritativeQueue = await controller.reorderSong(activeSession, fromIndex, toIndex, {
        currentQueue: roomQueue,
        onOptimisticUpdate: setRoomQueue,
        onRollback: setRoomQueue,
      });
      setRoomQueue(authoritativeQueue);
    },
    [activeSession, controller, roomQueue],
  );

  const handleSendRoomMessage = useCallback(
    (content: string, msgType: "TEXT" | "REACTION" = "TEXT"): void => {
      if (!activeSession || !guestId) {
        return;
      }
      const targetGroupId = activeSession.groupId;
      void controller
        .sendChatMessage(targetGroupId, content, msgType, {
          senderId: guestId,
          senderName: effectiveUserName,
          onOptimistic: (pending) => {
            if (activeGroupIdRef.current === targetGroupId) {
              setRoomMessages((prev) => ChatMessage.merge(prev, [pending], 100));
            }
          },
        })
        .then((saved) => {
          if (activeGroupIdRef.current === targetGroupId) {
            setRoomMessages((prev) => ChatMessage.merge(prev, [saved], 100));
          }
        })
        .catch(() => {});
    },
    [activeSession, controller, effectiveUserName, guestId],
  );

  const handleRetryRoomMessage = useCallback(
    (clientMessageId: string): void => {
      if (!activeSession) {
        return;
      }
      const targetGroupId = activeSession.groupId;
      setRoomMessages((prev) =>
        prev.map((msg) =>
          msg.clientMessageId === clientMessageId ? msg.withSyncStatus("PENDING") : msg,
        ),
      );
      void controller
        .retryChatMessage(targetGroupId, clientMessageId)
        .then((updated) => {
          if (updated && activeGroupIdRef.current === targetGroupId) {
            setRoomMessages((prev) => ChatMessage.merge(prev, [updated], 100));
          }
        })
        .catch(() => {});
    },
    [activeSession, controller],
  );

  const handleSetPlayState = useCallback(
    (nextPlaying: boolean, currentPositionMs: number): void => {
      if (!activeSession?.currentMedia || activeSession.isPlaying === nextPlaying) {
        return;
      }
      const safePositionMs = Math.max(0, Math.round(currentPositionMs));
      const estimatedServerNow = Date.now() + clockOffsetMs;
      logRoomSync("send_play_state", {
        action: nextPlaying ? "PLAY" : "PAUSE",
        posMs: safePositionMs,
        clockOffsetMs,
      });

      setActiveSession((prev) =>
        prev
          ? prev.withPlaybackState({
              isPlaying: nextPlaying,
              playbackPositionMs: safePositionMs,
              serverTimestampMs: estimatedServerNow,
            })
          : prev,
      );

      void controller
        .togglePlayPause(activeSession.groupId, nextPlaying, safePositionMs)
        .catch(() => {
          setConnectionStatus("CONNECTION_LOST");
        });
    },
    [activeSession, clockOffsetMs, controller],
  );

  const handleTogglePlayPause = useCallback(
    (currentPositionMs: number): void => {
      if (!activeSession) {
        return;
      }
      handleSetPlayState(!activeSession.isPlaying, currentPositionMs);
    },
    [activeSession, handleSetPlayState],
  );

  const handleSeek = useCallback(
    (targetPositionMs: number): void => {
      if (!activeSession?.currentMedia) {
        return;
      }
      const safePositionMs = Math.max(0, Math.round(targetPositionMs));
      const estimatedServerNow = Date.now() + clockOffsetMs;
      logRoomSync("send_seek", {
        posMs: safePositionMs,
        clockOffsetMs,
      });

      setActiveSession((prev) =>
        prev
          ? prev.withPlaybackState({
              isPlaying: prev.isPlaying,
              playbackPositionMs: safePositionMs,
              serverTimestampMs: estimatedServerNow,
            })
          : prev,
      );

      void controller.seekTo(activeSession.groupId, safePositionMs).catch(() => {
        setConnectionStatus("CONNECTION_LOST");
      });
    },
    [activeSession, clockOffsetMs, controller],
  );

  const handlePreviousTrack = useCallback((): void => {
    if (!activeSession?.currentMedia) {
      return;
    }
    void controller.changeTrack(activeSession.groupId, "PREV").catch(() => {
      setConnectionStatus("CONNECTION_LOST");
    });
  }, [activeSession, controller]);

  const handleNextTrack = useCallback((): void => {
    if (!activeSession?.currentMedia) {
      return;
    }
    void controller.changeTrack(activeSession.groupId, "NEXT").catch(() => {
      setConnectionStatus("CONNECTION_LOST");
    });
  }, [activeSession, controller]);

  const handleTrackEnded = useCallback((): void => {
    if (!activeSession?.currentMedia) {
      return;
    }
    void controller
      .changeTrack(activeSession.groupId, "NEXT", activeSession.currentMedia.id)
      .catch(() => {});
  }, [activeSession, controller]);

  const handleCopyInviteCode = useCallback(async (): Promise<boolean> => {
    if (!activeSession) {
      return false;
    }
    try {
      const { copiedToClipboard } = await controller.copyCode(activeSession.inviteCode);
      return copiedToClipboard;
    } catch {
      return false;
    }
  }, [activeSession, controller]);

  const handleShareInviteCode = useCallback(async (): Promise<void> => {
    if (!activeSession) {
      return;
    }
    const roomTitle = activeSession.mode === "YOUTUBE" ? "Watch Party" : "Music Room";
    try {
      await controller.shareCode(activeSession.inviteCode, roomTitle);
    } catch {
      return;
    }
  }, [activeSession, controller]);

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: themeColors.background }]}>
      <SafeAreaProvider>
        <SafeAreaView
          style={[styles.root, { backgroundColor: themeColors.background }]}
          edges={["top", "right", "left"]}
        >
          <StatusBar barStyle={scheme === "dark" ? "light-content" : "dark-content"} />
          {isInitializing || !guestId ? (
            <View className="flex-1 items-center justify-center gap-3">
              <ActivityIndicator color={colors.primary.DEFAULT} size="large" />
              <Text className="text-sm text-fg-muted">Opening ChillTogether...</Text>
            </View>
          ) : !displayName ? (
            <WelcomeNameScreen onSaveName={handleSaveDisplayName} />
          ) : activeSession ? (
            <RoomScreen
              viewModel={presenter.presentRoom(
                activeSession,
                connectionStatus,
                isInitialSyncPending,
              )}
              messages={roomMessages}
              queue={roomQueue}
              currentUserId={guestId}
              clockOffsetMs={clockOffsetMs}
              onTogglePlayPause={handleTogglePlayPause}
              onSetPlayState={handleSetPlayState}
              onSeek={handleSeek}
              onPreviousTrack={handlePreviousTrack}
              onNextTrack={handleNextTrack}
              onTrackEnded={handleTrackEnded}
              onSearchQueueSongs={handleSearchQueueSongs}
              onAddSongToQueue={handleAddSongToQueue}
              onReorderQueue={handleReorderSongQueue}
              searchSuggestionSource={controller}
              onSwitchMode={async () => {
                const nextMode = activeSession.mode === "MUSIC" ? "YOUTUBE" : "MUSIC";
                await controller.switchMode(activeSession.groupId, nextMode);
                setRoomQueue([]);
              }}
              onCopyInviteCode={handleCopyInviteCode}
              onShareInviteCode={handleShareInviteCode}
              onSendMessage={(content) => handleSendRoomMessage(content, "TEXT")}
              onSendReaction={(emoji) => handleSendRoomMessage(emoji, "REACTION")}
              onRetryMessage={handleRetryRoomMessage}
              onLeaveRoom={() => {
                syncSubscriptionRef.current?.leaveRoom();
                syncSubscriptionRef.current = null;
                setRoomMessages([]);
                setRoomQueue([]);
                setClockOffsetMs(0);
                setConnectionStatus("CONNECTED");
                setActiveSession(null);
              }}
            />
          ) : (
            <NavigationContainer theme={navigationTheme}>
              <MainTabNavigator
                controller={controller}
                displayName={displayName}
                recentMedia={recentMedia}
                onClearRecentMedia={handleClearRecentMedia}
                onUpdateDisplayName={handleSaveDisplayName}
                onResetLocalData={__DEV__ ? handleResetLocalData : undefined}
                onEnteredRoom={handleEnteredRoom}
              />
            </NavigationContainer>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
