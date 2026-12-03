import type { MediaItem, QueueItem } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Shared song queue repository contract.
 */

export interface ISongQueueRepository {
  getQueue(groupId: string): Promise<QueueItem[]>;
  clearCachedQueue(groupId: string): void;
  addSongToQueue(groupId: string, media: MediaItem, requesterId?: string): Promise<QueueItem[]>;
  reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]>;
  subscribeQueueUpdates(groupId: string, listener: (queue: QueueItem[]) => void): () => void;
}
