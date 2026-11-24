import type { MediaItem } from "./media-item.entity";

/**
 * Layer 1 (Enterprise Business Rules): RoomSession invariants covering
 * 6-character alphanumeric invite codes, room mode, persistence, and sync drift bounds.
 */

export type RoomMode = "MUSIC" | "YOUTUBE";

export const INVITE_CODE_PATTERN = /^[A-Z0-9]{6}$/;
export const MAX_SYNC_DRIFT_MS = 500;
export const DRIFT_CORRECTION_THRESHOLD_MS = 300;

export interface RoomSessionProps {
  sessionId: string;
  groupId: string;
  inviteCode: string;
  hostUserId: string;
  mode: RoomMode;
  currentMedia: MediaItem | null;
  isPlaying: boolean;
  playbackPositionMs: number;
  serverTimestampMs: number;
  activeParticipantCount: number;
}

export class RoomSession {
  public readonly sessionId: string;
  public readonly groupId: string;
  public readonly inviteCode: string;
  public readonly hostUserId: string;
  public readonly mode: RoomMode;
  public readonly currentMedia: MediaItem | null;
  public readonly isPlaying: boolean;
  public readonly playbackPositionMs: number;
  public readonly serverTimestampMs: number;
  public readonly activeParticipantCount: number;

  constructor(props: RoomSessionProps) {
    const normalizedCode = props.inviteCode.trim().toUpperCase();
    if (!INVITE_CODE_PATTERN.test(normalizedCode)) {
      throw new Error("Room inviteCode must be a 6-character alphanumeric string.");
    }
    if (props.playbackPositionMs < 0) {
      throw new Error("playbackPositionMs must be non-negative.");
    }
    this.sessionId = props.sessionId;
    this.groupId = props.groupId;
    this.inviteCode = normalizedCode;
    this.hostUserId = props.hostUserId;
    this.mode = props.mode;
    this.currentMedia = props.currentMedia;
    this.isPlaying = props.isPlaying;
    this.playbackPositionMs = props.playbackPositionMs;
    this.serverTimestampMs = props.serverTimestampMs;
    this.activeParticipantCount = Math.max(1, props.activeParticipantCount);
  }

  /** A room remains open as long as at least one participant stays connected (FR-03). */
  public isAlive(): boolean {
    return this.activeParticipantCount >= 1;
  }

  /** Determines whether local playback drift exceeds the synchronization threshold. */
  public needsDriftCorrection(localPositionMs: number, clockOffsetMs = 0): boolean {
    const elapsedMs = this.isPlaying
      ? Math.max(0, Date.now() + clockOffsetMs - this.serverTimestampMs)
      : 0;
    const expectedPositionMs = this.playbackPositionMs + elapsedMs;
    return Math.abs(expectedPositionMs - localPositionMs) > DRIFT_CORRECTION_THRESHOLD_MS;
  }
}
