import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { AccountType, CurrencyCode, UserRole } from '@fincore/shared-types';
import { env } from '../config/env';
import { store, UserRecord } from '../store';
import { hashPassword, sha256, verifyPassword } from '../utils/crypto';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from '../utils/errors';

function sanitizeUser(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    tenantId: user.tenantId,
    isActive: user.isActive,
    mfaEnabled: user.mfaEnabled,
    phone: user.phone,
    country: user.country,
    kycTier: user.kycTier,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  };
}

function issueTokens(user: UserRecord, sessionId: string, refreshToken: string) {
  const accessToken = jwt.sign(
    {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      tenantId: user.tenantId,
      mfaEnabled: user.mfaEnabled,
      sessionId,
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessTtlSeconds }
  );

  return { accessToken, refreshToken, expiresInSeconds: env.jwtAccessTtlSeconds };
}

export const authService = {
  async register(
    input: { email: string; password: string; fullName: string; phone?: string },
    correlationId: string
  ) {
    return store.runInTransaction((state) => {
      const exists = Array.from(state.users.values()).some((u) => u.email === input.email);
      if (exists) {
        throw new ConflictError('EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
      }

      const now = new Date().toISOString();
      const userId = crypto.randomUUID();
      const user: UserRecord = {
        id: userId,
        email: input.email,
        passwordHash: hashPassword(input.password),
        fullName: input.fullName,
        role: UserRole.CUSTOMER, // Never allow self-registration into privileged roles
        tenantId: 'tenant-fincore-sim',
        isActive: true,
        mfaEnabled: true,
        phone: input.phone,
        country: 'US',
        kycTier: 'SIMULATED_VERIFIED',
        createdAt: now,
      };
      state.users.set(userId, user);

      // Provision a default simulated USD wallet with $1,000.00 opening simulated grant
      const walletId = crypto.randomUUID();
      const accountId = crypto.randomUUID();
      state.financialAccounts.set(accountId, {
        id: accountId,
        walletId,
        accountCode: `CUST-${userId.slice(0, 8).toUpperCase()}-USD`,
        name: `${input.fullName} Primary Simulated Wallet`,
        accountType: AccountType.CUSTOMER_WALLET,
        currency: CurrencyCode.USD,
        availableMinor: 0,
        pendingMinor: 0,
        version: 1,
        createdAt: now,
      });

      state.wallets.set(walletId, {
        id: walletId,
        userId,
        tenantId: user.tenantId,
        name: 'Primary Simulated Checking (USD)',
        currency: CurrencyCode.USD,
        isSimulated: true,
        isFrozen: false,
        accountId,
        createdAt: now,
      });

      const sysSettlement = store.getSystemAccount(state, AccountType.SETTLEMENT_POOL, CurrencyCode.USD);
      store.postLedgerTransaction(state, {
        referenceType: 'OPENING_SIM_GRANT',
        referenceId: walletId,
        description: 'Simulated welcome balance for educational evaluation',
        currency: CurrencyCode.USD,
        idempotencyKey: `welcome-grant-${walletId}`,
        createdBy: userId,
        entries: [
          { accountId: sysSettlement.id, direction: 'DEBIT' as any, amountMinor: 100_000 },
          { accountId, direction: 'CREDIT' as any, amountMinor: 100_000 },
        ],
      });

      store.addAuditEvent(state, {
        actorUserId: userId,
        actorRole: user.role,
        action: 'USER_REGISTERED',
        resourceType: 'USER',
        resourceId: userId,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { email: user.email },
      });

      return { user: sanitizeUser(user), defaultWalletId: walletId };
    });
  },

  async login(input: { email: string; password: string }, correlationId: string) {
    return store.runInTransaction((state) => {
      const user = Array.from(state.users.values()).find((u) => u.email === input.email);
      if (!user || !verifyPassword(input.password, user.passwordHash)) {
        store.addAuditEvent(state, {
          actorUserId: user?.id,
          actorRole: user?.role,
          action: 'LOGIN_FAILED',
          resourceType: 'AUTH',
          resourceId: input.email,
          correlationId,
          outcome: 'FAILURE',
          metadataJson: { reason: 'invalid_credentials' },
        });
        throw new UnauthorizedError('Invalid email or password');
      }
      if (!user.isActive) {
        throw new ForbiddenError('Account is disabled');
      }

      const challengeToken = crypto.randomBytes(24).toString('hex');
      // Deterministic simulation MFA code in dev/test, or random 6 digits
      const simCode = process.env.SIMULATED_MFA_FIXED_CODE || '123456';
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString();

      state.mfaRecords.set(challengeToken, {
        id: crypto.randomUUID(),
        userId: user.id,
        challengeToken,
        codeHash: sha256(simCode),
        debugCode: env.nodeEnv !== 'production' ? simCode : undefined,
        expiresAt,
        attempts: 0,
        createdAt: now.toISOString(),
      });

      // Deliver simulated MFA notification to user's sandbox inbox
      state.notifications.unshift({
        id: crypto.randomUUID(),
        userId: user.id,
        channel: 'SMS_SANDBOX',
        recipient: user.phone || user.email,
        subject: 'FinCore Simulated MFA Verification Code',
        body: `Your simulated FinCore verification code is ${simCode}. Valid for 5 minutes.`,
        status: 'SENT_SANDBOX',
        createdAt: now.toISOString(),
      });

      store.addAuditEvent(state, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'MFA_CHALLENGE_ISSUED',
        resourceType: 'AUTH',
        resourceId: user.id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { mfaRequired: true },
      });

      return {
        mfaRequired: true,
        challengeToken,
        expiresAt,
        simulatedMfaHint: env.nodeEnv !== 'production' ? `Simulated MFA code dispatched (sandbox: ${simCode})` : undefined,
      };
    });
  },

  async verifyMfa(input: { challengeToken: string; code: string }, correlationId: string) {
    return store.runInTransaction((state) => {
      const mfa = state.mfaRecords.get(input.challengeToken);
      if (!mfa || mfa.verifiedAt) {
        throw new UnauthorizedError('Invalid or already used MFA challenge');
      }
      if (new Date(mfa.expiresAt).getTime() <= Date.now()) {
        throw new UnauthorizedError('MFA challenge expired');
      }
      if (mfa.attempts >= 5) {
        throw new ForbiddenError('Maximum MFA verification attempts exceeded');
      }

      mfa.attempts += 1;
      if (sha256(input.code) !== mfa.codeHash) {
        throw new UnauthorizedError('Invalid MFA verification code');
      }

      const user = state.users.get(mfa.userId);
      if (!user || !user.isActive) {
        throw new UnauthorizedError('User not found or inactive');
      }

      mfa.verifiedAt = new Date().toISOString();
      user.lastLoginAt = mfa.verifiedAt;

      const sessionId = crypto.randomUUID();
      const refreshToken = crypto.randomBytes(32).toString('hex');
      const tokenFamily = crypto.randomUUID();
      const now = new Date();
      state.sessions.set(sessionId, {
        id: sessionId,
        userId: user.id,
        refreshTokenHash: sha256(refreshToken),
        tokenFamily,
        reauthenticatedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + env.jwtRefreshTtlSeconds * 1000).toISOString(),
        createdAt: now.toISOString(),
      });

      store.addAuditEvent(state, {
        actorUserId: user.id,
        actorRole: user.role,
        action: 'LOGIN_SUCCESS',
        resourceType: 'SESSION',
        resourceId: sessionId,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { tokenFamily },
      });

      return {
        user: sanitizeUser(user),
        ...issueTokens(user, sessionId, refreshToken),
      };
    });
  },

  async refresh(refreshToken: string, correlationId: string) {
    const outcome = await store.runInTransaction((state) => {
      const tokenHash = sha256(refreshToken);
      const existing = Array.from(state.sessions.values()).find((s) => s.refreshTokenHash === tokenHash);
      if (!existing) {
        return { kind: 'INVALID' as const };
      }

      // Replay detection: if a rotated/revoked token is reused, revoke entire family and COMMIT that revocation!
      if (existing.revokedAt) {
        for (const s of state.sessions.values()) {
          if (s.tokenFamily === existing.tokenFamily && !s.revokedAt) {
            s.revokedAt = new Date().toISOString();
            s.revokedReason = 'REFRESH_TOKEN_REUSE_DETECTED';
          }
        }
        store.addAuditEvent(state, {
          actorUserId: existing.userId,
          action: 'REFRESH_TOKEN_REUSE_DETECTED',
          resourceType: 'SESSION',
          resourceId: existing.id,
          correlationId,
          outcome: 'DENIED',
          metadataJson: { tokenFamily: existing.tokenFamily },
        });
        return { kind: 'REUSE_DETECTED' as const };
      }

      if (new Date(existing.expiresAt).getTime() <= Date.now()) {
        return { kind: 'EXPIRED' as const };
      }

      const user = state.users.get(existing.userId);
      if (!user || !user.isActive) {
        return { kind: 'INACTIVE' as const };
      }

      // Rotate refresh token
      const now = new Date();
      existing.revokedAt = now.toISOString();
      existing.revokedReason = 'ROTATED';

      const newSessionId = crypto.randomUUID();
      const newRefreshToken = crypto.randomBytes(32).toString('hex');
      state.sessions.set(newSessionId, {
        id: newSessionId,
        userId: user.id,
        refreshTokenHash: sha256(newRefreshToken),
        tokenFamily: existing.tokenFamily,
        reauthenticatedAt: existing.reauthenticatedAt,
        expiresAt: new Date(now.getTime() + env.jwtRefreshTtlSeconds * 1000).toISOString(),
        createdAt: now.toISOString(),
      });

      return {
        kind: 'OK' as const,
        payload: {
          user: sanitizeUser(user),
          ...issueTokens(user, newSessionId, newRefreshToken),
        },
      };
    });

    if (outcome.kind === 'INVALID') throw new UnauthorizedError('Invalid refresh token');
    if (outcome.kind === 'REUSE_DETECTED') {
      throw new UnauthorizedError('Refresh token reuse detected; session family revoked');
    }
    if (outcome.kind === 'EXPIRED') throw new UnauthorizedError('Refresh token expired');
    if (outcome.kind === 'INACTIVE') throw new UnauthorizedError('Account inactive');
    return outcome.payload;
  },

  async logout(sessionId: string, userId: string, correlationId: string) {
    return store.runInTransaction((state) => {
      const session = state.sessions.get(sessionId);
      if (session && session.userId === userId && !session.revokedAt) {
        session.revokedAt = new Date().toISOString();
        session.revokedReason = 'USER_LOGOUT';
      }
      store.addAuditEvent(state, {
        actorUserId: userId,
        action: 'LOGOUT',
        resourceType: 'SESSION',
        resourceId: sessionId,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: {},
      });
      return { loggedOut: true };
    });
  },

  async reauthenticate(userId: string, sessionId: string, password: string, correlationId: string) {
    return store.runInTransaction((state) => {
      const user = state.users.get(userId);
      const session = state.sessions.get(sessionId);
      if (!user || !session || session.revokedAt) {
        throw new UnauthorizedError('Invalid session');
      }
      if (!verifyPassword(password, user.passwordHash)) {
        store.addAuditEvent(state, {
          actorUserId: userId,
          actorRole: user.role,
          action: 'REAUTH_FAILED',
          resourceType: 'SESSION',
          resourceId: sessionId,
          correlationId,
          outcome: 'FAILURE',
          metadataJson: {},
        });
        throw new UnauthorizedError('Invalid password for re-authentication');
      }
      session.reauthenticatedAt = new Date().toISOString();
      store.addAuditEvent(state, {
        actorUserId: userId,
        actorRole: user.role,
        action: 'REAUTH_SUCCESS',
        resourceType: 'SESSION',
        resourceId: sessionId,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: {},
      });
      return { reauthenticatedAt: session.reauthenticatedAt, validForSeconds: env.reauthTtlSeconds };
    });
  },

  getProfile(userId: string) {
    const user = store.state.users.get(userId);
    if (!user) throw new NotFoundError('User not found');
    return sanitizeUser(user);
  },

  updateProfile(userId: string, updates: { fullName?: string; phone?: string; country?: string }) {
    const user = store.state.users.get(userId);
    if (!user) throw new NotFoundError('User not found');
    if (updates.fullName !== undefined) {
      if (updates.fullName.trim().length < 2) throw new ValidationError('Full name too short');
      user.fullName = updates.fullName.trim();
    }
    if (updates.phone !== undefined) user.phone = updates.phone.trim();
    if (updates.country !== undefined) user.country = updates.country.trim().toUpperCase();
    return sanitizeUser(user);
  },
};
