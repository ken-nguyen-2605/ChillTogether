import type { QueueItem } from "@enterprise/entities";

/**
 * Layer 2 (Application Business Rules): Shared song queue repository contract.
 */

export interface ISongQueueRepository {
  addSongToQueue(groupId: string, mediaId: string): Promise<QueueItem[]>;
  reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]>;
}
