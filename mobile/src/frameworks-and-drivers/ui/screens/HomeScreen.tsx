import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { MediaItem, RoomSession } from '@enterprise/entities';
import type { MediaDiscoveryResult } from '@application/repositories/interfaces';
import type { RoomController } from '@interface/controllers/RoomController';

/**
 * Layer 4 (Frameworks & Drivers): Home / Feed screen supporting unified media search
 * (Top Result Hero Card + Songs & YouTube carousels) and joining by 6-char invite code.
 */

export interface HomeScreenProps {
  controller: RoomController;
  onEnteredRoom: (session: RoomSession) => void;
}

export function HomeScreen({ controller, onEnteredRoom }: HomeScreenProps): React.JSX.Element {
  const [searchQuery, setSearchQuery] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [catalog, setCatalog] = useState<MediaDiscoveryResult | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function handleSearch(): Promise<void> {
    try {
      const results = await controller.searchCatalog(searchQuery);
      setCatalog(results);
      setStatusMessage(null);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to search media catalog.');
    }
  }

  async function handlePlayAndCreateRoom(media: MediaItem): Promise<void> {
    try {
      const groupId = `grp_${Date.now()}`;
      const session = await controller.playMediaAndCreateRoom(groupId, media);
      onEnteredRoom(session);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to start room.');
    }
  }

  async function handleJoinByCode(): Promise<void> {
    try {
      const session = await controller.joinRoom(inviteCode);
      onEnteredRoom(session);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Room not found or session ended.');
    }
  }

  function renderCarousel(title: string, items: MediaItem[]): React.JSX.Element {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              style={styles.carouselCard}
              onPress={() => {
                void handlePlayAndCreateRoom(item);
              }}
            >
              <Text style={styles.cardBadge}>{item.type}</Text>
              <Text style={styles.cardTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.cardCta}>Play & Start Room</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.brand}>ChillTogether</Text>
      <Text style={styles.subtitle}>Listen to music and watch videos in sync</Text>

      <View style={styles.row}>
        <TextInput
          style={styles.input}
          placeholder="Search songs or YouTube videos..."
          placeholderTextColor="#8B8B9E"
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        <Pressable
          style={styles.primaryButton}
          onPress={() => {
            void handleSearch();
          }}
        >
          <Text style={styles.buttonText}>Search</Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        <TextInput
          style={styles.input}
          placeholder="Enter 6-char invite code..."
          placeholderTextColor="#8B8B9E"
          autoCapitalize="characters"
          maxLength={6}
          value={inviteCode}
          onChangeText={setInviteCode}
        />
        <Pressable
          style={styles.secondaryButton}
          onPress={() => {
            void handleJoinByCode();
          }}
        >
          <Text style={styles.buttonText}>Join</Text>
        </Pressable>
      </View>

      {statusMessage ? <Text style={styles.errorText}>{statusMessage}</Text> : null}

      {catalog?.topResult ? (
        <View style={styles.heroCard}>
          <Text style={styles.heroLabel}>TOP RESULT</Text>
          <Text style={styles.heroTitle}>{catalog.topResult.title}</Text>
          <Pressable
            style={styles.primaryButton}
            onPress={() => {
              if (catalog.topResult) {
                void handlePlayAndCreateRoom(catalog.topResult);
              }
            }}
          >
            <Text style={styles.buttonText}>Play & Create Room</Text>
          </Pressable>
        </View>
      ) : null}

      {catalog ? (
        <>
          {renderCarousel('Songs', catalog.songs)}
          {renderCarousel('YouTube Videos', catalog.youtube)}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F0F14',
  },
  content: {
    padding: 20,
    gap: 16,
  },
  brand: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: 14,
    color: '#A1A1B5',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minHeight: 44,
    backgroundColor: '#1A1A24',
    color: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 14,
  },
  primaryButton: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#7C3AED',
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButton: {
    minWidth: 44,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: '#2A2A3B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  heroCard: {
    backgroundColor: '#1B172B',
    borderRadius: 14,
    padding: 16,
    gap: 10,
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#A78BFA',
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  carouselCard: {
    width: 170,
    minHeight: 110,
    backgroundColor: '#1A1A24',
    borderRadius: 12,
    padding: 12,
    marginRight: 12,
    justifyContent: 'space-between',
  },
  cardBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#A78BFA',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  cardCta: {
    fontSize: 12,
    color: '#C4B5FD',
  },
  errorText: {
    color: '#FBBF24',
    fontSize: 13,
  },
});
