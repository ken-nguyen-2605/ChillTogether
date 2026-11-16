import type { QueueItem } from '@enterprise/entities';
import type { ISongQueueRepository } from '../repositories/interfaces';
import {
  AddSongToQueueUseCase,
  type AddSongToQueueInput,
} from '../usecases/AddSongToQueueUseCase';

/** UC-07 Interactor: Appends a song to the shared Music queue (< 400 ms sync). */
export class AddSongToQueueInteractor implements AddSongToQueueUseCase {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  async execute(input: AddSongToQueueInput): Promise<QueueItem[]> {
    // TODO(UC-07): Enforce Music-mode queue invariant and apply optimistic queue append.
    if (input.session.mode !== 'MUSIC' || !input.media.supportsQueue()) {
      throw new Error('Only songs in a Music room can be added to the shared queue.');
    }
    return this.queueRepo.addSongToQueue(input.session.groupId, input.media.id);
  }
}
