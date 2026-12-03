import type { MediaItem, QueueItem } from "@enterprise/entities";
import type { ISongQueueRepository } from "@application/repositories";
import { mapQueueDtosToEntities, type RawQueueItemDto } from "@interface/mappers/dto-mappers";
import { SocketManager } from "../../network/socket-manager";

interface RawQueueUpdatedPayload {
  group_id: string;
  queue: RawQueueItemDto[];
  server_timestamp_ms?: number;
}

interface RawRoomJoinQueueAck {
  ok: true;
  group_id: string;
  queue?: RawQueueItemDto[];
}

interface RawModeSwitchedPayload {
  group_id: string;
  session_type: "MUSIC" | "YOUTUBE";
}

/**
 * Layer 4 (Frameworks & Drivers): API / Socket.IO implementation of ISongQueueRepository.
 */
export class ApiSongQueueRepository implements ISongQueueRepository {
  private readonly cacheByGroup = new Map<string, QueueItem[]>();

  constructor(private readonly socket: SocketManager) {}

  async getQueue(groupId: string): Promise<QueueItem[]> {
    try {
      const ack = await this.socket.emitWithAck<RawRoomJoinQueueAck>(
        "room:join",
        { group_id: groupId },
        3000,
      );
      const mapped = mapQueueDtosToEntities(groupId, ack?.queue ?? []);
      this.cacheByGroup.set(groupId, mapped);
      return mapped;
    } catch {
      return this.cacheByGroup.get(groupId) ?? [];
    }
  }

  clearCachedQueue(groupId: string): void {
    this.cacheByGroup.delete(groupId);
  }

  async addSongToQueue(
    groupId: string,
    media: MediaItem,
    requesterId?: string,
  ): Promise<QueueItem[]> {
    if (!media.supportsQueue()) {
      throw new Error("Only songs can be added to the shared Music queue.");
    }
    const resp = await this.socket.emitWithAck<{ queue: RawQueueItemDto[] }>("queue:add", {
      group_id: groupId,
      media_id: media.id,
      requester_id: requesterId ?? "usr_anonymous",
    });
    const mapped = mapQueueDtosToEntities(groupId, resp.queue ?? []);
    this.cacheByGroup.set(groupId, mapped);
    return mapped;
  }

  async reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItem[]> {
    await this.socket.ensureConnected(undefined, 1500);
    const resp = await this.socket.emitWithAck<{ queue: RawQueueItemDto[] }>(
      "queue:reorder",
      {
        group_id: groupId,
        from_index: fromIndex,
        to_index: toIndex,
      },
      2500,
    );
    const mapped = mapQueueDtosToEntities(groupId, resp.queue ?? []);
    this.cacheByGroup.set(groupId, mapped);
    return mapped;
  }

  subscribeQueueUpdates(groupId: string, listener: (queue: QueueItem[]) => void): () => void {
    const offQueueUpdated = this.socket.on<RawQueueUpdatedPayload>("queue:updated", (raw) => {
      if (raw.group_id !== groupId) {
        return;
      }
      const mapped = mapQueueDtosToEntities(groupId, raw.queue ?? []);
      this.cacheByGroup.set(groupId, mapped);
      listener(mapped);
    });

    const offModeSwitched = this.socket.on<RawModeSwitchedPayload>("room:mode_switched", (raw) => {
      if (raw.group_id !== groupId) {
        return;
      }
      this.cacheByGroup.set(groupId, []);
      listener([]);
    });

    return () => {
      offQueueUpdated();
      offModeSwitched();
    };
  }
}
