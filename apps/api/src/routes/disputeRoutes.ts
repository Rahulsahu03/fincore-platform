import crypto from 'crypto';
import { Router } from 'express';
import { DisputeStatus, UserRole } from '@fincore/shared-types';
import {
  addDisputeNoteSchema,
  createDisputeSchema,
  updateDisputeStatusSchema,
} from '@fincore/validation';
import { authenticate, requirePermission } from '../middleware/auth';
import { store } from '../store';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const disputeRouter = Router();

disputeRouter.use(authenticate);

disputeRouter.get('/', (req, res) => {
  const isStaff = req.user!.role !== UserRole.CUSTOMER;
  let disputes = Array.from(store.state.disputes.values());
  if (!isStaff) {
    disputes = disputes.filter((d) => d.userId === req.user!.id);
  }
  return sendSuccess(res, 200, disputes);
});

disputeRouter.get('/:id', (req, res, next) => {
  try {
    const dispute = store.state.disputes.get(req.params.id);
    if (!dispute) throw new NotFoundError('Dispute not found');
    const isStaff = req.user!.role !== UserRole.CUSTOMER;
    if (!isStaff && dispute.userId !== req.user!.id) {
      throw new ForbiddenError('Access denied to another customer dispute');
    }
    const notes = store.state.disputeNotes.filter(
      (n) => n.disputeId === dispute.id && (isStaff || !n.isInternal)
    );
    return sendSuccess(res, 200, { ...dispute, notes });
  } catch (err) {
    return next(err);
  }
});

disputeRouter.post('/', requirePermission('dispute:create:own'), async (req, res, next) => {
  try {
    const parsed = createDisputeSchema.parse(req.body);
    const dispute = await store.runInTransaction((state) => {
      if (parsed.transferId) {
        const t = state.transfers.get(parsed.transferId);
        if (!t) throw new NotFoundError('Referenced transfer not found');
        if (t.userId !== req.user!.id) throw new ForbiddenError('Not transfer owner');
      }
      if (parsed.paymentIntentId) {
        const p = state.paymentIntents.get(parsed.paymentIntentId);
        if (!p) throw new NotFoundError('Referenced payment intent not found');
        if (p.userId !== req.user!.id) throw new ForbiddenError('Not payment owner');
      }

      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const rec = {
        id,
        userId: req.user!.id,
        transferId: parsed.transferId,
        paymentIntentId: parsed.paymentIntentId,
        reasonCode: parsed.reasonCode,
        description: parsed.description,
        status: DisputeStatus.OPEN,
        createdAt: now,
        updatedAt: now,
      };
      state.disputes.set(id, rec);
      store.addAuditEvent(state, {
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        action: 'DISPUTE_OPENED',
        resourceType: 'DISPUTE',
        resourceId: id,
        correlationId: res.locals.requestId,
        outcome: 'SUCCESS',
        metadataJson: { reasonCode: parsed.reasonCode },
      });
      return rec;
    });

    return sendSuccess(res, 201, dispute);
  } catch (err) {
    return next(err);
  }
});

disputeRouter.patch('/:id/status', requirePermission('dispute:investigate'), async (req, res, next) => {
  try {
    const parsed = updateDisputeStatusSchema.parse(req.body);
    const dispute = store.state.disputes.get(req.params.id);
    if (!dispute) throw new NotFoundError('Dispute not found');

    if (
      (parsed.status === DisputeStatus.RESOLVED_REFUNDED ||
        parsed.status === DisputeStatus.RESOLVED_REJECTED) &&
      req.user!.role !== UserRole.FINANCE_ADMIN
    ) {
      throw new ForbiddenError('Only Finance Administrator can finalize dispute resolution');
    }

    dispute.status = parsed.status;
    if (parsed.resolutionNote) dispute.resolutionNote = parsed.resolutionNote;
    dispute.assignedTo = req.user!.id;
    dispute.updatedAt = new Date().toISOString();

    store.addAuditEvent(store.state, {
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'DISPUTE_STATUS_UPDATED',
      resourceType: 'DISPUTE',
      resourceId: dispute.id,
      correlationId: res.locals.requestId,
      outcome: 'SUCCESS',
      metadataJson: { status: parsed.status },
    });

    return sendSuccess(res, 200, dispute);
  } catch (err) {
    return next(err);
  }
});

disputeRouter.post('/:id/notes', requirePermission('dispute:investigate'), (req, res, next) => {
  try {
    const parsed = addDisputeNoteSchema.parse(req.body);
    const dispute = store.state.disputes.get(req.params.id);
    if (!dispute) throw new NotFoundError('Dispute not found');
    const note = {
      id: crypto.randomUUID(),
      disputeId: dispute.id,
      authorId: req.user!.id,
      note: parsed.note,
      isInternal: parsed.isInternal,
      createdAt: new Date().toISOString(),
    };
    store.state.disputeNotes.push(note);
    return sendSuccess(res, 201, note);
  } catch (err) {
    return next(err);
  }
});
