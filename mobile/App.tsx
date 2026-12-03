import "./global.css";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StatusBar, StyleSheet, Text, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { DarkTheme, NavigationContainer } from "@react-navigation/native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  ChatMessage,
  QueueItem,
  type RoomSession,
  type MediaItem,
  type User,
  type YoutubeLandscapeChatOption,
} from "./src/enterprise-business-rules/entities";
import {
  AddSongToQueueInteractor,
  AutoCreateRoomInteractor,
  ChangeRoomTypeInteractor,
  ChatWhilePlayingInteractor,
  GetRecentSearchesInteractor,
  GetSearchSuggestionsInteractor,
  GetYoutubeChatOptionInteractor,
  JoinRoomByCodeInteractor,
  LoadCachedChatHistoryInteractor,
  LoginWithPasswordInteractor,
  LogoutInteractor,
  ObserveRoomSyncInteractor,
  ObserveSongQueueInteractor,
  RemoveRecentSearchInteractor,
  ReorderSongQueueInteractor,
  ResyncRoomInteractor,
  RequestSignUpOtpInteractor,
  ResendSignUpOtpInteractor,
  RestoreAuthSessionInteractor,
  VerifySignUpOtpInteractor,
  SearchMediaInteractor,
  SendChatMessageInteractor,
  SetYoutubeChatOptionInteractor,
  ShareInviteCodeInteractor,
  SyncPlayStateInteractor,
} from "./src/application-business-rules/interactors";
import type { RoomSyncSubscription } from "./src/application-business-rules/usecases";
import { RoomController } from "./src/interface-adapters/controllers/room.controller";
import { AuthController } from "./src/interface-adapters/controllers/auth.controller";
import {
  RoomPresenter,
  type RoomConnectionStatus,
} from "./src/interface-adapters/presenters/room.presenter";
import { ApiClient } from "./src/frameworks-and-drivers/network/api-client";
import { resolveApiBaseUrl } from "./src/frameworks-and-drivers/network/api-base-url";
import { SocketManager } from "./src/frameworks-and-drivers/network/socket-manager";
import {
  ApiAuthRepository,
  ApiChatRepository,
  ApiMediaRepository,
  ApiRoomSyncRepository,
  ApiSongQueueRepository,
} from "./src/frameworks-and-drivers/repositories/api";
import { DisplayNameStore } from "./src/frameworks-and-drivers/repositories/local/display-name.store";
import { SqliteChatMessageStore } from "./src/frameworks-and-drivers/repositories/local/chat-message.store.sqlite";
import { openExpoChatDatabase } from "./src/frameworks-and-drivers/repositories/local/expo-sqlite-chat.driver";
import { SqliteSearchHistoryRepository } from "./src/frameworks-and-drivers/repositories/local/search-history.repository.sqlite";
import { MainTabNavigator } from "./src/frameworks-and-drivers/ui/navigation/MainTabNavigator";
import { RoomScreen } from "./src/frameworks-and-drivers/ui/screens/RoomScreen";
import { WelcomeNameScreen } from "./src/frameworks-and-drivers/ui/screens/WelcomeNameScreen";
import {
  MockAuthRepository,
  MockChatRepository,
  MockMediaRepository,
  MockRoomSyncRepository,
  MockSongQueueRepository,
} from "@frameworks/repositories/mock";

