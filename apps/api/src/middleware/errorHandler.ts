import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';
import { sendError } from '../utils/response';

export function notFoundHandler(req: Request, res: Response) {
  return sendError(res, 404, 'ROUTE_NOT_FOUND', `No endpoint matches ${req.method} ${req.originalUrl}`);
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = (res.locals.requestId as string) || 'unknown';

  if (err instanceof ZodError) {
    return sendError(res, 400, 'VALIDATION_ERROR', 'Request validation failed', {
      issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }

  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details);
  }

  logger.error('Unhandled API error', {
    requestId,
    method: req.method,
    path: req.originalUrl,
    errorName: err instanceof Error ? err.name : 'UnknownError',
    errorMessage: err instanceof Error ? err.message : String(err),
  });

  // Never leak stack traces or internal errors to end users
  return sendError(
    res,
    500,
    'INTERNAL_SERVER_ERROR',
    'An unexpected internal error occurred. Reference your correlation ID for support.'
  );
}
