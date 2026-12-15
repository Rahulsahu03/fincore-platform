import { Request } from 'express';
import { ValidationError } from '../utils/errors';

export function requireIdempotencyKey(req: Request): string {
  const key = req.header('idempotency-key') || req.header('x-idempotency-key');
  if (!key || key.trim().length < 8 || key.trim().length > 128) {
    throw new ValidationError(
      'Idempotency-Key header (8-128 characters) is required for financial write operations'
    );
  }
  return key.trim();
}
