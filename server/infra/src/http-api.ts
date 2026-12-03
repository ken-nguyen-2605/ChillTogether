import * as aws from '@pulumi/aws';

export interface HttpApiInput {
  stage: string;
  authFn: aws.lambda.Function;
  mediaFn: aws.lambda.Function;
  roomsFn: aws.lambda.Function;
}

/**
 * Provisions API Gateway v2 HTTP API with CORS and routes mapped to the
 * `auth`, `media`, and `rooms` domain Lambdas.
 */
export function createHttpApi(args: HttpApiInput) {
  const { stage, authFn, mediaFn, roomsFn } = args;

  const api = new aws.apigatewayv2.Api(`chilltogether-${stage}-http-api`, {
    name: `chilltogether-${stage}-http`,
    protocolType: 'HTTP',
    corsConfiguration: {
      allowOrigins: ['*'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
    },
  });

  const integrations = {
    auth: new aws.apigatewayv2.Integration(`chilltogether-${stage}-int-auth`, {
      apiId: api.id,
      integrationType: 'AWS_PROXY',
      integrationUri: authFn.invokeArn,
      payloadFormatVersion: '2.0',
    }),
    media: new aws.apigatewayv2.Integration(`chilltogether-${stage}-int-media`, {
      apiId: api.id,
      integrationType: 'AWS_PROXY',
      integrationUri: mediaFn.invokeArn,
      payloadFormatVersion: '2.0',
    }),
    rooms: new aws.apigatewayv2.Integration(`chilltogether-${stage}-int-rooms`, {
      apiId: api.id,
      integrationType: 'AWS_PROXY',
      integrationUri: roomsFn.invokeArn,
      payloadFormatVersion: '2.0',
    }),
  };

  const routes: Array<{ key: string; routeKey: string; integrationId: aws.apigatewayv2.Integration['id'] }> = [
    { key: 'auth-signup', routeKey: 'POST /api/v1/auth/signup', integrationId: integrations.auth.id },
    { key: 'auth-otp', routeKey: 'POST /api/v1/auth/verify-otp', integrationId: integrations.auth.id },
    { key: 'auth-resend-otp', routeKey: 'POST /api/v1/auth/resend-otp', integrationId: integrations.auth.id },
    { key: 'auth-token', routeKey: 'POST /api/v1/auth/token', integrationId: integrations.auth.id },
    { key: 'media-search', routeKey: 'GET /api/v1/media', integrationId: integrations.media.id },
    {
      key: 'media-suggest',
      routeKey: 'GET /api/v1/media/suggestions',
      integrationId: integrations.media.id,
    },
    { key: 'health', routeKey: 'GET /health', integrationId: integrations.rooms.id },
    {
      key: 'session-start',
      routeKey: 'POST /api/v1/groups/{id}/session/start',
      integrationId: integrations.rooms.id,
    },
    { key: 'room-join', routeKey: 'POST /api/v1/rooms/join', integrationId: integrations.rooms.id },
    {
      key: 'msg-post',
      routeKey: 'POST /api/v1/groups/{id}/messages',
      integrationId: integrations.rooms.id,
    },
    {
      key: 'msg-list',
      routeKey: 'GET /api/v1/groups/{id}/messages',
      integrationId: integrations.rooms.id,
    },
  ];

  for (const route of routes) {
    new aws.apigatewayv2.Route(`chilltogether-${stage}-route-${route.key}`, {
      apiId: api.id,
      routeKey: route.routeKey,
      target: route.integrationId.apply((id) => `integrations/${id}`),
    });
  }

  new aws.apigatewayv2.Stage(`chilltogether-${stage}-http-stage`, {
    apiId: api.id,
    name: '$default',
    autoDeploy: true,
  });

  const allowInvoke = (name: string, fn: aws.lambda.Function) =>
    new aws.lambda.Permission(`chilltogether-${stage}-http-perm-${name}`, {
      action: 'lambda:InvokeFunction',
      function: fn.name,
      principal: 'apigateway.amazonaws.com',
      sourceArn: api.executionArn.apply((arn) => `${arn}/*/*`),
    });

  allowInvoke('auth', authFn);
  allowInvoke('media', mediaFn);
  allowInvoke('rooms', roomsFn);

  return api;
}
