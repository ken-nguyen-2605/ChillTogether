import * as aws from '@pulumi/aws';

/**
 * Provisions the single-table DynamoDB store (PK, SK, GSI1, TTL) for Users, OTPs,
 * cached Media items, Rooms, Chat messages, and WebSocket connections.
 */
export function createMainTable(stage: string): aws.dynamodb.Table {
  return new aws.dynamodb.Table(`chilltogether-${stage}-table`, {
    name: `chilltogether-${stage}`,
    billingMode: 'PAY_PER_REQUEST',
    hashKey: 'PK',
    rangeKey: 'SK',
    attributes: [
      { name: 'PK', type: 'S' },
      { name: 'SK', type: 'S' },
      { name: 'GSI1PK', type: 'S' },
      { name: 'GSI1SK', type: 'S' },
    ],
    globalSecondaryIndexes: [
      {
        name: 'GSI1',
        hashKey: 'GSI1PK',
        rangeKey: 'GSI1SK',
        projectionType: 'ALL',
      },
    ],
    ttl: {
      attributeName: 'ttl',
      enabled: true,
    },
    tags: {
      Project: 'ChillTogether',
      Stage: stage,
    },
  });
}
