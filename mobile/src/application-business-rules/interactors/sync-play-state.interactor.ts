import type { IRoomSyncRepository } from "../repositories";
import { SyncPlayStateUseCase, type SyncPlayStateInput } from "../usecases/sync-play-state.usecase";

const SEEK_THROTTLE_MS = 120;

interface SeekWaiter {
  resolve: () => void;
  reject: (err: unknown) => void;
}

interface PendingSeekEntry {
  timer: ReturnType<typeof setTimeout>;
  latestInput: SyncPlayStateInput;
  resolvers: SeekWaiter[];
}

/**
 * UC-06 Interactor: Broadcasts PLAY, PAUSE, and SEEK events within <= 500 ms drift.
 * Coalesces rapid SEEK bursts (e.g., scrubber dragging) while letting PLAY/PAUSE fire immediately.
 */
export class SyncPlayStateInteractor implements SyncPlayStateUseCase {
  private readonly lastSeekSentAtByGroup = new Map<string, number>();
  private readonly pendingSeekByGroup = new Map<string, PendingSeekEntry>();

  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: SyncPlayStateInput): Promise<void> {
    if (!Number.isFinite(input.targetPositionMs) || input.targetPositionMs < 0) {
      throw new Error("Target playback position must be non-negative.");
    }

    const normalized: SyncPlayStateInput = {
      groupId: input.groupId,
      action: input.action,
      targetPositionMs: Math.max(0, Math.round(input.targetPositionMs)),
    };

    if (normalized.action !== "SEEK") {
      this.cancelPendingSeek(normalized.groupId);
      await this.roomRepo.emitPlaybackControl(normalized);
      return;
    }

    const now = Date.now();
    const lastSentAt = this.lastSeekSentAtByGroup.get(normalized.groupId) ?? 0;
    const elapsed = now - lastSentAt;

    if (elapsed >= SEEK_THROTTLE_MS && !this.pendingSeekByGroup.has(normalized.groupId)) {
      this.lastSeekSentAtByGroup.set(normalized.groupId, now);
      await this.roomRepo.emitPlaybackControl(normalized);
      return;
    }

    const waitMs = Math.max(20, SEEK_THROTTLE_MS - elapsed);
    return new Promise<void>((resolve, reject) => {
      const existing = this.pendingSeekByGroup.get(normalized.groupId);
      if (existing) {
        existing.latestInput = normalized;
        existing.resolvers.push({ resolve, reject });
        return;
      }

      const entry: PendingSeekEntry = {
        latestInput: normalized,
        resolvers: [{ resolve, reject }],
        timer: setTimeout(() => {
          this.pendingSeekByGroup.delete(normalized.groupId);
          this.lastSeekSentAtByGroup.set(normalized.groupId, Date.now());
          void this.roomRepo
            .emitPlaybackControl(entry.latestInput)
            .then(() => {
              for (const waiter of entry.resolvers) {
                waiter.resolve();
              }
            })
            .catch((err) => {
              for (const waiter of entry.resolvers) {
                waiter.reject(err);
              }
            });
        }, waitMs),
      };

      this.pendingSeekByGroup.set(normalized.groupId, entry);
    });
  }

  private cancelPendingSeek(groupId: string): void {
    const pending = this.pendingSeekByGroup.get(groupId);
    if (!pending) {
      return;
    }
    clearTimeout(pending.timer);
    this.pendingSeekByGroup.delete(groupId);
    for (const waiter of pending.resolvers) {
      waiter.resolve();
    }
  }
}
