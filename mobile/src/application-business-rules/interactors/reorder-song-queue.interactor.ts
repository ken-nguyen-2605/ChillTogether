import { QueueItem } from "@enterprise/entities";
import type { ISongQueueRepository } from "../repositories";
import {
  ReorderSongQueueUseCase,
  type ReorderSongQueueInput,
} from "../usecases/reorder-song-queue.usecase";

/** UC-08 Interactor: Reorders songs in the shared Music queue with optimistic update and rollback. */
export class ReorderSongQueueInteractor implements ReorderSongQueueUseCase {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  async execute(input: ReorderSongQueueInput): Promise<QueueItem[]> {
    if (!input.session.supportsQueue()) {
      throw new Error("Queue reordering is only supported in Music mode.");
    }
    if (
      !Number.isInteger(input.fromIndex) ||
      !Number.isInteger(input.toIndex) ||
      input.fromIndex < 0 ||
      input.toIndex < 0
    ) {
      throw new Error("Queue indices must be non-negative integers.");
    }

    const previousQueue = input.currentQueue ? QueueItem.normalizeOrder(input.currentQueue) : null;
    if (previousQueue) {
      if (input.fromIndex === input.toIndex) {
        return previousQueue;
      }
      const optimisticQueue = QueueItem.reorder(previousQueue, input.fromIndex, input.toIndex);
      input.onOptimisticUpdate?.(optimisticQueue);
    }

    try {
      const authoritativeQueue = await this.queueRepo.reorderQueue(
        input.session.groupId,
        input.fromIndex,
        input.toIndex,
      );
      return QueueItem.normalizeOrder(authoritativeQueue);
    } catch (err) {
      if (previousQueue) {
        input.onRollback?.(previousQueue);
      }
      throw err;
    }
  }
}
