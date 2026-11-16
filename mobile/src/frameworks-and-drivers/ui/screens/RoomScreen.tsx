import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RoomViewModel } from '@interface/presenters/RoomPresenter';

/**
 * Layer 4 (Frameworks & Drivers): Synchronized Room screen supporting Music split-view,
 * YouTube Watch Party, and Loading/Empty/Error secondary states.
 */

export interface RoomScreenProps {
  viewModel: RoomViewModel;
  onTogglePlayPause: () => void;
  onSwitchMode: () => void;
  onShareInviteCode: () => void;
  onRetrySync: () => void;
  onLeaveRoom: () => void;
}

export function RoomScreen({
  viewModel,
  onTogglePlayPause,
  onSwitchMode,
  onShareInviteCode,
  onRetrySync,
  onLeaveRoom,
}: RoomScreenProps): React.JSX.Element {
  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.liveBadge}>LIVE SYNC</Text>
          <Text style={styles.inviteText}>Invite Code: {viewModel.inviteCode}</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable style={styles.pillButton} onPress={onShareInviteCode}>
            <Text style={styles.pillText}>Share</Text>
          </Pressable>
          <Pressable style={styles.pillButton} onPress={onSwitchMode}>
            <Text style={styles.pillText}>
              {viewModel.mode === 'MUSIC' ? 'Switch to YouTube' : 'Switch to Music'}
            </Text>
          </Pressable>
          <Pressable style={styles.pillButton} onPress={onLeaveRoom}>
            <Text style={styles.pillText}>Leave</Text>
          </Pressable>
        </View>
      </View>

      {viewModel.statusBannerText ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{viewModel.statusBannerText}</Text>
          {viewModel.isConnectionLost ? (
            <Pressable style={styles.retryButton} onPress={onRetrySync}>
              <Text style={styles.retryText}>Retry Sync</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <View style={styles.playerBox}>
        <Text style={styles.playerTitle}>{viewModel.playerTitle}</Text>
        {viewModel.isEmptyRoom ? (
          <Text style={styles.emptySubtitle}>
            What should we play? Pick a Song or Video to Chill Together.
          </Text>
        ) : (
          <Pressable style={styles.playButton} onPress={onTogglePlayPause}>
            <Text style={styles.playButtonText}>Play / Pause</Text>
          </Pressable>
        )}
      </View>

      {viewModel.showSongQueue ? (
        <View style={styles.panel}>
          <Text style={styles.panelTitle}>UP NEXT (Shared Queue)</Text>
          <Text style={styles.panelHint}>Add or drag-and-drop songs in Music mode.</Text>
        </View>
      ) : null}

      <View style={styles.chatPanel}>
        <Text style={styles.panelTitle}>Room Chat</Text>
        <Text style={styles.panelHint}>Real-time messages appear here.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F0F14',
    padding: 16,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  liveBadge: {
    color: '#A78BFA',
    fontSize: 11,
    fontWeight: '700',
  },
  inviteText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  pillButton: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#252536',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  banner: {
    backgroundColor: '#3B2F12',
    borderRadius: 10,
    padding: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  bannerText: {
    flex: 1,
    color: '#FDE68A',
    fontSize: 13,
  },
  retryButton: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#F59E0B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryText: {
    color: '#111827',
    fontWeight: '700',
    fontSize: 12,
  },
  playerBox: {
    backgroundColor: '#1A1A24',
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  playerTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySubtitle: {
    color: '#A1A1B5',
    fontSize: 13,
    textAlign: 'center',
  },
  playButton: {
    minWidth: 120,
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 10,
    backgroundColor: '#7C3AED',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  panel: {
    backgroundColor: '#161620',
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  chatPanel: {
    flex: 1,
    backgroundColor: '#161620',
    borderRadius: 12,
    padding: 14,
    gap: 4,
  },
  panelTitle: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  panelHint: {
    color: '#8B8B9E',
    fontSize: 13,
  },
});
