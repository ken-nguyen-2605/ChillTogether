import './global.css';
import React, { useMemo, useState } from 'react';
import { SafeAreaView, StatusBar, StyleSheet } from 'react-native';
import type { RoomSession } from './src/enterprise-business-rules/entities';
import {
  AddSongToQueueInteractor,
  AutoCreateRoomInteractor,
  ChangeRoomTypeInteractor,
  GetYoutubeChatOptionInteractor,
  JoinRoomByCodeInteractor,
  LoadCachedChatHistoryInteractor,
  ReorderSongQueueInteractor,
  SearchMediaInteractor,
  SendChatMessageInteractor,
  SetYoutubeChatOptionInteractor,
  ShareInviteCodeInteractor,
  SyncPlayStateInteractor,
} from './src/application-business-rules/interactors';
import { RoomController } from './src/interface-adapters/controllers/room.controller';
import { RoomPresenter } from './src/interface-adapters/presenters/room.presenter';
import { ApiClient } from './src/frameworks-and-drivers/network/api-client';
import { SocketManager } from './src/frameworks-and-drivers/network/socket-manager';
import {
  ApiAuthRepository,
  ApiChatRepository,
  ApiMediaRepository,
  ApiRoomSyncRepository,
  ApiSongQueueRepository,
} from './src/frameworks-and-drivers/repositories/api';
import { HomeScreen } from './src/frameworks-and-drivers/ui/screens/HomeScreen';
import { RoomScreen } from './src/frameworks-and-drivers/ui/screens/RoomScreen';
import { MockAuthRepository, MockChatRepository, MockMediaRepository, MockRoomSyncRepository, MockSongQueueRepository } from '@frameworks/repositories/mock';

export default function App(): React.JSX.Element {
  const [activeSession, setActiveSession] = useState<RoomSession | null>(null);

  const { controller, presenter } = useMemo(() => {
    const api = new ApiClient();
    const socket = new SocketManager();

    const authRepo = new MockAuthRepository();
    const mediaRepo = new MockMediaRepository();
    const roomRepo = new MockRoomSyncRepository();
    const queueRepo = new MockSongQueueRepository();
    const chatRepo = new MockChatRepository();
    
    // const authRepo = new ApiAuthRepository(api);
    // const mediaRepo = new ApiMediaRepository(api);
    // const roomRepo = new ApiRoomSyncRepository(api, socket);
    // const queueRepo = new ApiSongQueueRepository(socket);
    // const chatRepo = new ApiChatRepository(api, socket);

    const ctrl = new RoomController({
      searchMedia: new SearchMediaInteractor(mediaRepo),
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
