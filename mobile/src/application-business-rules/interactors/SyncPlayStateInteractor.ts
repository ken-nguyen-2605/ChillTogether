import type { IRoomSyncRepository } from '../repositories/interfaces';
import {
  SyncPlayStateUseCase,
  type SyncPlayStateInput,
} from '../usecases/SyncPlayStateUseCase';

/** UC-06 Interactor: Broadcasts play, pause, and seek events within <= 500 ms drift. */
export class SyncPlayStateInteractor implements SyncPlayStateUseCase {
  constructor(private readonly roomRepo: IRoomSyncRepository) {}

  async execute(input: SyncPlayStateInput): Promise<void> {
    // TODO(UC-06): Apply clock-offset compensation and throttle rapid seek events.
    if (input.targetPositionMs < 0) {
      throw new Error('Target playback position must be non-negative.');
    }
    await this.roomRepo.emitPlaybackControl(input);
  }
}
