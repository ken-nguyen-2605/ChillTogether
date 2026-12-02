import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import type {
  IConnectionRepository,
  WsConnectionRecord,
} from '../../application-business-rules/repositories/index.js';
import { DDB_GSI1_NAME, DynamoKeys } from './key-schema.js';

const CONNECTION_TTL_SECONDS = 24 * 60 * 60;

/**
 * Layer 4 (Frameworks & Drivers): DynamoDB implementation of IConnectionRepository
 * tracking API Gateway WebSocket connections per room group.
 */
export class DynamoConnectionRepository implements IConnectionRepository {
  constructor(
    private readonly docClient: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async saveConnection(record: WsConnectionRecord): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...DynamoKeys.connectionById(record.connectionId),
          ...DynamoKeys.groupConnectionGsi(record.groupId, record.connectionId),
          entityType: 'WS_CONNECTION',
          ttl: Math.floor(Date.now() / 1000) + CONNECTION_TTL_SECONDS,
          data: record,
        },
      }),
    );
  }

  async removeConnection(connectionId: string): Promise<void> {
    await this.docClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: DynamoKeys.connectionById(connectionId),
      }),
    );
  }

  async getConnection(connectionId: string): Promise<WsConnectionRecord | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: DynamoKeys.connectionById(connectionId),
      }),
    );
    return (res.Item?.data as WsConnectionRecord | undefined) ?? null;
  }

  async listConnectionsByGroup(groupId: string): Promise<WsConnectionRecord[]> {
    const gsi = DynamoKeys.groupConnectionGsi(groupId, '');
    const res = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: DDB_GSI1_NAME,
        KeyConditionExpression: 'GSI1PK = :pk',
        ExpressionAttributeValues: {
          ':pk': gsi.GSI1PK,
        },
      }),
    );
    return (res.Items ?? []).map((item) => item.data as WsConnectionRecord);
  }
}
