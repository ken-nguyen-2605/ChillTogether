import type { ErrorCode } from '../../types/contracts.js';

/**
 * Layer 1 (Enterprise Business Rules): Domain-level error carrying HTTP/WS status and ErrorCode.
 */
export class DomainError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;

  constructor(statusCode: number, code: ErrorCode, message: string) {
    super(message);
    this.name = 'DomainError';
    this.statusCode = statusCode;
    this.code = code;
  }
}
