import { Router } from 'express';
import { UserRole } from '@fincore/shared-types';
import { createTransferSchema, paginationQuerySchema } from '@fincore/validation';
import { authenticate, requirePermission } from '../middleware/auth';
import { requireIdempotencyKey } from '../middleware/idempotency';
import { transferEngine } from '../services/transferEngine';
import { store } from '../store';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const transferRouter = Router();

transferRouter.use(authenticate);

transferRouter.get('/', (req, res, next) => {
  try {
    const query = paginationQuerySchema.parse(req.query);
    const isStaff = req.user!.role !== UserRole.CUSTOMER;
    let transfers = Array.from(store.state.transfers.values());
    if (!isStaff) {
      transfers = transfers.filter((t) => t.userId === req.user!.id);
    }
    if (query.status) {
      transfers = transfers.filter((t) => t.status === query.status);
    }
    if (query.search) {
      const s = query.search.toLowerCase();
      transfers = transfers.filter(
        (t) => t.description.toLowerCase().includes(s) || t.id.toLowerCase().includes(s)
      );
    }
    transfers.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const total = transfers.length;
    const start = (query.page - 1) * query.limit;
    const paged = transfers.slice(start, start + query.limit);

    return sendSuccess(res, 200, paged, { page: query.page, limit: query.limit, total });
  } catch (err) {
    return next(err);
  }
});

transferRouter.get('/:id', (req, res, next) => {
  try {
    const transfer = store.state.transfers.get(req.params.id);
    if (!transfer) throw new NotFoundError('Transfer not found');
    if (req.user!.role === UserRole.CUSTOMER && transfer.userId !== req.user!.id) {
      throw new ForbiddenError('Access denied to another customer transfer');
    }
    const ledgerEntries = transfer.ledgerTransactionId
      ? store.state.ledgerEntries.filter((e) => e.ledgerTransactionId === transfer.ledgerTransactionId)
      : [];
    return sendSuccess(res, 200, { ...transfer, ledgerEntries });
  } catch (err) {
    return next(err);
  }
});

transferRouter.post('/', requirePermission('transfer:create:own'), async (req, res, next) => {
  try {
    const idempotencyKey = requireIdempotencyKey(req);
    const parsed = createTransferSchema.parse(req.body);
    const { transfer, idempotentReplay } = await transferEngine.createTransfer(
      {
        userId: req.user!.id,
        ...parsed,
        idempotencyKey,
      },
      res.locals.requestId
    );
    return sendSuccess(res, idempotentReplay ? 200 : 201, {
      ...transfer,
      idempotentReplay,
    });
  } catch (err) {
    return next(err);
  }
});

transferRouter.post('/:id/confirm', requirePermission('transfer:create:own'), async (req, res, next) => {
  try {
    const transfer = await transferEngine.confirmHeldTransfer(
      req.params.id,
      req.user!.id,
      res.locals.requestId
    );
    return sendSuccess(res, 200, transfer);
  } catch (err) {
    return next(err);
  }
});

transferRouter.post('/:id/cancel', requirePermission('transfer:cancel:own'), async (req, res, next) => {
  try {
    const transfer = await transferEngine.cancelHeldTransfer(
      req.params.id,
      req.user!.id,
      res.locals.requestId
    );
    return sendSuccess(res, 200, transfer);
  } catch (err) {
    return next(err);
  }
});
