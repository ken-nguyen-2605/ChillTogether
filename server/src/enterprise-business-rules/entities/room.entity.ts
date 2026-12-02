import crypto from 'node:crypto';
import type { MediaItemDto, QueueItemDto, SessionType } from '../../types/contracts.js';
import { DomainError } from './domain-error.js';

/**
 * Layer 1 (Enterprise Business Rules): Room session and queue invariants.
 */

export interface RoomRuntimeState {
  sessionId: string;
  groupId: string;
  inviteCode: string;
  hostUserId: string;
  sessionType: SessionType;
  currentMedia: MediaItemDto | null;
  isPlaying: boolean;
  playbackPositionMs: number;
  updatedAtMs: number;
  queue: QueueItemDto[];
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

export function assertValidPlaybackControl(action: string, targetPositionMs: number): void {
  if (
    !['PLAY', 'PAUSE', 'SEEK'].includes(action) ||
    !Number.isFinite(targetPositionMs) ||
    targetPositionMs < 0
  ) {
    throw new DomainError(
      400,
      'INVALID_ACTION',
      'Unsupported playback action or negative target position.',
    );
  }
}

export function clampPlaybackPositionMs(room: RoomRuntimeState, positionMs: number): number {
  const safePosition = Number.isFinite(positionMs) ? Math.max(0, Math.round(positionMs)) : 0;
  const durationMs = room.currentMedia?.duration_ms ?? 0;
  return durationMs > 0 ? Math.min(safePosition, durationMs) : safePosition;
}

export function computeCurrentPlaybackPositionMs(
  room: RoomRuntimeState,
  nowMs = Date.now(),
): number {
  const basePosition = Math.max(0, room.playbackPositionMs);
  if (!room.isPlaying) {
    return clampPlaybackPositionMs(room, basePosition);
  }
  const elapsedMs = Math.max(0, nowMs - room.updatedAtMs);
  return clampPlaybackPositionMs(room, basePosition + elapsedMs);
}

export function reorderQueueItems(
  queue: QueueItemDto[],
  fromIndex: number,
  toIndex: number,
): QueueItemDto[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= queue.length ||
    toIndex >= queue.length
  ) {
    throw new DomainError(400, 'INVALID_ACTION', 'Queue reorder indices are out of bounds.');
  }

  const reordered = [...queue];
  const [moved] = reordered.splice(fromIndex, 1);
  reordered.splice(toIndex, 0, moved);
  return reordered.map((item, idx) => ({ ...item, position: idx }));
}
