import crypto from 'node:crypto';
import type { ErrorCode, ErrorEnvelope } from '../../types/contracts.js';
import { DomainError } from '../../enterprise-business-rules/entities/index.js';

/**
 * Layer 3 (Interface Adapters): Standard HTTP/Error presenters shared by Express & Lambda.
 */

export interface HttpResponse<T = unknown> {
  statusCode: number;
  body: T;
}

export function createErrorEnvelope(code: ErrorCode, message: string): ErrorEnvelope {
  return {
    error: {
      code,
      message,
      request_id: `req_${crypto.randomBytes(4).toString('hex')}`,
    },
  };
}

export function mapErrorToHttpResponse(err: unknown): HttpResponse<ErrorEnvelope> {
  if (err instanceof DomainError) {
    return {
      statusCode: err.statusCode,
      body: createErrorEnvelope(err.code, err.message),
    };
  }
  const message = err instanceof Error ? err.message : 'Internal server error.';
  return {
    statusCode: 500,
    body: createErrorEnvelope('INVALID_REQUEST', message),
  };
}

export function mapErrorToWsPayload(err: unknown): ErrorEnvelope {
  if (err instanceof DomainError) {
    return createErrorEnvelope(err.code, err.message);
  }
  const message = err instanceof Error ? err.message : 'Realtime operation failed.';
  return createErrorEnvelope('INVALID_REQUEST', message);
}
