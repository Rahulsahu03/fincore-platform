import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { hasPermission, Permission } from '@fincore/config';
import { AuthenticatedUser, UserRole } from '@fincore/shared-types';
import { env } from '../config/env';
import { store } from '../store';
import { ForbiddenError, ReauthRequiredError, UnauthorizedError } from '../utils/errors';

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  role: UserRole;
  tenantId: string;
  mfaEnabled: boolean;
  sessionId: string;
}

export function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.header('authorization');
  if (!header || !header.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Missing or invalid Authorization Bearer token'));
  }

  const token = header.slice('Bearer '.length).trim();
  try {
    const payload = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
    const user = store.state.users.get(payload.sub);
    if (!user || !user.isActive) {
      return next(new UnauthorizedError('Account is inactive or not found'));
    }

    const session = store.state.sessions.get(payload.sessionId);
    if (!session || session.revokedAt || new Date(session.expiresAt).getTime() <= Date.now()) {
      return next(new UnauthorizedError('Session has expired or been revoked'));
    }

    req.user = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tenantId: user.tenantId,
      mfaEnabled: user.mfaEnabled,
      sessionId: session.id,
    };
    return next();
  } catch {
    return next(new UnauthorizedError('Invalid or expired access token'));
  }
}

export function requirePermission(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (!hasPermission(req.user.role, permission)) {
      store.addAuditEvent(store.state, {
        actorUserId: req.user.id,
        actorRole: req.user.role,
        action: `PERMISSION_DENIED:${permission}`,
        resourceType: 'API_ENDPOINT',
        resourceId: req.originalUrl,
        correlationId: (res.locals.requestId as string) || 'unknown',
        ipAddress: req.ip,
        outcome: 'DENIED',
        metadataJson: { method: req.method, requiredPermission: permission },
      });
      return next(new ForbiddenError(`Missing required permission: ${permission}`));
    }
    return next();
  };
}

export function requireRecentReauth(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new UnauthorizedError());
  }
  const session = store.state.sessions.get(req.user.sessionId);
  if (!session || !session.reauthenticatedAt) {
    return next(new ReauthRequiredError());
  }
  const ageSeconds = (Date.now() - new Date(session.reauthenticatedAt).getTime()) / 1000;
  if (ageSeconds > env.reauthTtlSeconds) {
    return next(new ReauthRequiredError('Re-authentication window expired; please verify credentials again'));
  }
  return next();
}
