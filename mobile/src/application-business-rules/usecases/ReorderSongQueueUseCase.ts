import type { QueueItem, RoomSession } from '@enterprise/entities';
import { UseCase } from './UseCase';

export interface ReorderSongQueueInput {
  session: RoomSession;
  fromIndex: number;
  toIndex: number;
}

/** UC-08: Reorder songs in the collaborative Music queue via drag-and-drop. */
export interface ReorderSongQueueUseCase
  extends UseCase<ReorderSongQueueInput, QueueItem[]> {}
