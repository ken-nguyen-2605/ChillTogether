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
  if (!['PLAY', 'PAUSE', 'SEEK'].includes(action) || targetPositionMs < 0) {
    throw new DomainError(
      400,
      'INVALID_ACTION',
      'Unsupported playback action or negative target position.',
    );
  }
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
