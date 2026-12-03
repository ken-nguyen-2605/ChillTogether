import { MediaItem, RoomSession, type RoomMode } from "@enterprise/entities";
import type {
  InviteShareOutcome,
  IRoomSyncRepository,
  PlaybackControlInput,
  RealtimeConnectionState,
  RoomPlaybackStateEvent,
  ShareInviteCodePayload,
  TrackChangeInput,
} from "@application/repositories";
import {
  copyTextToNativeClipboard,
  openNativeInviteShareSheet,
} from "../../platform/invite-share.driver";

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
  private readonly sessionsByGroupId = new Map<string, RoomSession>();
  private readonly playbackListeners = new Map<
    string,
    Set<(event: RoomPlaybackStateEvent) => void>
  >();
  private readonly connectionListeners = new Set<(state: RealtimeConnectionState) => void>();
  private connectionState: RealtimeConnectionState = "CONNECTED";

  constructor(private readonly guestId = "guest_mock_local") {
    const demoSession = new RoomSession({
      sessionId: "sess_demo_chill1",
      groupId: "grp_demo_chill1",
      inviteCode: "CHILL1",
      hostUserId: "guest_mock_host",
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
      activeParticipantCount: 1,
    });
    this.sessionsByCode.set(demoSession.inviteCode, demoSession);
    this.sessionsByGroupId.set(demoSession.groupId, demoSession);
  }

  async createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession> {
    let inviteCode = generateMockInviteCode();
    while (this.sessionsByCode.has(inviteCode)) {
      inviteCode = generateMockInviteCode();
    }
    const session = new RoomSession({
      sessionId: `sess_${Date.now()}`,
      groupId,
      inviteCode,
      hostUserId: this.guestId,
      mode: media.type === "YOUTUBE" ? "YOUTUBE" : "MUSIC",
      currentMedia: media,
      isPlaying: true,
      playbackPositionMs: 0,
      serverTimestampMs: Date.now(),
      activeParticipantCount: 1,
    });
    this.sessionsByCode.set(inviteCode, session);
    this.sessionsByGroupId.set(groupId, session);
    return session;
  }

  async joinRoomByInviteCode(inviteCode: string): Promise<RoomSession> {
    const normalized = inviteCode.trim().toUpperCase();
    const existing = this.sessionsByCode.get(normalized);
    if (!existing || !existing.isAlive()) {
      throw new Error("Room not found or session ended.");
    }
    const nowMs = Date.now();
    const projected = existing.withPlaybackState({
      isPlaying: existing.isPlaying,
      playbackPositionMs: existing.getExpectedPositionMs(nowMs),
      serverTimestampMs: nowMs,
      activeParticipantCount: existing.activeParticipantCount + 1,
    });
    this.sessionsByCode.set(normalized, projected);
    this.sessionsByGroupId.set(projected.groupId, projected);
    return projected;
  }

  async emitPlaybackControl(input: PlaybackControlInput): Promise<void> {
    const nowMs = Date.now();
    const existing = this.sessionsByGroupId.get(input.groupId);
    const nextIsPlaying =
      input.action === "PLAY"
        ? true
        : input.action === "PAUSE"
          ? false
          : (existing?.isPlaying ?? false);

    if (existing) {
      const updated = existing.withPlaybackState({
        isPlaying: nextIsPlaying,
        playbackPositionMs: input.targetPositionMs,
        serverTimestampMs: nowMs,
      });
      this.sessionsByGroupId.set(input.groupId, updated);
      this.sessionsByCode.set(updated.inviteCode, updated);
    }

    const event: RoomPlaybackStateEvent = {
      groupId: input.groupId,
      triggeredBy: existing?.hostUserId ?? "user_mock_1",
      action: input.action,
      isPlaying: nextIsPlaying,
      playbackPositionMs: input.targetPositionMs,
      serverTimestampMs: nowMs,
      activeParticipantCount: existing?.activeParticipantCount ?? 1,
    };

    const listeners = this.playbackListeners.get(input.groupId);
    if (listeners) {
      for (const listener of listeners) {
        listener(event);
      }
    }
  }

  async measureClockOffsetMs(): Promise<number> {
    return 0;
  }

  async changeTrack(input: TrackChangeInput): Promise<void> {
    const existing = this.sessionsByGroupId.get(input.groupId);
    if (!existing) {
      return;
    }
    const nowMs = Date.now();
    const event: RoomPlaybackStateEvent = {
      groupId: input.groupId,
      triggeredBy: existing.hostUserId,
      action: "PLAY",
      isPlaying: true,
      playbackPositionMs: 0,
      serverTimestampMs: nowMs,
      activeParticipantCount: existing.activeParticipantCount,
      mode: existing.mode,
      currentMedia: existing.currentMedia,
    };
    const updated = existing.withPlaybackState(event);
    this.sessionsByGroupId.set(input.groupId, updated);
    this.sessionsByCode.set(updated.inviteCode, updated);
    for (const listener of this.playbackListeners.get(input.groupId) ?? []) {
      listener(event);
    }
  }

  async requestRoomSync(groupId: string): Promise<RoomPlaybackStateEvent | null> {
    const existing = this.sessionsByGroupId.get(groupId);
    if (!existing) {
      return null;
    }
    const nowMs = Date.now();
    return {
      groupId: existing.groupId,
      triggeredBy: existing.hostUserId,
      action: existing.isPlaying ? "PLAY" : "PAUSE",
      isPlaying: existing.isPlaying,
      playbackPositionMs: existing.getExpectedPositionMs(nowMs),
      serverTimestampMs: nowMs,
      activeParticipantCount: existing.activeParticipantCount,
      mode: existing.mode,
      currentMedia: existing.currentMedia,
    };
  }

  subscribePlaybackState(
    groupId: string,
    listener: (event: RoomPlaybackStateEvent) => void,
  ): () => void {
    let set = this.playbackListeners.get(groupId);
    if (!set) {
      set = new Set();
      this.playbackListeners.set(groupId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.playbackListeners.delete(groupId);
      }
    };
  }

  subscribeConnectionState(listener: (state: RealtimeConnectionState) => void): () => void {
    this.connectionListeners.add(listener);
    listener(this.connectionState);
    return () => {
      this.connectionListeners.delete(listener);
    };
  }

  subscribeParticipantCount(_groupId: string, _listener: (count: number) => void): () => void {
    return () => {};
  }

  leaveRoom(groupId: string): void {
    const existing = this.sessionsByGroupId.get(groupId);
    if (!existing) {
      return;
    }
    const remaining = existing.activeParticipantCount - 1;
    if (remaining <= 0) {
      this.sessionsByGroupId.delete(groupId);
      this.sessionsByCode.delete(existing.inviteCode);
      return;
    }
    const updated = existing.withParticipantCount(remaining);
    this.sessionsByGroupId.set(groupId, updated);
    this.sessionsByCode.set(updated.inviteCode, updated);
  }

  async switchRoomMode(groupId: string, targetMode: RoomMode): Promise<void> {
    const existing = this.sessionsByGroupId.get(groupId);
    if (!existing) {
      throw new Error("Room not found or session ended.");
    }
    if (existing.mode === targetMode) {
      return;
    }
    const event: RoomPlaybackStateEvent = {
      groupId,
      mode: targetMode,
      currentMedia: null,
      triggeredBy: existing.hostUserId,
      action: "PAUSE",
      isPlaying: false,
      playbackPositionMs: 0,
      serverTimestampMs: Date.now(),
    };
    const updated = existing.withPlaybackState(event);
    this.sessionsByGroupId.set(groupId, updated);
    this.sessionsByCode.set(updated.inviteCode, updated);
    for (const listener of this.playbackListeners.get(groupId) ?? []) {
      listener(event);
    }
  }

  async copyInviteCodeToClipboard(inviteCode: string): Promise<boolean> {
    return copyTextToNativeClipboard(inviteCode);
  }

  async shareInviteCode(payload: ShareInviteCodePayload): Promise<InviteShareOutcome> {
    return openNativeInviteShareSheet(payload);
  }
}
