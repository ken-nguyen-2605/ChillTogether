import type { QueueItem } from '@enterprise/entities';
import type { ISongQueueRepository } from '@application/repositories';
import { mapQueueDtoToEntity, type RawQueueItemDto } from '@interface/mappers/dto-mappers';
import { SocketManager } from '../../network/socket-manager';

/**
 * Layer 4 (Frameworks & Drivers): API / Socket.IO implementation of ISongQueueRepository.
 */
export class ApiSongQueueRepository implements ISongQueueRepository {
  constructor(private readonly socket: SocketManager) {}

  async addSongToQueue(groupId: string, mediaId: string): Promise<QueueItem[]> {
    const resp = await this.socket.emitWithAck<{ queue: RawQueueItemDto[] }>('queue:add', {
      group_id: groupId,
      media_id: mediaId,
    });
    return resp.queue.map((item) => mapQueueDtoToEntity(groupId, item));
  }

  async reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    const resp = await this.socket.emitWithAck<{ queue: RawQueueItemDto[] }>('queue:reorder', {
      group_id: groupId,
      from_index: fromIndex,
      to_index: toIndex,
    });
    return resp.queue.map((item) => mapQueueDtoToEntity(groupId, item));
  }
}
