import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { ApiError, ErrorCode } from '@zelo/shared';
import type { Response } from 'express';
import { MulterError } from 'multer';

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400, UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409, RATE_LIMITED: 429,
  EMAIL_TAKEN: 409, BAD_CREDENTIALS: 401, ACCOUNT_DISABLED: 403, INVITE_INVALID: 410,
  AI_UNAVAILABLE: 503, AI_BUDGET_REACHED: 503, AI_COMPANY_LIMIT: 429, AI_FAILED: 502, AI_REFUSED: 422,
  QUOTE_CHANGED: 409, QUOTE_CLOSED: 409, QUOTE_EXPIRED: 409, NOT_YOUR_TURN: 409,
  OUT_OF_STOCK: 409, BELOW_MOQ: 422, CART_EMPTY: 422, PRICE_CHANGED: 409, UNPAID_LIMIT: 409, ORDER_STATE: 409, SUPPLIER_SUSPENDED: 409,
  FILE_TOO_LARGE: 413, FILE_TYPE: 415, STORAGE_FULL: 413, UPLOADS_PAUSED: 503, BUSY: 503, INTERNAL: 500,
};

/** Throw this for anything the caller should be told. The code picks the HTTP status. */
export class AppError extends Error {
  readonly status: number;
  constructor(readonly code: ErrorCode, message: string = code, readonly fields?: Record<string, string>) {
    super(message);
    this.status = STATUS[code];
  }
}
export const notFound = () => new AppError('NOT_FOUND', 'Not found');

const FROM_STATUS: Record<number, ErrorCode> = { 400: 'VALIDATION', 401: 'UNAUTHENTICATED', 403: 'FORBIDDEN', 404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'FILE_TOO_LARGE', 429: 'RATE_LIMITED' };

/** The database is overloaded, restarting or out of reach. The same request is worth trying again, and the chat does so by itself. */
export function isBusy(e: unknown): boolean {
  if (typeof e !== 'object' || e === null) return false;
  const { code, message } = e as { code?: unknown; message?: unknown };
  if (typeof code === 'string' && ['P1001', 'P1002', 'P1008', 'P1017', 'P2024', 'P2028', 'P2034', 'P2037', 'ECONNREFUSED', 'ECONNRESET', '57P01', '57P03', '53300'].includes(code)) return true;
  return typeof message === 'string' && /timeout exceeded when trying to connect|Connection terminated|Can't reach database server/i.test(message);
}

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Http');
  catch(error: unknown, host: ArgumentsHost) {
    if (host.getType() !== 'http') throw error;
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) { res.end(); return; }
    let status = 500;
    let body: ApiError = { code: 'INTERNAL', message: 'Internal error' };
    if (error instanceof AppError) {
      status = error.status;
      body = { code: error.code, message: error.message, fields: error.fields };
    } else if (error instanceof MulterError) {
      const code: ErrorCode = error.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'VALIDATION';
      status = STATUS[code];
      body = { code, message: error.message };
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      body = { code: FROM_STATUS[status] ?? 'INTERNAL', message: error.message };
    } else if (isBusy(error)) {
      status = STATUS.BUSY;
      body = { code: 'BUSY', message: 'Busy, try again' };
    }
    if (status >= 500 && !(error instanceof AppError)) this.log.error(error instanceof Error ? error.stack : String(error));
    res.status(status).json(body);
  }
}
