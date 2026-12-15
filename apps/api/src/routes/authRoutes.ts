import { Router } from 'express';
import {
  loginSchema,
  mfaVerifySchema,
  reauthSchema,
  refreshTokenSchema,
  registerSchema,
} from '@fincore/validation';
import { authenticate, requirePermission } from '../middleware/auth';
import { authService } from '../services/authService';
import { sendSuccess } from '../utils/response';

export const authRouter = Router();

authRouter.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const result = await authService.register(parsed, res.locals.requestId);
    return sendSuccess(res, 201, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const result = await authService.login(parsed, res.locals.requestId);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/mfa/verify', async (req, res, next) => {
  try {
    const parsed = mfaVerifySchema.parse(req.body);
    const result = await authService.verifyMfa(parsed, res.locals.requestId);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/refresh', async (req, res, next) => {
  try {
    const parsed = refreshTokenSchema.parse(req.body);
    const result = await authService.refresh(parsed.refreshToken, res.locals.requestId);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/logout', authenticate, async (req, res, next) => {
  try {
    const result = await authService.logout(req.user!.sessionId, req.user!.id, res.locals.requestId);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.post('/reauthenticate', authenticate, async (req, res, next) => {
  try {
    const parsed = reauthSchema.parse(req.body);
    const result = await authService.reauthenticate(
      req.user!.id,
      req.user!.sessionId,
      parsed.password,
      res.locals.requestId
    );
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});

authRouter.get('/profile', authenticate, requirePermission('profile:read'), (req, res, next) => {
  try {
    const profile = authService.getProfile(req.user!.id);
    return sendSuccess(res, 200, profile);
  } catch (err) {
    return next(err);
  }
});

authRouter.patch('/profile', authenticate, requirePermission('profile:update'), (req, res, next) => {
  try {
    const profile = authService.updateProfile(req.user!.id, {
      fullName: req.body.fullName,
      phone: req.body.phone,
      country: req.body.country,
    });
    return sendSuccess(res, 200, profile);
  } catch (err) {
    return next(err);
  }
});
