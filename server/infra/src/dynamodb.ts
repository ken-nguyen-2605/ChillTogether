import * as aws from '@pulumi/aws';

export interface MainTableOptions {
  /** true = PAY_PER_REQUEST; false = PROVISIONED within the DynamoDB always-free tier. */
  onDemand: boolean;
}

/**
 * Single-table DynamoDB store (PK, SK, GSI1, TTL) for rooms, chat messages,
 * and cached media items. Matches `server/src/frameworks-and-drivers/dynamodb/key-schema.ts`.
 *
 * Provisioned mode uses 10 RCU / 10 WCU on the table and on GSI1 (20 / 20 in total),
 * which stays inside the always-free 25 RCU / 25 WCU per account and region.
 */
export function createMainTable({ onDemand }: MainTableOptions): aws.dynamodb.Table {
  const capacity = onDemand ? {} : { readCapacity: 10, writeCapacity: 10 };

  return new aws.dynamodb.Table('chilltogether-table', {
    name: 'chilltogether',
    billingMode: onDemand ? 'PAY_PER_REQUEST' : 'PROVISIONED',
    ...capacity,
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
        ...capacity,
      },
    ],
    ttl: {
      attributeName: 'ttl',
      enabled: true,
    },
    // Keep `pulumi destroy` able to remove everything.
    deletionProtectionEnabled: false,
  });
}
