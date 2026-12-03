import * as path from 'node:path';
import * as aws from '@pulumi/aws';
import * as pulumi from '@pulumi/pulumi';

export interface ServerLambdasInput {
  stage: string;
  table: aws.dynamodb.Table;
  youtubeApiKey: pulumi.Output<string>;
  wsManagementEndpoint: pulumi.Output<string>;
}

export interface ServerLambdasOutput {
  role: aws.iam.Role;
  mediaFn: aws.lambda.Function;
  roomsFn: aws.lambda.Function;
  realtimeFn: aws.lambda.Function;
}

/**
 * Provisions IAM execution role + 3 domain-grouped ARM64 Node.js 22 Lambdas
 * (`media`, `rooms`, `realtime`).
 */
export function createServerLambdas(args: ServerLambdasInput): ServerLambdasOutput {
  const { stage, table } = args;

  const role = new aws.iam.Role(`chilltogether-${stage}-lambda-role`, {
    assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({
      Service: 'lambda.amazonaws.com',
    }),
  });

  new aws.iam.RolePolicyAttachment(`chilltogether-${stage}-lambda-logs`, {
    role: role.name,
    policyArn: aws.iam.ManagedPolicy.AWSLambdaBasicExecutionRole,
  });

  new aws.iam.RolePolicy(`chilltogether-${stage}-lambda-policy`, {
    role: role.id,
    policy: pulumi.all([table.arn]).apply(([tableArn]) =>
      JSON.stringify({
        Version: '2012-10-17',
        Statement: [
          {
            Effect: 'Allow',
            Action: [
              'dynamodb:GetItem',
              'dynamodb:PutItem',
              'dynamodb:DeleteItem',
              'dynamodb:UpdateItem',
              'dynamodb:BatchWriteItem',
              'dynamodb:Query',
            ],
            Resource: [tableArn, `${tableArn}/index/*`],
          },
          {
            Effect: 'Allow',
            Action: ['execute-api:ManageConnections'],
            Resource: '*',
          },
        ],
      }),
    ),
  });

  const distLambdasDir = path.resolve(__dirname, '..', '..', 'dist', 'lambdas');

  const createFn = (
    name: 'media' | 'rooms' | 'realtime',
    extraEnv: Record<string, pulumi.Input<string>> = {},
  ) =>
    new aws.lambda.Function(`chilltogether-${stage}-${name}`, {
      name: `chilltogether-${stage}-${name}`,
      role: role.arn,
      runtime: 'nodejs22.x',
      architectures: ['arm64'],
      handler: 'index.handler',
      code: new pulumi.asset.FileArchive(path.join(distLambdasDir, name)),
      timeout: 15,
      memorySize: 256,
      environment: {
        variables: {
          DYNAMODB_TABLE_NAME: table.name,
          YOUTUBE_API_KEY: args.youtubeApiKey,
          ...extraEnv,
        },
      },
      tags: {
        Project: 'ChillTogether',
        Stage: stage,
        Domain: name,
      },
    });

  return {
    role,
    mediaFn: createFn('media'),
    roomsFn: createFn('rooms'),
    realtimeFn: createFn('realtime', {
      WS_MANAGEMENT_ENDPOINT: args.wsManagementEndpoint,
    }),
  };
}
