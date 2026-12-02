import type { MediaItem, RoomMode, RoomSession } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Room synchronization repository contract and playback input.
 */

export interface PlaybackControlInput {
  groupId: string;
  action: "PLAY" | "PAUSE" | "SEEK";
  targetPositionMs: number;
}

export interface RoomPlaybackStateEvent {
  groupId: string;
  triggeredBy: string;
  action: "PLAY" | "PAUSE" | "SEEK";
  isPlaying: boolean;
  playbackPositionMs: number;
  serverTimestampMs: number;
  activeParticipantCount?: number;
}

export type RealtimeConnectionState = "SYNCING" | "CONNECTED" | "CONNECTION_LOST";

export interface IRoomSyncRepository {
  createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession>;
  joinRoomByInviteCode(inviteCode: string): Promise<RoomSession>;
  emitPlaybackControl(input: PlaybackControlInput): Promise<void>;
  measureClockOffsetMs(): Promise<number>;
  requestRoomSync(groupId: string, inviteCode?: string): Promise<RoomPlaybackStateEvent | null>;
  subscribePlaybackState(
    groupId: string,
    listener: (event: RoomPlaybackStateEvent) => void,
  ): () => void;
  subscribeConnectionState(listener: (state: RealtimeConnectionState) => void): () => void;
  subscribeParticipantCount(groupId: string, listener: (count: number) => void): () => void;
  leaveRoom(groupId: string): void;
  switchRoomMode(groupId: string, targetMode: RoomMode): Promise<void>;
  copyInviteCodeToClipboard(inviteCode: string): Promise<void>;
}
