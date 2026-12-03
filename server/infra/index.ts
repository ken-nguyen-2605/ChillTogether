import * as pulumi from '@pulumi/pulumi';
import { createMainTable } from './src/dynamodb';
import { createHttpApi } from './src/http-api';
import { createServerLambdas } from './src/lambdas';
import { createWebSocketApi } from './src/websocket-api';

const config = new pulumi.Config();
const stage = config.get('stage') ?? 'dev';
const jwtSecret = config.getSecret('jwtSecret') ?? pulumi.output('dev-only-secret-change-in-env');
const youtubeApiKey = config.getSecret('youtubeApiKey') ?? pulumi.output('');
const allowDevGuestAuth = config.get('allowDevGuestAuth') ?? 'false';

const table = createMainTable(stage);
const ws = createWebSocketApi(stage);

const lambdas = createServerLambdas({
  stage,
  table,
  jwtSecret,
  youtubeApiKey,
  allowDevGuestAuth,
  wsManagementEndpoint: ws.managementEndpoint,
  smtpEnvironment: {
    SMTP_HOST: config.get('smtpHost') ?? '',
    SMTP_PORT: config.get('smtpPort') ?? '587',
    SMTP_SECURE: config.get('smtpSecure') ?? 'false',
    SMTP_USER: config.get('smtpUser') ?? '',
    SMTP_PASS: config.getSecret('smtpPass') ?? pulumi.output(''),
    SMTP_FROM: config.get('smtpFrom') ?? '',
  },
});

ws.attachLambda(lambdas.realtimeFn);

const httpApi = createHttpApi({
  stage,
  authFn: lambdas.authFn,
  mediaFn: lambdas.mediaFn,
  roomsFn: lambdas.roomsFn,
});

export const tableName = table.name;
export const httpApiUrl = httpApi.apiEndpoint;
export const websocketUrl = ws.wsStage.invokeUrl;
export const lambdaArns = {
  auth: lambdas.authFn.arn,
  media: lambdas.mediaFn.arn,
  rooms: lambdas.roomsFn.arn,
  realtime: lambdas.realtimeFn.arn,
};
