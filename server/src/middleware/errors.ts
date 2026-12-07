import type { ApiErrorBody } from '@casebridge/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';

type ErrorDetails = NonNullable<ApiErrorBody['error']['details']>;

/** An error whose code and message are safe to show to the caller. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: ErrorDetails,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFoundHandler: RequestHandler = () => {
  throw new AppError(404, 'NOT_FOUND', 'Route not found');
};

/**
 * Errors raised by Express itself (the body parser, or a path that cannot be decoded), translated
 * into safe responses. They are the caller's mistake, so they are not logged as failures.
 */
function fromExpress(error: unknown): AppError | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const type = 'type' in error ? error.type : undefined;

  if (type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'The request body is not valid JSON');
  }
  if (type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body is too large');
  }
  if ('status' in error && typeof error.status === 'number' && error.status < 500) {
    return new AppError(error.status, 'BAD_REQUEST', 'The request could not be processed');
  }
  return undefined;
}

export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  let known = error instanceof AppError ? error : fromExpress(error);

  if (!known) {
    // Full detail goes to the log only. The response never includes messages or stack traces.
    req.log.error({ err: error }, 'Unhandled error');
    known = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
  }

  const body: ApiErrorBody = {
    error: {
      code: known.code,
      message: known.message,
      ...(known.details && { details: known.details }),
    },
  };
  res.status(known.status).json(body);
};
