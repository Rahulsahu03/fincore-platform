import { Response } from 'express';
import { ApiErrorResponse, ApiSuccessResponse } from '@fincore/shared-types';

export function sendSuccess<T>(
  res: Response,
  statusCode: number,
  data: T,
  pagination?: { page: number; limit: number; total: number }
) {
  const body: ApiSuccessResponse<T> = {
    success: true,
    data,
    meta: {
      requestId: (res.locals.requestId as string) || 'unknown',
      timestamp: new Date().toISOString(),
      simulated: true,
      ...(pagination
        ? {
            pagination: {
              ...pagination,
              totalPages: Math.max(1, Math.ceil(pagination.total / pagination.limit)),
            },
          }
        : {}),
    },
  };
  return res.status(statusCode).json(body);
}

export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown
) {
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
    meta: {
      requestId: (res.locals.requestId as string) || 'unknown',
      timestamp: new Date().toISOString(),
      simulated: true,
    },
  };
  return res.status(statusCode).json(body);
}
