import crypto from 'crypto';
import { Router } from 'express';
import { createBeneficiarySchema, updateBeneficiarySchema } from '@fincore/validation';
import { authenticate, requirePermission } from '../middleware/auth';
import { store } from '../store';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const beneficiaryRouter = Router();

beneficiaryRouter.use(authenticate, requirePermission('beneficiary:manage:own'));

beneficiaryRouter.get('/', (req, res) => {
  const list = Array.from(store.state.beneficiaries.values()).filter(
    (b) => b.userId === req.user!.id && b.isActive
  );
  return sendSuccess(res, 200, list);
});

beneficiaryRouter.post('/', async (req, res, next) => {
  try {
    const parsed = createBeneficiarySchema.parse(req.body);
    const beneficiary = await store.runInTransaction((state) => {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const record = {
        id,
        userId: req.user!.id,
        alias: parsed.alias,
        recipientName: parsed.recipientName,
        recipientEmail: parsed.recipientEmail,
        bankCode: parsed.bankCode,
        accountNumberLast4: parsed.accountNumberLast4,
        currency: parsed.currency,
        targetWalletId: parsed.targetWalletId,
        isVerified: true, // Instant simulated micro-verification in educational sandbox
        verifiedAt: now,
        isActive: true,
        createdAt: now,
      };
      state.beneficiaries.set(id, record);
      return record;
    });
    return sendSuccess(res, 201, beneficiary);
  } catch (err) {
    return next(err);
  }
});

beneficiaryRouter.patch('/:id', async (req, res, next) => {
  try {
    const parsed = updateBeneficiarySchema.parse(req.body);
    const ben = store.state.beneficiaries.get(req.params.id);
    if (!ben) throw new NotFoundError('Beneficiary not found');
    if (ben.userId !== req.user!.id) throw new ForbiddenError('Not beneficiary owner');
    if (parsed.alias !== undefined) ben.alias = parsed.alias;
    if (parsed.recipientName !== undefined) ben.recipientName = parsed.recipientName;
    if (parsed.isActive !== undefined) ben.isActive = parsed.isActive;
    return sendSuccess(res, 200, ben);
  } catch (err) {
    return next(err);
  }
});

beneficiaryRouter.delete('/:id', (req, res, next) => {
  try {
    const ben = store.state.beneficiaries.get(req.params.id);
    if (!ben) throw new NotFoundError('Beneficiary not found');
    if (ben.userId !== req.user!.id) throw new ForbiddenError('Not beneficiary owner');
    ben.isActive = false;
    return sendSuccess(res, 200, { id: ben.id, deleted: true });
  } catch (err) {
    return next(err);
  }
});

beneficiaryRouter.post('/:id/verify', (req, res, next) => {
  try {
    const ben = store.state.beneficiaries.get(req.params.id);
    if (!ben) throw new NotFoundError('Beneficiary not found');
    if (ben.userId !== req.user!.id) throw new ForbiddenError('Not beneficiary owner');
    ben.isVerified = true;
    ben.verifiedAt = new Date().toISOString();
    return sendSuccess(res, 200, ben);
  } catch (err) {
    return next(err);
  }
});
