import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import {
  DomainError,
  reorderQueueItems,
  type ChatMessageEntity,
  type RoomRuntimeState,
} from '../../enterprise-business-rules/entities/index.js';
import type { QueueItemDto } from '../../types/contracts.js';
import type { IRoomRepository } from '../../application-business-rules/repositories/index.js';
import { DDB_GSI1_NAME, DynamoKeys } from './key-schema.js';

/**
 * Layer 4 (Frameworks & Drivers): DynamoDB single-table implementation of IRoomRepository.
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

  async saveRoom(room: RoomRuntimeState): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...DynamoKeys.roomByGroupId(room.groupId),
          ...DynamoKeys.inviteCodeGsi(room.inviteCode),
          entityType: 'ROOM',
          data: room,
        },
      }),
    );
  }

  async updateParticipantCount(
    groupId: string,
    activeParticipantCount: number,
  ): Promise<RoomRuntimeState | null> {
    if (activeParticipantCount <= 0) {
      await this.deleteRoom(groupId);
      return null;
    }
    const existing = await this.findByGroupId(groupId);
    if (!existing) {
      return null;
    }
    existing.activeParticipantCount = activeParticipantCount;
    existing.updatedAtMs = Date.now();
    await this.saveRoom(existing);
    return existing;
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
    const existing = await this.findByGroupId(groupId);
    if (!existing || existing.sessionType !== 'MUSIC') {
      throw new DomainError(400, 'INVALID_ACTION', 'Queue operations are only valid in Music rooms.');
    }
    const reordered = reorderQueueItems(existing.queue, fromIndex, toIndex);
    existing.queue = reordered;
    existing.updatedAtMs = Date.now();
    await this.saveRoom(existing);
    return reordered;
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
