import {
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import type { OtpRecord, UserRecord } from '../../enterprise-business-rules/entities/index.js';
import type { IUserRepository } from '../../application-business-rules/repositories/index.js';
import { DDB_GSI1_NAME, DynamoKeys } from './key-schema.js';

/**
 * Layer 4 (Frameworks & Drivers): DynamoDB single-table implementation of IUserRepository.
 */
export class DynamoUserRepository implements IUserRepository {
  constructor(
    private readonly docClient: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async findByEmail(email: string): Promise<UserRecord | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: DynamoKeys.userByEmail(email),
      }),
    );
    return (res.Item?.data as UserRecord | undefined) ?? null;
  }

  async findById(userId: string): Promise<UserRecord | null> {
    const gsi = DynamoKeys.userIdGsi(userId);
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
    return (res.Items?.[0]?.data as UserRecord | undefined) ?? null;
  }

  async saveUser(user: UserRecord): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...DynamoKeys.userByEmail(user.email),
          ...DynamoKeys.userIdGsi(user.id),
          entityType: 'USER',
          data: user,
        },
      }),
    );
  }

  async saveOtp(otp: OtpRecord): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          ...DynamoKeys.otpByEmail(otp.email),
          entityType: 'OTP',
          ttl: Math.floor(otp.expiresAtMs / 1000),
          data: otp,
        },
      }),
    );
  }

  async getOtp(email: string): Promise<OtpRecord | null> {
    const res = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: DynamoKeys.otpByEmail(email),
      }),
    );
    return (res.Item?.data as OtpRecord | undefined) ?? null;
  }

  async deleteOtp(email: string): Promise<void> {
    await this.docClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: DynamoKeys.otpByEmail(email),
      }),
    );
  }
}
