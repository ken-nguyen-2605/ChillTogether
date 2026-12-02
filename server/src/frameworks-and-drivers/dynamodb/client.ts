import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

let cachedDocClient: DynamoDBDocumentClient | null = null;

/**
 * Layer 4 (Frameworks & Drivers): Singleton DynamoDB DocumentClient for Lambda & local AWS.
 */
export function createDynamoDocumentClient(): DynamoDBDocumentClient {
  if (!cachedDocClient) {
    const rawClient = new DynamoDBClient({
      region: process.env.AWS_REGION ?? 'ap-southeast-1',
    });
    cachedDocClient = DynamoDBDocumentClient.from(rawClient, {
      marshallOptions: {
        removeUndefinedValues: true,
      },
    });
  }
  return cachedDocClient;
}

export function getDynamoTableName(): string {
  const tableName = process.env.DYNAMODB_TABLE_NAME?.trim();
  if (!tableName) {
    throw new Error('DYNAMODB_TABLE_NAME environment variable is required.');
  }
  return tableName;
}
