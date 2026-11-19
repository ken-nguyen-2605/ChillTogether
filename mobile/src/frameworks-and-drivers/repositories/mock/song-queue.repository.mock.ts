import { QueueItem } from '@enterprise/entities';
import type { ISongQueueRepository } from '@application/repositories';

/**
 * Layer 4 (Frameworks & Drivers): In-memory mock implementation of ISongQueueRepository
 * managing a collaborative zero-based song queue.
 */
export class MockSongQueueRepository implements ISongQueueRepository {
  private readonly queuesByGroup = new Map<string, QueueItem[]>();

  async addSongToQueue(groupId: string, mediaId: string): Promise<QueueItem[]> {
    const current = this.getOrSeedQueue(groupId);
    const nextItem = new QueueItem({
      id: `q_${Date.now()}`,
      groupId,
      mediaId,
      title: `Queued Track (${mediaId})`,
      requesterId: 'user_mock_1',
      position: current.length,
    });
    const updated = [...current, nextItem];
    this.queuesByGroup.set(groupId, updated);
    return updated;
  }

  async reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    const current = [...this.getOrSeedQueue(groupId)];
    if (
      fromIndex < 0 ||
      fromIndex >= current.length ||
      toIndex < 0 ||
      toIndex >= current.length
    ) {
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
    return reindexed;
  }

  private getOrSeedQueue(groupId: string): QueueItem[] {
    const existing = this.queuesByGroup.get(groupId);
    if (existing) {
      return existing;
    }
    const seeded = [
      new QueueItem({
        id: 'q_seed_1',
        groupId,
        mediaId: 'song_2',
        title: 'City Pop Sunset Drive',
        requesterId: 'user_mock_1',
        position: 0,
      }),
      new QueueItem({
        id: 'q_seed_2',
        groupId,
        mediaId: 'song_3',
        title: 'Acoustic Rainy Cafe',
        requesterId: 'user_mock_2',
        position: 1,
      }),
    ];
    this.queuesByGroup.set(groupId, seeded);
    return seeded;
  }
}
