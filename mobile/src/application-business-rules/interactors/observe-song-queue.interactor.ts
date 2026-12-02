import { QueueItem } from "@enterprise/entities";
import type { ISongQueueRepository } from "../repositories";
import type {
  ObserveSongQueueInput,
  ObserveSongQueueUseCase,
  SongQueueSubscription,
} from "../usecases/observe-song-queue.usecase";

/** UC-07 Interactor: Subscribes to live shared song queue updates for a Music room. */
export class ObserveSongQueueInteractor implements ObserveSongQueueUseCase {
  constructor(private readonly queueRepo: ISongQueueRepository) {}

  async execute(input: ObserveSongQueueInput): Promise<SongQueueSubscription> {
    const unsubscribe = this.queueRepo.subscribeQueueUpdates(input.groupId, (queue) => {
      input.onQueueUpdated(QueueItem.normalizeOrder(queue));
    });
    const initialQueue = QueueItem.normalizeOrder(
      await this.queueRepo.getQueue(input.groupId).catch(() => []),
    );
    return { initialQueue, unsubscribe };
  }
}
