import { Router } from 'express';
import {
  refundSchema,
  reversalSchema,
  updateRiskAlertSchema,
  updateUserRoleSchema,
} from '@fincore/validation';
import { authenticate, requirePermission, requireRecentReauth } from '../middleware/auth';
import { requireIdempotencyKey } from '../middleware/idempotency';
import { analyzeRiskViaAnalyticsService, fetchAnalyticsHealth } from '../services/analyticsClient';
import { incidentService } from '../services/incidentService';
import { paymentService } from '../services/paymentService';
import { reconciliationService } from '../services/reconciliationService';
import { transferEngine } from '../services/transferEngine';
import { store } from '../store';
import { NotFoundError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const operationsRouter = Router();

operationsRouter.use(authenticate);

// Notifications for current user
operationsRouter.get('/notifications', (req, res) => {
  const list = store.state.notifications.filter((n) => n.userId === req.user!.id);
  return sendSuccess(res, 200, list);
});

// Refunds (Finance Admin + Reauthentication)
operationsRouter.post(
  '/refunds',
  requirePermission('refund:execute'),
  requireRecentReauth,
  async (req, res, next) => {
    try {
      const idempotencyKey = requireIdempotencyKey(req);
      const parsed = refundSchema.parse(req.body);
      const result = await paymentService.refundPaymentIntent(
        {
          ...parsed,
          processedBy: req.user!.id,
          idempotencyKey,
        },
        res.locals.requestId
      );
      return sendSuccess(res, result.idempotentReplay ? 200 : 201, result);
    } catch (err) {
      return next(err);
    }
  }
);

// Reversals (Finance Admin + Reauthentication)
operationsRouter.post(
  '/reversals',
  requirePermission('reversal:execute'),
  requireRecentReauth,
  async (req, res, next) => {
    try {
      const idempotencyKey = requireIdempotencyKey(req);
      const parsed = reversalSchema.parse(req.body);
      const result = await transferEngine.reverseTransfer(
        {
          ...parsed,
          processedBy: req.user!.id,
          idempotencyKey,
        },
        res.locals.requestId
      );
      return sendSuccess(res, result.idempotentReplay ? 200 : 201, result);
    } catch (err) {
      return next(err);
    }
  }
);

// Settlements
operationsRouter.get('/settlements', requirePermission('settlement:manage'), (_req, res) => {
  return sendSuccess(res, 200, store.state.settlements);
});

// Reconciliation
operationsRouter.post('/reconciliation/run', requirePermission('reconciliation:run'), async (req, res, next) => {
  try {
    const summary = await reconciliationService.runReconciliation(req.user!.id, res.locals.requestId);
    return sendSuccess(res, 200, summary);
  } catch (err) {
    return next(err);
  }
});

operationsRouter.get('/reconciliation/records', requirePermission('reconciliation:read'), (_req, res) => {
  return sendSuccess(res, 200, store.state.reconciliationRecords);
});

// Ledger explorer & invariant check
operationsRouter.get('/ledger', requirePermission('ledger:read:all'), (_req, res) => {
  const transactions = Array.from(store.state.ledgerTransactions.values());
  const accounts = Array.from(store.state.financialAccounts.values());
  const invariant = incidentService.verifyGlobalLedgerInvariant();
  return sendSuccess(res, 200, {
    invariant,
    accounts,
    transactions,
    entries: store.state.ledgerEntries,
  });
});

// Risk alerts
operationsRouter.get('/risk-alerts', requirePermission('risk:read'), (_req, res) => {
  const alerts = Array.from(store.state.riskAlerts.values());
  return sendSuccess(res, 200, {
    decisionSupportNotice:
      'FinCore risk scores are decision-support indicators based on synthetic velocity and pattern checks, never proof of fraud.',
    alerts,
  });
});

operationsRouter.patch('/risk-alerts/:id', requirePermission('risk:investigate'), (req, res, next) => {
  try {
    const parsed = updateRiskAlertSchema.parse(req.body);
    const alert = store.state.riskAlerts.get(req.params.id);
    if (!alert) throw new NotFoundError('Risk alert not found');
    alert.status = parsed.status;
    alert.investigationNotes = parsed.investigationNotes;
    alert.reviewedBy = req.user!.id;
    alert.updatedAt = new Date().toISOString();

    store.addAuditEvent(store.state, {
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'RISK_ALERT_UPDATED',
      resourceType: 'RISK_ALERT',
      resourceId: alert.id,
      correlationId: res.locals.requestId,
      outcome: 'SUCCESS',
      metadataJson: { status: parsed.status },
    });

    return sendSuccess(res, 200, alert);
  } catch (err) {
    return next(err);
  }
});

// Financial & Operations Reports
operationsRouter.get('/reports/summary', requirePermission('report:operations:read'), async (_req, res) => {
  const transfers = Array.from(store.state.transfers.values());
  const payments = Array.from(store.state.paymentIntents.values());
  const totalTransferVolumeMinor = transfers.reduce((s, t) => s + t.amountMinor, 0);
  const totalFeeRevenueMinor = transfers.reduce((s, t) => s + t.feeMinor, 0);
  const totalPaymentTopUpsMinor = payments
    .filter((p) => p.status === 'SUCCEEDED')
    .reduce((s, p) => s + p.amountMinor, 0);
  const analyticsStatus = await fetchAnalyticsHealth();

  return sendSuccess(res, 200, {
    simulated: true,
    totalUsers: store.state.users.size,
    totalWallets: store.state.wallets.size,
    totalTransfers: transfers.length,
    totalTransferVolumeMinor,
    totalFeeRevenueMinor,
    totalPaymentTopUpsMinor,
    openDisputes: Array.from(store.state.disputes.values()).filter((d) => d.status === 'OPEN').length,
    openRiskAlerts: Array.from(store.state.riskAlerts.values()).filter((r) => r.status === 'OPEN').length,
    analyticsService: analyticsStatus,
    ledgerInvariant: incidentService.verifyGlobalLedgerInvariant(),
  });
});

operationsRouter.post('/risk-alerts/analyze', requirePermission('risk:read'), async (req, res, next) => {
  try {
    const userId = String(req.body.userId || req.user!.id);
    const observations = Array.from(store.state.transfers.values())
      .filter((t) => t.userId === userId)
      .slice(-10)
      .map((t) => ({
        transaction_id: t.id,
        user_id: t.userId,
        amount: (t.amountMinor / 100).toFixed(2),
        currency: t.currency,
        beneficiary_id: t.beneficiaryId,
        minutes_since_prev_tx: 5,
        is_new_beneficiary: false,
      }));
    const result = await analyzeRiskViaAnalyticsService(userId, observations, res.locals.requestId);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});

// Audit Trail (Platform Admin)
operationsRouter.get('/audit-events', requirePermission('audit:read'), (_req, res) => {
  return sendSuccess(res, 200, store.state.auditEvents.slice(0, 200));
});

// User & Role Management (Platform Admin)
operationsRouter.get('/users', requirePermission('user:manage'), (_req, res) => {
  const users = Array.from(store.state.users.values()).map(({ passwordHash: _, ...rest }) => rest);
  return sendSuccess(res, 200, users);
});

operationsRouter.patch('/users/:id/role', requirePermission('user:manage'), (req, res, next) => {
  try {
    const parsed = updateUserRoleSchema.parse(req.body);
    const user = store.state.users.get(req.params.id);
    if (!user) throw new NotFoundError('User not found');
    user.role = parsed.role;
    if (parsed.isActive !== undefined) user.isActive = parsed.isActive;
    store.addAuditEvent(store.state, {
      actorUserId: req.user!.id,
      actorRole: req.user!.role,
      action: 'USER_ROLE_UPDATED',
      resourceType: 'USER',
      resourceId: user.id,
      correlationId: res.locals.requestId,
      outcome: 'SUCCESS',
      metadataJson: { newRole: parsed.role, isActive: user.isActive },
    });
    const { passwordHash: _, ...safe } = user;
    return sendSuccess(res, 200, safe);
  } catch (err) {
    return next(err);
  }
});

// Controlled Incident Simulation (Platform Admin)
operationsRouter.post('/incidents/simulate', requirePermission('incident:simulate'), async (req, res, next) => {
  try {
    const scenario = req.body.scenario;
    const result = await incidentService.triggerScenario(scenario, req.user!.id, res.locals.requestId);
    return sendSuccess(res, 200, result);
  } catch (err) {
    return next(err);
  }
});
