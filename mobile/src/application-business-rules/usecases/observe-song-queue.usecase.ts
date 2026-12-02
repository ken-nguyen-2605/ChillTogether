import type { QueueItem } from "@enterprise/entities";
import { UseCase } from "./usecase";

export interface ObserveSongQueueInput {
  groupId: string;
  onQueueUpdated: (queue: QueueItem[]) => void;
}

export interface SongQueueSubscription {
  initialQueue: QueueItem[];
  unsubscribe: () => void;
}

/** UC-07: Load initial shared queue and subscribe to live `queue:updated` room broadcasts. */
export type ObserveSongQueueUseCase = UseCase<ObserveSongQueueInput, SongQueueSubscription>;
