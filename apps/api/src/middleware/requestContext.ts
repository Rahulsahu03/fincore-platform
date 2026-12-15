import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { store } from '../store';
import { logger } from '../utils/logger';

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction) {
  const incomingId = req.header('x-correlation-id') || req.header('x-request-id');
  const requestId = incomingId && incomingId.length <= 128 ? incomingId : crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Correlation-Id', requestId);

  const startedAt = Date.now();
  const delayMs = store.state.systemConfig.highLatencyMs;

  const proceed = () => {
    res.on('finish', () => {
      const durationMs = Date.now() - startedAt;
      logger.info('HTTP request completed', {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs,
      });
    });
    next();
  };

  if (delayMs > 0 && req.path.startsWith('/api/v1/transfers')) {
    setTimeout(proceed, Math.min(delayMs, 2000));
  } else {
    proceed();
  }
}
