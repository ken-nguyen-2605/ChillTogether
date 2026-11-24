import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import { DomainError } from '../../enterprise-business-rules/entities/index.js';
import {
  mapErrorToHttpResponse,
  type HttpResponse,
} from '../../interface-adapters/presenters/response.presenter.js';

const CORS_HEADERS = {
  'content-type': 'application/json',
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'Content-Type,Authorization',
};

export function toApiGatewayResponse(res: HttpResponse): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: res.statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(res.body),
  };
}

export function parseJsonBody<T>(event: APIGatewayProxyEventV2): T {
  if (!event.body) {
    return {} as T;
  }
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new DomainError(400, 'INVALID_REQUEST', 'Invalid JSON request body.');
  }
}

export function getHeader(
  event: APIGatewayProxyEventV2,
  headerName: string,
): string | undefined {
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(event.headers ?? {})) {
    if (key.toLowerCase() === target) {
      return value;
    }
  }
  return undefined;
}

export async function runHttpLambda(
  event: APIGatewayProxyEventV2,
  handler: () => Promise<HttpResponse>,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (event.requestContext?.http?.method === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }
  try {
    const response = await handler();
    return toApiGatewayResponse(response);
  } catch (err) {
    return toApiGatewayResponse(mapErrorToHttpResponse(err));
  }
}
