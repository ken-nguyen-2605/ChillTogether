import React, { useMemo, useState } from 'react';
import { SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import type { RoomSession } from './src/enterprise-business-rules/entities';
import {
  AddSongToQueueInteractor,
  AutoCreateRoomInteractor,
  ChangeRoomTypeInteractor,
  ChatWhilePlayingInteractor,
  ConfigureYoutubeChatOptionUseCase,
  JoinRoomByCodeInteractor,
  ReorderSongQueueInteractor,
  SearchAndPlayMediaInteractor,
  ShareInviteCodeUseCase,
  SyncPlayStateInteractor,
} from './src/application-business-rules/usecases';
import { RoomController } from './src/interface-adapters/controllers/RoomController';
import { RoomPresenter } from './src/interface-adapters/presenters/RoomPresenter';
import { ApiClient } from './src/frameworks-and-drivers/network/ApiClient';
import { SocketManager } from './src/frameworks-and-drivers/network/SocketManager';
import {
  AuthRepositoryImpl,
  ChatRepositoryImpl,
  MediaRepositoryImpl,
  RoomSyncRepositoryImpl,
  SongQueueRepositoryImpl,
} from './src/frameworks-and-drivers/repositories/RepositoryImpls';
import { HomeScreen } from './src/frameworks-and-drivers/ui/screens/HomeScreen';
import { RoomScreen } from './src/frameworks-and-drivers/ui/screens/RoomScreen';

export default function App(): React.JSX.Element {
  const [activeSession, setActiveSession] = useState<RoomSession | null>(null);

  const { controller, presenter } = useMemo(() => {
    const api = new ApiClient();
    const socket = new SocketManager();

    const authRepo = new AuthRepositoryImpl(api);
    const mediaRepo = new MediaRepositoryImpl(api);
    const roomRepo = new RoomSyncRepositoryImpl(api, socket);
    const queueRepo = new SongQueueRepositoryImpl(socket);
    const chatRepo = new ChatRepositoryImpl(api, socket);

    const autoCreateRoom = new AutoCreateRoomInteractor(roomRepo);
    const ctrl = new RoomController({
      searchAndPlay: new SearchAndPlayMediaInteractor(mediaRepo, autoCreateRoom),
      shareInviteCode: new ShareInviteCodeUseCase(roomRepo),
      joinByCode: new JoinRoomByCodeInteractor(roomRepo),
      syncPlayState: new SyncPlayStateInteractor(roomRepo),
      addSongToQueue: new AddSongToQueueInteractor(queueRepo),
      reorderQueue: new ReorderSongQueueInteractor(queueRepo),
      chatInteractor: new ChatWhilePlayingInteractor(chatRepo),
      changeRoomType: new ChangeRoomTypeInteractor(roomRepo),
      configureYoutubeChat: new ConfigureYoutubeChatOptionUseCase(authRepo),
    });

    return { controller: ctrl, presenter: new RoomPresenter() };
  }, []);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" backgroundColor="#0F0F14" />
      {activeSession ? (
        <RoomScreen
          viewModel={presenter.presentRoom(activeSession, 'CONNECTED')}
          onTogglePlayPause={() => {
            void controller.togglePlayPause(
              activeSession.groupId,
              !activeSession.isPlaying,
              activeSession.playbackPositionMs,
            );
          }}
          onSwitchMode={() => {
            const nextMode = activeSession.mode === 'MUSIC' ? 'YOUTUBE' : 'MUSIC';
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
        <HomeScreen
          controller={controller}
          onEnteredRoom={setActiveSession}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0F0F14',
  },
});
