import type { MediaItem, RoomMode, RoomSession } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Room synchronization repository contract and playback input.
 */

export interface PlaybackControlInput {
  groupId: string;
  action: "PLAY" | "PAUSE" | "SEEK";
  targetPositionMs: number;
}

export interface IRoomSyncRepository {
  createRoomWithMedia(groupId: string, media: MediaItem): Promise<RoomSession>;
  joinRoomByInviteCode(inviteCode: string): Promise<RoomSession>;
  emitPlaybackControl(input: PlaybackControlInput): Promise<void>;
  switchRoomMode(groupId: string, targetMode: RoomMode): Promise<void>;
  copyInviteCodeToClipboard(inviteCode: string): Promise<void>;
}
