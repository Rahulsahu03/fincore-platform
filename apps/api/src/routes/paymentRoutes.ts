import { Router } from 'express';
import { CurrencyCode, UserRole } from '@fincore/shared-types';
import { confirmPaymentIntentSchema, createPaymentIntentSchema } from '@fincore/validation';
import { authenticate, requirePermission } from '../middleware/auth';
import { requireIdempotencyKey } from '../middleware/idempotency';
import { paymentService } from '../services/paymentService';
import { store } from '../store';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const paymentRouter = Router();

// Signed webhook endpoint (HMAC-SHA256 verified, no JWT required)
paymentRouter.post('/webhooks/sandbox', async (req, res, next) => {
  try {
    const signature = req.header('x-fincore-signature') || '';
    const timestamp = req.header('x-fincore-timestamp') || '';
    const rawBody =
      typeof (req as unknown as { rawBody?: string }).rawBody === 'string'
        ? (req as unknown as { rawBody: string }).rawBody
        : JSON.stringify(req.body);

    const result = await paymentService.handleProviderWebhook(
      {
        rawBody,
        signature,
        timestamp,
        providerName: req.body.providerName || 'FINCORE_SANDBOX_PAY',
        providerEventId: req.body.providerEventId,
        eventType: req.body.eventType,
        paymentIntentId: req.body.paymentIntentId,
        amountMinor: Number(req.body.amountMinor || 0),
        currency: (req.body.currency as CurrencyCode) || CurrencyCode.USD,
        payload: req.body,
      },
      res.locals.requestId
    );
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});

paymentRouter.use(authenticate);

paymentRouter.get('/intents', (req, res) => {
  const isStaff = req.user!.role !== UserRole.CUSTOMER;
  let list = Array.from(store.state.paymentIntents.values());
  if (!isStaff) {
    list = list.filter((p) => p.userId === req.user!.id);
  }
  return sendSuccess(res, 200, list);
});

paymentRouter.get('/intents/:id', (req, res, next) => {
  try {
    const pi = store.state.paymentIntents.get(req.params.id);
    if (!pi) throw new NotFoundError('Payment intent not found');
    if (req.user!.role === UserRole.CUSTOMER && pi.userId !== req.user!.id) {
      throw new ForbiddenError('Access denied');
    }
    return sendSuccess(res, 200, pi);
  } catch (err) {
    return next(err);
  }
});

paymentRouter.post('/intents', requirePermission('payment:create:own'), async (req, res, next) => {
  try {
    const idempotencyKey = requireIdempotencyKey(req);
    const parsed = createPaymentIntentSchema.parse(req.body);
    const result = await paymentService.createPaymentIntent(
      { userId: req.user!.id, ...parsed, idempotencyKey },
      res.locals.requestId
    );
    return sendSuccess(res, result.idempotentReplay ? 200 : 201, result);
  } catch (err) {
    return next(err);
  }
});

paymentRouter.post('/intents/:id/confirm', requirePermission('payment:create:own'), async (req, res, next) => {
  try {
    const parsed = confirmPaymentIntentSchema.parse(req.body || {});
    const result = await paymentService.confirmPaymentIntent(
      req.params.id,
      req.user!.id,
      parsed.simulateOutcome,
      res.locals.requestId
    );
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});
