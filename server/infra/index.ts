import * as pulumi from '@pulumi/pulumi';
import { createMainTable } from './src/dynamodb';
import { createHttpApi } from './src/http-api';
import { createServerLambdas } from './src/lambdas';
import { createWebSocketApi } from './src/websocket-api';

const config = new pulumi.Config();
const stage = config.get('stage') ?? 'dev';
const youtubeApiKey = config.getSecret('youtubeApiKey') ?? pulumi.output('');

const table = createMainTable(stage);
const ws = createWebSocketApi(stage);

const lambdas = createServerLambdas({
  stage,
  table,
  youtubeApiKey,
  wsManagementEndpoint: ws.managementEndpoint,
});

ws.attachLambda(lambdas.realtimeFn);

const httpApi = createHttpApi({
  stage,
  mediaFn: lambdas.mediaFn,
  roomsFn: lambdas.roomsFn,
});

export const tableName = table.name;
export const httpApiUrl = httpApi.apiEndpoint;
export const websocketUrl = ws.wsStage.invokeUrl;
export const lambdaArns = {
  media: lambdas.mediaFn.arn,
  rooms: lambdas.roomsFn.arn,
  realtime: lambdas.realtimeFn.arn,
};
