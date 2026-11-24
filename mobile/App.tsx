import "./global.css";
import React, { useMemo, useState } from "react";
import { StatusBar, StyleSheet } from "react-native";
import { DarkTheme, NavigationContainer } from "@react-navigation/native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import type { RoomSession } from "./src/enterprise-business-rules/entities";
import {
  AddSongToQueueInteractor,
  AutoCreateRoomInteractor,
  ChangeRoomTypeInteractor,
  GetRecentSearchesInteractor,
  GetSearchSuggestionsInteractor,
  GetYoutubeChatOptionInteractor,
  JoinRoomByCodeInteractor,
  LoadCachedChatHistoryInteractor,
  RemoveRecentSearchInteractor,
  ReorderSongQueueInteractor,
  SearchMediaInteractor,
  SendChatMessageInteractor,
  SetYoutubeChatOptionInteractor,
  ShareInviteCodeInteractor,
  SyncPlayStateInteractor,
} from "./src/application-business-rules/interactors";
import { RoomController } from "./src/interface-adapters/controllers/room.controller";
import { RoomPresenter } from "./src/interface-adapters/presenters/room.presenter";
import { ApiClient, resolveApiBaseUrl } from "./src/frameworks-and-drivers/network/api-client";
import { SocketManager } from "./src/frameworks-and-drivers/network/socket-manager";
import {
  ApiAuthRepository,
  ApiChatRepository,
  ApiMediaRepository,
  ApiRoomSyncRepository,
  ApiSongQueueRepository,
} from "./src/frameworks-and-drivers/repositories/api";
import { SqliteSearchHistoryRepository } from "./src/frameworks-and-drivers/repositories/local/search-history.repository.sqlite";
import { MainTabNavigator } from "./src/frameworks-and-drivers/ui/navigation/MainTabNavigator";
import { RoomScreen } from "./src/frameworks-and-drivers/ui/screens/RoomScreen";
import {
  MockAuthRepository,
  MockChatRepository,
  MockMediaRepository,
  MockRoomSyncRepository,
  MockSongQueueRepository,
} from "@frameworks/repositories/mock";

const USE_MOCK_REPOSITORIES = process.env.EXPO_PUBLIC_USE_MOCKS !== "false";
const API_BASE_URL = resolveApiBaseUrl(process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4000");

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

  const { controller, presenter } = useMemo(() => {
    const { authRepo, mediaRepo, roomRepo, queueRepo, chatRepo } = (() => {
      if (USE_MOCK_REPOSITORIES) {
        return {
          authRepo: new MockAuthRepository(),
          mediaRepo: new MockMediaRepository(),
          roomRepo: new MockRoomSyncRepository(),
          queueRepo: new MockSongQueueRepository(),
          chatRepo: new MockChatRepository(),
        };
      }
      const api = new ApiClient(API_BASE_URL);
      const socket = new SocketManager(API_BASE_URL);
      return {
        authRepo: new ApiAuthRepository(api),
        mediaRepo: new ApiMediaRepository(api),
        roomRepo: new ApiRoomSyncRepository(api, socket),
        queueRepo: new ApiSongQueueRepository(socket),
        chatRepo: new ApiChatRepository(api, socket),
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
      addSongToQueue: new AddSongToQueueInteractor(queueRepo),
      reorderQueue: new ReorderSongQueueInteractor(queueRepo),
      sendChatMessage: new SendChatMessageInteractor(chatRepo),
      loadChatHistory: new LoadCachedChatHistoryInteractor(chatRepo),
      changeRoomType: new ChangeRoomTypeInteractor(roomRepo),
      getYoutubeChatOption: new GetYoutubeChatOptionInteractor(authRepo),
      setYoutubeChatOption: new SetYoutubeChatOptionInteractor(authRepo),
    });

    return { controller: ctrl, presenter: new RoomPresenter() };
  }, []);

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={styles.root}
        edges={activeSession ? ["top", "right", "bottom", "left"] : ["top", "right", "left"]}
      >
        <StatusBar barStyle="light-content" />
        {activeSession ? (
          <RoomScreen
            viewModel={presenter.presentRoom(activeSession, "CONNECTED")}
            onTogglePlayPause={() => {
              void controller.togglePlayPause(
                activeSession.groupId,
                !activeSession.isPlaying,
                activeSession.playbackPositionMs,
              );
            }}
            onSwitchMode={() => {
              const nextMode = activeSession.mode === "MUSIC" ? "YOUTUBE" : "MUSIC";
              void controller.switchMode(activeSession.groupId, nextMode);
            }}
            onShareInviteCode={() => {
              void controller.shareCode(activeSession.inviteCode);
            }}
            onRetrySync={() => {
              void controller.joinRoom(activeSession.inviteCode).then(setActiveSession);
            }}
            onLeaveRoom={() => setActiveSession(null)}
          />
        ) : (
          <NavigationContainer theme={APP_THEME}>
            <MainTabNavigator controller={controller} onEnteredRoom={setActiveSession} />
          </NavigationContainer>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B0B12",
  },
});
