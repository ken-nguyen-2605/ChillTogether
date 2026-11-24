import { MediaItem, RoomSession, type RoomMode } from "@enterprise/entities";
import type { IRoomSyncRepository, PlaybackControlInput } from "@application/repositories";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of IRoomSyncRepository
 * simulating room creation, invite code joining, playback sync, and mode switching.
 */
function generateMockInviteCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export class MockRoomSyncRepository implements IRoomSyncRepository {
  private readonly sessionsByCode = new Map<string, RoomSession>();

  async createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession> {
    let inviteCode = generateMockInviteCode();
    while (this.sessionsByCode.has(inviteCode)) {
      inviteCode = generateMockInviteCode();
    }
    const session = new RoomSession({
      sessionId: `sess_${Date.now()}`,
      groupId,
      inviteCode,
      hostUserId: "user_mock_1",
      mode: media.type === "YOUTUBE" ? "YOUTUBE" : "MUSIC",
      currentMedia: media,
      isPlaying: true,
      playbackPositionMs: 0,
      serverTimestampMs: Date.now(),
      activeParticipantCount: 1,
    });
    this.sessionsByCode.set(inviteCode, session);
    return session;
  }

  async joinRoomByInviteCode(inviteCode: string): Promise<RoomSession> {
    const normalized = inviteCode.trim().toUpperCase();
    const existing = this.sessionsByCode.get(normalized);
    if (existing) {
      return existing;
    }

    const fallback = new RoomSession({
      sessionId: `sess_${Date.now()}`,
      groupId: `grp_${normalized}`,
      inviteCode: normalized,
      hostUserId: "user_mock_host",
      mode: "MUSIC",
      currentMedia: new MediaItem({
        id: "song_mock_joined",
        title: "Lofi Midnight Study Beats",
        type: "SONG",
        streamUrl: "https://example.com/audio/lofi-midnight.mp3",
        durationMs: 198_000,
        thumbnailUrl: "https://picsum.photos/seed/lofi1/300/300",
      }),
      isPlaying: true,
      playbackPositionMs: 15_000,
      serverTimestampMs: Date.now(),
      activeParticipantCount: 2,
    });
    this.sessionsByCode.set(normalized, fallback);
    return fallback;
  }

  async emitPlaybackControl(_input: PlaybackControlInput): Promise<void> {
    // No-op in mock mode.
  }

  async switchRoomMode(_groupId: string, _targetMode: RoomMode): Promise<void> {
    // No-op in mock mode.
  }

  async copyInviteCodeToClipboard(_inviteCode: string): Promise<void> {
    // No-op in mock mode.
  }
}
