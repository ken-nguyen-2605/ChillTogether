import { QueueItem, type MediaItem } from "@enterprise/entities";
import type { ISongQueueRepository } from "@application/repositories";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of ISongQueueRepository
 * managing a collaborative zero-based song queue with live subscriber notifications.
 */
export class MockSongQueueRepository implements ISongQueueRepository {
  private readonly queuesByGroup = new Map<string, QueueItem[]>();
  private readonly listenersByGroup = new Map<string, Set<(queue: QueueItem[]) => void>>();

  constructor() {
    this.queuesByGroup.set("grp_demo_chill1", [
      new QueueItem({
        id: "q_demo_1",
        groupId: "grp_demo_chill1",
        mediaId: "song_mock_1",
        title: "Midnight Rain & Lo-Fi",
        requesterId: "user_mock_host",
        position: 0,
      }),
      new QueueItem({
        id: "q_demo_2",
        groupId: "grp_demo_chill1",
        mediaId: "song_mock_2",
        title: "Neon Skyline Synthwave",
        requesterId: "user_mock_1",
        position: 1,
      }),
      new QueueItem({
        id: "q_demo_3",
        groupId: "grp_demo_chill1",
        mediaId: "song_mock_3",
        title: "Coffee Shop Acoustic",
        requesterId: "user_mock_host",
        position: 2,
      }),
    ]);
  }

  async getQueue(groupId: string): Promise<QueueItem[]> {
    return this.queuesByGroup.get(groupId) ?? [];
  }

  clearCachedQueue(groupId: string): void {
    this.queuesByGroup.delete(groupId);
    this.notify(groupId, []);
  }

  async addSongToQueue(
    groupId: string,
    media: MediaItem,
    requesterId?: string,
  ): Promise<QueueItem[]> {
    if (!media.supportsQueue()) {
      throw new Error("Only songs can be added to the shared Music queue.");
    }
    const current = this.queuesByGroup.get(groupId) ?? [];
    const updated = QueueItem.append(current, {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      groupId,
      mediaId: media.id,
      title: media.title,
      requesterId: requesterId ?? "user_mock_1",
    });
    this.queuesByGroup.set(groupId, updated);
    this.notify(groupId, updated);
    return updated;
  }

  async reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    const current = this.queuesByGroup.get(groupId) ?? [];
    const reindexed = QueueItem.reorder(current, fromIndex, toIndex);
    this.queuesByGroup.set(groupId, reindexed);
    this.notify(groupId, reindexed);
    return reindexed;
  }

  subscribeQueueUpdates(groupId: string, listener: (queue: QueueItem[]) => void): () => void {
    let set = this.listenersByGroup.get(groupId);
    if (!set) {
      set = new Set();
      this.listenersByGroup.set(groupId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.listenersByGroup.delete(groupId);
      }
    };
  }

  private notify(groupId: string, queue: QueueItem[]): void {
    const set = this.listenersByGroup.get(groupId);
    if (!set) {
      return;
    }
    for (const listener of set) {
      listener(queue);
    }
  }
}
