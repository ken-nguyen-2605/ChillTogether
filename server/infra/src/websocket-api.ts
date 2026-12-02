import * as aws from '@pulumi/aws';

/**
 * Provisions API Gateway v2 WebSocket API (`$connect`, `$disconnect`, `$default`)
 * wired to the `realtime` Lambda function.
 */
export function createWebSocketApi(stage: string) {
  const api = new aws.apigatewayv2.Api(`chilltogether-${stage}-ws-api`, {
    name: `chilltogether-${stage}-ws`,
    protocolType: 'WEBSOCKET',
    routeSelectionExpression: '$request.body.action',
  });

  const wsStage = new aws.apigatewayv2.Stage(`chilltogether-${stage}-ws-stage`, {
    apiId: api.id,
    name: stage,
    autoDeploy: true,
  });

  const managementEndpoint = wsStage.invokeUrl.apply((url) => url.replace(/^wss:\/\//, 'https://'));

  return {
    api,
    wsStage,
    managementEndpoint,
    attachLambda: (realtimeFn: aws.lambda.Function) => {
      const integration = new aws.apigatewayv2.Integration(`chilltogether-${stage}-int-ws`, {
        apiId: api.id,
        integrationType: 'AWS_PROXY',
        integrationUri: realtimeFn.invokeArn,
      });

      for (const routeKey of ['$connect', '$disconnect', '$default']) {
        const cleanName = routeKey.replace('$', '');
        new aws.apigatewayv2.Route(`chilltogether-${stage}-ws-route-${cleanName}`, {
          apiId: api.id,
          routeKey,
          target: integration.id.apply((id) => `integrations/${id}`),
        });
      }

      new aws.lambda.Permission(`chilltogether-${stage}-ws-perm-realtime`, {
        action: 'lambda:InvokeFunction',
        function: realtimeFn.name,
        principal: 'apigateway.amazonaws.com',
        sourceArn: api.executionArn.apply((arn) => `${arn}/*/*`),
      });
    },
  };
}
