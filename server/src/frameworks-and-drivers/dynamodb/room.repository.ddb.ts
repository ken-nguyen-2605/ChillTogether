import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import {
  DomainError,
  reorderQueueItems,
  type ChatMessageEntity,
  type RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type { QueueItemDto } from '../../types/contracts.js';
import type {
  IRoomRepository,
  RoomMutation,
} from '../../application-business-rules/repositories/index.js';
import { DDB_GSI1_NAME, DynamoKeys } from './key-schema.js';

/** Attempts per `updateRoom` call before giving up with ROOM_UPDATE_CONFLICT. */
export const MAX_ROOM_UPDATE_ATTEMPTS = 8;

/** Room item as read for an update: `version` is undefined for items written before versioning. */
interface VersionedRoom {
  room: RoomRuntimeState | null;
  exists: boolean;
  version: number | undefined;
}

function isConditionalCheckFailure(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { name?: unknown }).name === 'ConditionalCheckFailedException'
  );
}

/** Short random backoff so two conflicting writers don't retry in lockstep. */
function conflictBackoff(attempt: number): Promise<void> {
  const ms = Math.random() * Math.min(200, 10 * 2 ** attempt);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Layer 4 (Frameworks & Drivers): DynamoDB single-table implementation of IRoomRepository.
 *
 * Room items carry a numeric `version`. `updateRoom` reads the item (strongly consistent), applies
 * the mutation, and writes it back only if `version` is unchanged (optimistic locking). On a
 * conflict it re-reads and re-applies the mutation, so concurrent edits are never lost.
 */
export class DynamoRoomRepository implements IRoomRepository {
  constructor(
    private readonly docClient: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async findByGroupId(groupId: string): Promise<RoomRuntimeState | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: DynamoKeys.roomByGroupId(groupId),
      }),
    );
    return (res.Item?.data as RoomRuntimeState | undefined) ?? null;
  }

  async findByInviteCode(inviteCode: string): Promise<RoomRuntimeState | null> {
    const gsi = DynamoKeys.inviteCodeGsi(inviteCode);
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: DDB_GSI1_NAME,
        KeyConditionExpression: 'GSI1PK = :pk AND GSI1SK = :sk',
        ExpressionAttributeValues: {
          ':pk': gsi.GSI1PK,
          ':sk': gsi.GSI1SK,
        },
        Limit: 1,
      }),
    );
    return (res.Items?.[0]?.data as RoomRuntimeState | undefined) ?? null;
  }

  /** Unconditional write; still bumps `version` so in-flight `updateRoom` calls see the change. */
  async saveRoom(room: RoomRuntimeState): Promise<void> {
    const gsi = DynamoKeys.inviteCodeGsi(room.inviteCode);
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: DynamoKeys.roomByGroupId(room.groupId),
        UpdateExpression:
          'SET #data = :data, GSI1PK = :gsi1pk, GSI1SK = :gsi1sk, entityType = :entityType ADD #version :one',
        ExpressionAttributeNames: { '#data': 'data', '#version': 'version' },
        ExpressionAttributeValues: {
          ':data': room,
          ':gsi1pk': gsi.GSI1PK,
          ':gsi1sk': gsi.GSI1SK,
          ':entityType': 'ROOM',
          ':one': 1,
        },
      }),
    );
  }

  async updateRoom<T>(groupId: string, mutate: RoomMutation<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      const current = await this.readVersionedRoom(groupId);
      const { room, result } = await mutate(current.room);
      if (!room) {
        return result;
      }
      if (room.groupId !== groupId) {
        throw new Error(`updateRoom(${groupId}) cannot write room ${room.groupId}.`);
      }
      try {
        await this.putRoomIfUnchanged(room, current);
        return result;
      } catch (err) {
        if (!isConditionalCheckFailure(err)) {
          throw err;
        }
        if (attempt >= MAX_ROOM_UPDATE_ATTEMPTS) {
          throw new DomainError(
            409,
            'ROOM_UPDATE_CONFLICT',
            'The room was changed by someone else at the same time. Please try again.',
          );
        }
        await conflictBackoff(attempt);
      }
    }
  }

  async updateParticipantCount(
    groupId: string,
    activeParticipantCount: number,
  ): Promise<RoomRuntimeState | null> {
    if (activeParticipantCount <= 0) {
      await this.deleteRoom(groupId);
      return null;
    }
    return this.updateRoom(groupId, (existing) => {
      if (!existing) {
        return { room: null, result: null };
      }
      existing.activeParticipantCount = activeParticipantCount;
      return { room: existing, result: existing };
    });
  }

  async deleteRoom(groupId: string): Promise<void> {
    await this.docClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: DynamoKeys.roomByGroupId(groupId),
      }),
    );
  }

  async reorderQueue(groupId: string, fromIndex: number, toIndex: number): Promise<QueueItemDto[]> {
    return this.updateRoom(groupId, (existing) => {
      if (!existing) {
        throw new DomainError(404, 'ROOM_NOT_FOUND', 'Active room not found.');
      }
      existing.queue = reorderQueueItems(existing.queue, fromIndex, toIndex);
      return { room: existing, result: existing.queue };
    });
  }

  private async readVersionedRoom(groupId: string): Promise<VersionedRoom> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: DynamoKeys.roomByGroupId(groupId),
        // A stale read would only cause a needless conflict and retry, but avoid it anyway.
        ConsistentRead: true,
      }),
    );
    if (!res.Item) {
      return { room: null, exists: false, version: undefined };
    }
    const version = res.Item.version;
    return {
      room: (res.Item.data as RoomRuntimeState | undefined) ?? null,
      exists: true,
      version: typeof version === 'number' ? version : undefined,
    };
  }

  /** Writes `room` only if the item still matches what `readVersionedRoom` returned. */
  private async putRoomIfUnchanged(room: RoomRuntimeState, read: VersionedRoom): Promise<void> {
    let condition: string;
    const values: Record<string, unknown> = {};
    if (!read.exists) {
      condition = 'attribute_not_exists(PK)';
    } else if (read.version === undefined) {
      // Item from before versioning: it must still have no version.
      condition = 'attribute_exists(PK) AND attribute_not_exists(#version)';
    } else {
      condition = '#version = :expectedVersion';
      values[':expectedVersion'] = read.version;
    }
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...DynamoKeys.roomByGroupId(room.groupId),
          ...DynamoKeys.inviteCodeGsi(room.inviteCode),
          entityType: 'ROOM',
          data: room,
          version: (read.version ?? 0) + 1,
        },
        ConditionExpression: condition,
        ExpressionAttributeNames: read.exists ? { '#version': 'version' } : undefined,
        ExpressionAttributeValues: Object.keys(values).length > 0 ? values : undefined,
      }),
    );
  }

  async findMessageByClientId(clientMessageId: string): Promise<ChatMessageEntity | null> {
    const gsi = DynamoKeys.clientMessageGsi(clientMessageId);
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: DDB_GSI1_NAME,
        KeyConditionExpression: 'GSI1PK = :pk AND GSI1SK = :sk',
        ExpressionAttributeValues: {
          ':pk': gsi.GSI1PK,
          ':sk': gsi.GSI1SK,
        },
        Limit: 1,
      }),
    );
    return (res.Items?.[0]?.data as ChatMessageEntity | undefined) ?? null;
  }

  async saveMessage(message: ChatMessageEntity): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...DynamoKeys.messageByGroup(message.group_id, message.created_at, message.id),
          ...DynamoKeys.clientMessageGsi(message.client_message_id),
          entityType: 'MESSAGE',
          data: message,
        },
      }),
    );
  }

  async listMessages(groupId: string, limit = 100): Promise<ChatMessageEntity[]> {
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: 'PK = :pk AND begins_with(SK, :prefix)',
        ExpressionAttributeValues: {
          ':pk': `ROOM#${groupId}`,
          ':prefix': 'MSG#',
        },
        ScanIndexForward: false,
        Limit: limit,
      }),
    );
    const items = (res.Items ?? []).map((item) => item.data as ChatMessageEntity);
    return items.reverse();
  }
}
