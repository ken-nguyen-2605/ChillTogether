import { QueueItem } from "@enterprise/entities";
import type { ISongQueueRepository } from "../repositories";
import {
  AddSongToQueueUseCase,
  type AddSongToQueueInput,
} from "../usecases/add-song-to-queue.usecase";

/**
 * UC-07 Interactor: Enforces that the media matches the room mode (`RoomSession.canQueue`),
 * appends it to the collaborative room queue, and returns the ordered queue (< 400 ms).
 */
export class AddSongToQueueInteractor implements AddSongToQueueUseCase {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  async execute(input: AddSongToQueueInput): Promise<QueueItem[]> {
    if (!input.session.canQueue(input.media)) {
      throw new Error(
        input.session.mode === "MUSIC"
          ? "Only songs can be added in a Music room."
          : "Only YouTube videos can be added in a Watch Party.",
      );
    }
    const updated = await this.queueRepo.addSongToQueue(
      input.session.groupId,
      input.media,
      input.requesterId ?? input.session.hostUserId,
    );
    return QueueItem.normalizeOrder(updated);
  }
}
