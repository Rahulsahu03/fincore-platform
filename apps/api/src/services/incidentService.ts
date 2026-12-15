import crypto from 'crypto';
import {
  CurrencyCode,
  LedgerEntryDirection,
  PaymentIntentStatus,
  RiskAlertStatus,
  RiskSeverity,
} from '@fincore/shared-types';
import { store } from '../store';
import { LedgerIntegrityError } from '../utils/errors';

export type IncidentScenario =
  | 'UNBALANCED_LEDGER_ATTEMPT'
  | 'MISMATCHED_SETTLEMENT'
  | 'FAILED_SETTLEMENT'
  | 'HIGH_LATENCY'
  | 'SUSPICIOUS_ACTIVITY_ALERT'
  | 'AI_PROVIDER_OUTAGE'
  | 'RESET_SIMULATION';

export const incidentService = {
  verifyGlobalLedgerInvariant() {
    const entriesByTx = new Map<string, { debit: number; credit: number }>();
    let globalDebit = 0;
    let globalCredit = 0;

    for (const entry of store.state.ledgerEntries) {
      const bucket = entriesByTx.get(entry.ledgerTransactionId) || { debit: 0, credit: 0 };
      if (entry.direction === LedgerEntryDirection.DEBIT) {
        bucket.debit += entry.amountMinor;
        globalDebit += entry.amountMinor;
      } else {
        bucket.credit += entry.amountMinor;
        globalCredit += entry.amountMinor;
      }
      entriesByTx.set(entry.ledgerTransactionId, bucket);
    }

    const unbalancedTxIds: string[] = [];
    for (const [txId, totals] of entriesByTx.entries()) {
      if (totals.debit !== totals.credit) {
        unbalancedTxIds.push(txId);
      }
    }

    return {
      balanced: unbalancedTxIds.length === 0 && globalDebit === globalCredit,
      totalTransactions: store.state.ledgerTransactions.size,
      totalEntries: store.state.ledgerEntries.length,
      globalDebitMinor: globalDebit,
      globalCreditMinor: globalCredit,
      unbalancedTxIds,
    };
  },

  async triggerScenario(scenario: IncidentScenario, actorUserId: string, correlationId: string) {
    const now = new Date().toISOString();

    if (scenario === 'UNBALANCED_LEDGER_ATTEMPT') {
      let rejected = false;
      let errorMessage = '';
      try {
        await store.runInTransaction((state) => {
          const accounts = Array.from(state.financialAccounts.values());
          store.postLedgerTransaction(state, {
            referenceType: 'INCIDENT_DRILL',
            referenceId: 'unbalanced-test',
            description: 'Simulated unbalanced posting attempt',
            currency: CurrencyCode.USD,
            idempotencyKey: `inc-unbalanced-${Date.now()}`,
            createdBy: actorUserId,
            entries: [
              { accountId: accounts[0].id, direction: LedgerEntryDirection.DEBIT, amountMinor: 5000 },
              { accountId: accounts[1].id, direction: LedgerEntryDirection.CREDIT, amountMinor: 4500 },
            ],
          });
        });
      } catch (err) {
        rejected = err instanceof LedgerIntegrityError;
        errorMessage = err instanceof Error ? err.message : String(err);
      }

      const invariant = this.verifyGlobalLedgerInvariant();
      return {
        scenario,
        contained: rejected && invariant.balanced,
        detail: errorMessage,
        ledgerInvariant: invariant,
      };
    }

    if (scenario === 'MISMATCHED_SETTLEMENT') {
      return store.runInTransaction((state) => {
        const piId = crypto.randomUUID();
        const wallet = Array.from(state.wallets.values())[0];
        state.paymentIntents.set(piId, {
          id: piId,
          userId: wallet.userId,
          walletId: wallet.id,
          amountMinor: 20_000,
          currency: CurrencyCode.USD,
          paymentMethod: 'SIMULATED_CARD',
          status: PaymentIntentStatus.SUCCEEDED,
          providerName: 'FINCORE_SANDBOX_PAY',
          providerIntentId: `pi_inc_${piId.slice(0, 8)}`,
          idempotencyKey: `inc-pi-${piId}`,
          description: 'Incident drill mismatched settlement',
          createdAt: now,
          updatedAt: now,
        });
        const evId = `evt_inc_${piId.slice(0, 8)}`;
        state.providerEvents.set(`FINCORE_SANDBOX_PAY:${evId}`, {
          id: crypto.randomUUID(),
          providerName: 'FINCORE_SANDBOX_PAY',
          providerEventId: evId,
          eventType: 'payment_intent.succeeded',
          paymentIntentId: piId,
          amountMinor: 19_500, // intentional 500 minor mismatch
          currency: CurrencyCode.USD,
          signatureValid: true,
          payloadJson: { simulatedMismatch: true },
          createdAt: now,
        });
        return { scenario, contained: true, paymentIntentId: piId, providerEventId: evId };
      });
    }

    if (scenario === 'FAILED_SETTLEMENT') {
      return store.runInTransaction((state) => {
        const sId = crypto.randomUUID();
        state.settlements.push({
          id: sId,
          amountMinor: 12_500,
          currency: CurrencyCode.USD,
          status: 'FAILED',
          failureReason: 'SIMULATED_CLEARING_RAIL_TIMEOUT',
          createdAt: now,
        });
        return { scenario, contained: true, settlementId: sId };
      });
    }

    if (scenario === 'HIGH_LATENCY') {
      store.state.systemConfig.highLatencyMs = 600;
      return { scenario, activeHighLatencyMs: 600 };
    }

    if (scenario === 'SUSPICIOUS_ACTIVITY_ALERT') {
      const alertId = crypto.randomUUID();
      store.state.riskAlerts.set(alertId, {
        id: alertId,
        entityType: 'WALLET',
        entityId: '30000000-0000-4000-8000-000000000001',
        userId: '10000000-0000-4000-8000-000000000001',
        riskScore: 88,
        severity: RiskSeverity.HIGH,
        status: RiskAlertStatus.OPEN,
        ruleTriggered: 'INCIDENT_VELOCITY_SPIKE',
        summary:
          'Simulated high-velocity spike detected for incident drill. Decision-support alert only.',
        isDecisionSupport: true,
        createdAt: now,
        updatedAt: now,
      });
      return { scenario, alertId };
    }

    if (scenario === 'AI_PROVIDER_OUTAGE') {
      store.state.systemConfig.simulateAiOutage = true;
      store.addAuditEvent(store.state, {
        actorUserId,
        action: 'INCIDENT_AI_OUTAGE_SIMULATED',
        resourceType: 'SYSTEM_CONFIG',
        resourceId: 'ai-gateway',
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { simulateAiOutage: true },
      });
      return { scenario, simulateAiOutage: true, fallbackActive: true };
    }

    // RESET_SIMULATION
    store.state.systemConfig.highLatencyMs = 0;
    store.state.systemConfig.simulateAiOutage = false;
    store.state.systemConfig.simulateDbFailureNextTx = false;
    return { scenario: 'RESET_SIMULATION', recovered: true };
  },
};
