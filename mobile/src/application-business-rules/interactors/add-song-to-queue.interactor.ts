import { QueueItem } from "@enterprise/entities";
import type { ISongQueueRepository } from "../repositories";
import {
  AddSongToQueueUseCase,
  type AddSongToQueueInput,
} from "../usecases/add-song-to-queue.usecase";

/**
 * UC-07 Interactor: Enforces Music-mode and `MediaItem.supportsQueue()` invariants,
 * appends the song to the collaborative Music queue, and returns the ordered queue (< 400 ms).
 */
export class AddSongToQueueInteractor implements AddSongToQueueUseCase {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  async execute(input: AddSongToQueueInput): Promise<QueueItem[]> {
    if (!input.session.supportsQueue()) {
      throw new Error("Shared queue is only available in Music mode.");
    }
    if (!input.media.supportsQueue()) {
      throw new Error("Only songs can be added to the shared Music queue.");
    }
    const updated = await this.queueRepo.addSongToQueue(
      input.session.groupId,
      input.media,
      input.requesterId ?? input.session.hostUserId,
    );
    return QueueItem.normalizeOrder(updated);
  }
}