const USE_MOCK_REPOSITORIES = process.env.EXPO_PUBLIC_USE_MOCKS !== "false";
const API_BASE_URL = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000");
const DEV_GUEST_CLIENT_ID = `usr_guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

function logRoomSync(event: string, data: Record<string, unknown>): void {
  if (__DEV__) {
    console.info(`[ROOM-SYNC] ${event} ${JSON.stringify(data)}`);
  }
}

const APP_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: "#0B0B12",
    card: "#101018",
    border: "#202030",
    primary: "#8B5CF6",
  },
};

export default function App(): React.JSX.Element {
  const [activeSession, setActiveSession] = useState<RoomSession | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [localGuestId, setLocalGuestId] = useState<string>(DEV_GUEST_CLIENT_ID);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [roomMessages, setRoomMessages] = useState<ChatMessage[]>([]);
  const [roomQueue, setRoomQueue] = useState<QueueItem[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<RoomConnectionStatus>("CONNECTED");
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [youtubeChatOption, setYoutubeChatOption] =
    useState<YoutubeLandscapeChatOption>("OPTION_A_HIDE_VIDEO");
  const clockOffsetMsRef = useRef(0);
  const syncSubscriptionRef = useRef<RoomSyncSubscription | null>(null);
  const previousConnectionStatusRef = useRef<RoomConnectionStatus>("CONNECTED");

  useEffect(() => {
    clockOffsetMsRef.current = clockOffsetMs;
  }, [clockOffsetMs]);

  const {
    controller,
    presenter,
    authController,
    disconnectSocket,
    displayNameStore,
    setDevGuestId,
  } = useMemo(() => {
    const nameStore = new DisplayNameStore(SecureStore);
    const { authRepo, mediaRepo, roomRepo, queueRepo, chatRepo, disconnectSocket, setDevGuestId } =
      (() => {
        if (USE_MOCK_REPOSITORIES) {
          return {
            authRepo: new MockAuthRepository(SecureStore),
            mediaRepo: new MockMediaRepository(),
            roomRepo: new MockRoomSyncRepository(),
            queueRepo: new MockSongQueueRepository(),
            chatRepo: new MockChatRepository(),
            disconnectSocket: () => {},
            setDevGuestId: () => {},
          };
        }
        const api = new ApiClient(API_BASE_URL);
        api.setDevGuestId(DEV_GUEST_CLIENT_ID);
        const socket = new SocketManager(API_BASE_URL);
        const chatStore = new SqliteChatMessageStore(openExpoChatDatabase);
        return {
          authRepo: new ApiAuthRepository(api, SecureStore, () => {
            socket.disconnect();
            setCurrentUser(null);
            setActiveSession(null);
            setRoomMessages([]);
            setRoomQueue([]);
          }),
          mediaRepo: new ApiMediaRepository(api),
          roomRepo: new ApiRoomSyncRepository(api, socket),
          queueRepo: new ApiSongQueueRepository(socket),
          chatRepo: new ApiChatRepository(api, socket, chatStore),
          disconnectSocket: () => socket.disconnect(),
          setDevGuestId: (id: string) => api.setDevGuestId(id),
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
      resyncRoom: new ResyncRoomInteractor(roomRepo),
      observeRoomSync: new ObserveRoomSyncInteractor(roomRepo),
      addSongToQueue: new AddSongToQueueInteractor(queueRepo),
      observeSongQueue: new ObserveSongQueueInteractor(queueRepo),
      reorderQueue: new ReorderSongQueueInteractor(queueRepo),
      sendChatMessage: new SendChatMessageInteractor(chatRepo),
      loadChatHistory: new LoadCachedChatHistoryInteractor(chatRepo),
      chatWhilePlaying: new ChatWhilePlayingInteractor(chatRepo),
      changeRoomType: new ChangeRoomTypeInteractor(roomRepo, queueRepo),
      getYoutubeChatOption: new GetYoutubeChatOptionInteractor(authRepo),
      setYoutubeChatOption: new SetYoutubeChatOptionInteractor(authRepo),
    });

    return {
      controller: ctrl,
      presenter: new RoomPresenter(),
      disconnectSocket,
      displayNameStore: nameStore,
      setDevGuestId,
      authController: new AuthController(
        new RequestSignUpOtpInteractor(authRepo),
        new VerifySignUpOtpInteractor(authRepo),
        new ResendSignUpOtpInteractor(authRepo),
        new LoginWithPasswordInteractor(authRepo),
        new RestoreAuthSessionInteractor(authRepo),
        new LogoutInteractor(authRepo),
      ),
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      authController.restoreSession().catch(() => null),
      displayNameStore.loadDisplayName().catch(() => null),
      displayNameStore.loadOrCreateGuestId().catch(() => DEV_GUEST_CLIENT_ID),
    ])
      .then(([session, savedName, savedGuestId]) => {
        if (!active) return;
        setCurrentUser(session?.user ?? null);
        setDisplayName(savedName);
        setLocalGuestId(savedGuestId);
        setDevGuestId(savedGuestId);
      })
      .finally(() => {
        if (active) setIsRestoringSession(false);
      });
    return () => {
      active = false;
    };
  }, [authController, displayNameStore, setDevGuestId]);

  const handleSaveDisplayName = useCallback(
    async (nextName: string): Promise<void> => {
      const saved = await displayNameStore.saveDisplayName(nextName);
      setDisplayName(saved);
    },
    [displayNameStore],
  );

  const activeGroupId = activeSession?.groupId ?? null;
  const activeInviteCode = activeSession?.inviteCode ?? undefined;
  const activeMode = activeSession?.mode ?? null;
  const activeGroupIdRef = useRef<string | null>(activeGroupId);
  useEffect(() => {
    activeGroupIdRef.current = activeGroupId;
  }, [activeGroupId]);
  const effectiveUserId = currentUser?.id ?? (USE_MOCK_REPOSITORIES ? "user_mock_1" : localGuestId);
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
      }
    },
    [controller, reconcileRoomChat],
  );

  const performRoomResync = useCallback(
    async (groupId: string, inviteCode?: string) => {
      setConnectionStatus("SYNCING");
      await syncRoomFromServer(groupId, inviteCode);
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
        },
        onConnectionState: (nextState) => {
          const prevState = previousConnectionStatusRef.current;
          if (nextState !== "SYNCING") {
            previousConnectionStatusRef.current = nextState;
          }
          setConnectionStatus(nextState);
          if (nextState === "CONNECTED" && prevState === "CONNECTION_LOST") {
            void performRoomResync(activeGroupId, activeInviteCode);
          }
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
  }, [activeGroupId, activeInviteCode, controller, performRoomResync, syncRoomFromServer]);

  useEffect(() => {
    if (!activeGroupId || activeMode !== "MUSIC") {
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

  function handleEnteredRoom(session: RoomSession, initialClockOffsetMs = 0): void {
    setRoomMessages([]);
    setRoomQueue([]);
    setClockOffsetMs(initialClockOffsetMs);
    clockOffsetMsRef.current = initialClockOffsetMs;
    setConnectionStatus("SYNCING");
    previousConnectionStatusRef.current = "SYNCING";
    setActiveSession(session);
  }

  const handleSearchQueueSongs = useCallback(
    async (query: string): Promise<MediaItem[]> => {
      const discovery = await controller.searchCatalog(query);
      return discovery.songs.filter((item) => item.supportsQueue());
    },
    [controller],
  );

  const handleAddSongToQueue = useCallback(
    async (media: MediaItem): Promise<void> => {
      if (!activeSession) {
        return;
      }
      if (!activeSession.supportsQueue() || !media.supportsQueue()) {
        throw new Error("Only songs in a Music room can be added to the shared queue.");
      }

      const previousQueue = roomQueue;
      const optimisticItemId = `optimistic_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setRoomQueue((prev) =>
        QueueItem.append(prev, {
          id: optimisticItemId,
          groupId: activeSession.groupId,
          mediaId: media.id,
          title: media.title,
          requesterId: activeSession.hostUserId,
        }),
      );

      try {
        const authoritativeQueue = await controller.addSong(
          activeSession,
          media,
          activeSession.hostUserId,
        );
        setRoomQueue(authoritativeQueue);
      } catch (err) {
        setRoomQueue(previousQueue);
        throw err;
      }
    },
    [activeSession, controller, roomQueue],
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
      if (!activeSession) {
        return;
      }
      const targetGroupId = activeSession.groupId;
      void controller
        .sendChatMessage(targetGroupId, content, msgType, {
          senderId: effectiveUserId,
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
    [activeSession, controller, effectiveUserId, effectiveUserName],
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

  useEffect(() => {
    let active = true;
    controller
      .getYoutubeChatOption()
      .then((option) => {
        if (active) {
          setYoutubeChatOption(option);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeSession, controller]);

  const handleShareInviteCode = useCallback(
    async (onCopied?: () => void): Promise<void> => {
      if (!activeSession) {
        return;
      }
      const roomTitle = activeSession.mode === "YOUTUBE" ? "Watch Party" : "Music Room";
      try {
        await controller.shareCode(activeSession.inviteCode, roomTitle, onCopied);
      } catch {
        return;
      }
    },
    [activeSession, controller],
  );

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SafeAreaView
          style={styles.root}
          edges={activeSession ? ["top", "right", "bottom", "left"] : ["top", "right", "left"]}
        >
          <StatusBar barStyle="light-content" />
          {isRestoringSession ? (
            <View className="flex-1 items-center justify-center gap-3">
              <ActivityIndicator color="#A78BFA" size="large" />
              <Text className="text-sm text-[#9C9CB5]">Opening ChillTogether...</Text>
            </View>
          ) : !displayName ? (
            <WelcomeNameScreen onSaveName={handleSaveDisplayName} />
          ) : activeSession ? (
            <RoomScreen
              viewModel={presenter.presentRoom(activeSession, connectionStatus)}
              messages={roomMessages}
              queue={roomQueue}
              currentUserId={effectiveUserId}
              clockOffsetMs={clockOffsetMs}
              youtubeChatOption={youtubeChatOption}
              onResolveLandscapeYoutubeChatTap={(isLandscape, preference) =>
                presenter.resolveLandscapeYoutubeChatTap(isLandscape, preference)
              }
              onTogglePlayPause={handleTogglePlayPause}
              onSetPlayState={handleSetPlayState}
              onSeek={handleSeek}
              onSearchQueueSongs={handleSearchQueueSongs}
              onAddSongToQueue={handleAddSongToQueue}
              onReorderQueue={handleReorderSongQueue}
              onSwitchMode={async () => {
                const nextMode = activeSession.mode === "MUSIC" ? "YOUTUBE" : "MUSIC";
                await controller.switchMode(activeSession.groupId, nextMode);
                setRoomQueue([]);
              }}
              onShareInviteCode={handleShareInviteCode}
              onSendMessage={(content) => handleSendRoomMessage(content, "TEXT")}
              onSendReaction={(emoji) => handleSendRoomMessage(emoji, "REACTION")}
              onRetryMessage={handleRetryRoomMessage}
              onRetrySync={() => {
                void performRoomResync(activeSession.groupId, activeSession.inviteCode);
              }}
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
            <NavigationContainer key={currentUser?.id ?? "guest"} theme={APP_THEME}>
              <MainTabNavigator
                controller={controller}
                authController={authController}
                currentUser={currentUser}
                displayName={displayName}
                onUpdateDisplayName={handleSaveDisplayName}
                onAuthenticated={(session) => {
                  disconnectSocket();
                  setCurrentUser(session.user);
                }}
                onLoggedOut={() => {
                  disconnectSocket();
                  setCurrentUser(null);
                }}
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
    backgroundColor: "#0B0B12",
  },
});
