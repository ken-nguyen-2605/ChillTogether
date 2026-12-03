import type { MediaItem, RoomMode, RoomSession } from "@enterprise/entities";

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
  mode?: RoomMode;
  currentMedia?: MediaItem | null;
}

export type RealtimeConnectionState = "SYNCING" | "CONNECTED" | "CONNECTION_LOST";

export type InviteShareOutcome = "SHARED" | "DISMISSED" | "COPIED_ONLY";

export interface ShareInviteCodePayload {
  inviteCode: string;
  title: string;
  message: string;
}

export type TrackChangeDirection = "NEXT" | "PREV";

export interface TrackChangeInput {
  groupId: string;
  direction: TrackChangeDirection;
  expectedMediaId?: string;
}

export interface IRoomSyncRepository {
  createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession>;
  joinRoomByInviteCode(inviteCode: string): Promise<RoomSession>;
  emitPlaybackControl(input: PlaybackControlInput): Promise<void>;
  changeTrack?(input: TrackChangeInput): Promise<void>;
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
  copyInviteCodeToClipboard(inviteCode: string): Promise<boolean>;
  shareInviteCode(payload: ShareInviteCodePayload): Promise<InviteShareOutcome>;
}
