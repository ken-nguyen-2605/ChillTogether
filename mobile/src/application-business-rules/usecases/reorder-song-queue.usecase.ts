import type { QueueItem, RoomSession } from "@enterprise/entities";
import { UseCase } from "./usecase";

export interface ReorderSongQueueInput {
  session: RoomSession;
  currentQueue?: QueueItem[];
  fromIndex: number;
  toIndex: number;
  onOptimisticUpdate?: (optimisticQueue: QueueItem[]) => void;
  onRollback?: (previousQueue: QueueItem[]) => void;
}

/** UC-08: Reorder songs in the collaborative Music queue via drag-and-drop. */
export type ReorderSongQueueUseCase = UseCase<ReorderSongQueueInput, QueueItem[]>;
