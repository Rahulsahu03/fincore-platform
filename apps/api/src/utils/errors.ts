export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: unknown) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions for this operation') {
    super(403, 'FORBIDDEN', message);
  }
}

export class ReauthRequiredError extends AppError {
  constructor(message = 'Recent re-authentication required for sensitive financial action') {
    super(403, 'REAUTH_REQUIRED', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(code: string, message: string, details?: unknown) {
    super(409, code, message, details);
  }
}

export class InsufficientFundsError extends AppError {
  constructor(message = 'Insufficient available balance in simulated wallet') {
    super(422, 'INSUFFICIENT_FUNDS', message);
  }
}

export class LedgerIntegrityError extends AppError {
  constructor(message: string, details?: unknown) {
    super(422, 'LEDGER_INTEGRITY_VIOLATION', message, details);
  }
}
