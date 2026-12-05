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

  /** Both modes keep a collaborative queue of media matching the room mode (FR-05 / UC-07). */
  public canQueue(media: MediaItem): boolean {
    return media.isPlayableIn(this.mode);
  }

  /** Projects the authoritative playback timestamp at `nowMs` adjusted for clock offset. */
  public getExpectedPositionMs(nowMs = Date.now(), clockOffsetMs = 0): number {
    const elapsedMs = this.isPlaying
      ? Math.max(0, nowMs + clockOffsetMs - this.serverTimestampMs)
      : 0;
    const projected = Math.max(0, this.playbackPositionMs + elapsedMs);
    const durationMs = this.currentMedia?.durationMs ?? 0;
    return durationMs > 0 ? Math.min(projected, durationMs) : projected;
  }

  /** Signed drift in milliseconds (`expected - local`). */
  public computeDriftMs(localPositionMs: number, nowMs = Date.now(), clockOffsetMs = 0): number {
    return this.getExpectedPositionMs(nowMs, clockOffsetMs) - localPositionMs;
  }

  /** Determines whether local playback drift exceeds the synchronization threshold (<= 500 ms SLA). */
  public needsDriftCorrection(
    localPositionMs: number,
    clockOffsetMs = 0,
    nowMs = Date.now(),
  ): boolean {
    return (
      Math.abs(this.computeDriftMs(localPositionMs, nowMs, clockOffsetMs)) >
      DRIFT_CORRECTION_THRESHOLD_MS
    );
  }

  /** Returns an immutable updated copy with fresh authoritative playback sync state. */
  public withPlaybackState(update: {
    isPlaying: boolean;
    playbackPositionMs: number;
    serverTimestampMs: number;
    activeParticipantCount?: number;
    mode?: RoomMode;
    currentMedia?: MediaItem | null;
  }): RoomSession {
    return new RoomSession({
      sessionId: this.sessionId,
      groupId: this.groupId,
      inviteCode: this.inviteCode,
      hostUserId: this.hostUserId,
      mode: update.mode ?? this.mode,
      currentMedia: update.currentMedia === undefined ? this.currentMedia : update.currentMedia,
      isPlaying: update.isPlaying,
      playbackPositionMs: Math.max(0, Math.round(update.playbackPositionMs)),
      serverTimestampMs: update.serverTimestampMs,
      activeParticipantCount: update.activeParticipantCount ?? this.activeParticipantCount,
    });
  }

  /** Returns an immutable updated copy with a new participant count. */
  public withParticipantCount(activeParticipantCount: number): RoomSession {
    return new RoomSession({
      sessionId: this.sessionId,
      groupId: this.groupId,
      inviteCode: this.inviteCode,
      hostUserId: this.hostUserId,
      mode: this.mode,
      currentMedia: this.currentMedia,
      isPlaying: this.isPlaying,
      playbackPositionMs: this.playbackPositionMs,
      serverTimestampMs: this.serverTimestampMs,
      activeParticipantCount,
    });
  }
}
