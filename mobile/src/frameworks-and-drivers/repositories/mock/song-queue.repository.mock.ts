import { QueueItem, type MediaItem } from "@enterprise/entities";
import type { ISongQueueRepository } from "@application/repositories";

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of ISongQueueRepository
 * managing a collaborative zero-based song queue with live subscriber notifications.
 */
export class MockSongQueueRepository implements ISongQueueRepository {
  private readonly queuesByGroup = new Map<string, QueueItem[]>();
  private readonly listenersByGroup = new Map<string, Set<(queue: QueueItem[]) => void>>();

  async getQueue(groupId: string): Promise<QueueItem[]> {
    return this.queuesByGroup.get(groupId) ?? [];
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
    const current = [...(this.queuesByGroup.get(groupId) ?? [])];
    if (fromIndex < 0 || fromIndex >= current.length || toIndex < 0 || toIndex >= current.length) {
      return current;
    }
    const [moved] = current.splice(fromIndex, 1);
    current.splice(toIndex, 0, moved);
    const reindexed = current.map(
      (item, index) =>
        new QueueItem({
          id: item.id,
          groupId: item.groupId,
          mediaId: item.mediaId,
          title: item.title,
          requesterId: item.requesterId,
          position: index,
        }),
    );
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
