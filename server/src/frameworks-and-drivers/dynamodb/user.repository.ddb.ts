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
  MAX_OTP_ATTEMPTS,
  type OtpRecord,
  type UserRecord,
} from '../../enterprise-business-rules/entities/index.js';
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
        ConsistentRead: true,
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
    try {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          ConditionExpression: 'attribute_not_exists(PK) OR #data.#id = :id',
          ExpressionAttributeNames: { '#data': 'data', '#id': 'id' },
          ExpressionAttributeValues: { ':id': user.id },
          Item: {
            ...DynamoKeys.userByEmail(user.email),
            ...DynamoKeys.userIdGsi(user.id),
            entityType: 'USER',
            data: user,
          },
        }),
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'ConditionalCheckFailedException') {
        throw new DomainError(409, 'EMAIL_ALREADY_EXISTS', 'This email is already registered.');
      }
      throw err;
    }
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
        ConsistentRead: true,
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

  async recordFailedOtpAttempt(email: string, code: string): Promise<void> {
    try {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: DynamoKeys.otpByEmail(email),
          UpdateExpression: 'SET #data.#attempts = if_not_exists(#data.#attempts, :zero) + :one',
          ConditionExpression:
            '#data.#code = :code AND (attribute_not_exists(#data.#attempts) OR #data.#attempts < :max)',
          ExpressionAttributeNames: {
            '#data': 'data',
            '#code': 'code',
            '#attempts': 'failedAttempts',
          },
          ExpressionAttributeValues: {
            ':code': code,
            ':max': MAX_OTP_ATTEMPTS,
            ':zero': 0,
            ':one': 1,
          },
        }),
      );
    } catch (err) {
      if (!(err instanceof Error && err.name === 'ConditionalCheckFailedException')) {
        throw err;
      }
    }
  }

  async consumeOtp(email: string, code: string, nowMs: number): Promise<boolean> {
    try {
      await this.docClient.send(
        new DeleteCommand({
          TableName: this.tableName,
          Key: DynamoKeys.otpByEmail(email),
          ConditionExpression:
            '#data.#code = :code AND #data.#expires > :now AND (attribute_not_exists(#data.#attempts) OR #data.#attempts < :max)',
          ExpressionAttributeNames: {
            '#data': 'data',
            '#code': 'code',
            '#expires': 'expiresAtMs',
            '#attempts': 'failedAttempts',
          },
          ExpressionAttributeValues: {
            ':code': code,
            ':now': nowMs,
            ':max': MAX_OTP_ATTEMPTS,
          },
        }),
      );
      return true;
    } catch (err) {
      if (err instanceof Error && err.name === 'ConditionalCheckFailedException') {
        return false;
      }
      throw err;
    }
  }
}
