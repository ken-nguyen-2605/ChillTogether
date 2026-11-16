import type { QueueItem } from '@enterprise/entities';
import type { ISongQueueRepository } from '../repositories/interfaces';
import {
  ReorderSongQueueUseCase,
  type ReorderSongQueueInput,
} from '../usecases/ReorderSongQueueUseCase';

/** UC-08 Interactor: Reorders songs in the shared Music queue via drag-and-drop. */
export class ReorderSongQueueInteractor implements ReorderSongQueueUseCase {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  async execute(input: ReorderSongQueueInput): Promise<QueueItem[]> {
    // TODO(UC-08): Apply optimistic index move and roll back if server rejects reorder.
    if (input.session.mode !== 'MUSIC') {
      throw new Error('Queue reordering is only supported in Music mode.');
    }
    if (input.fromIndex < 0 || input.toIndex < 0) {
      throw new Error('Queue indices must be non-negative.');
    }
    return this.queueRepo.reorderQueue(input.session.groupId, input.fromIndex, input.toIndex);
  }
}
