import crypto from 'crypto';
import { PaymentIntentStatus, ReconciliationStatus } from '@fincore/shared-types';
import { ReconciliationRecordItem, store } from '../store';

export const reconciliationService = {
  async runReconciliation(actorUserId: string, correlationId: string) {
    return store.runInTransaction((state) => {
      const runId = crypto.randomUUID();
      const now = new Date().toISOString();
      const items: ReconciliationRecordItem[] = [];

      const events = Array.from(state.providerEvents.values());
      const eventsByIntent = new Map<string, typeof events>();
      for (const ev of events) {
        if (ev.paymentIntentId) {
          const list = eventsByIntent.get(ev.paymentIntentId) || [];
          list.push(ev);
          eventsByIntent.set(ev.paymentIntentId, list);
        } else {
          items.push({
            id: crypto.randomUUID(),
            runId,
            providerEventId: ev.providerEventId,
            status: ReconciliationStatus.UNMATCHED_TRANSACTION,
            providerAmountMinor: ev.amountMinor,
            currency: ev.currency,
            details: `Provider event ${ev.providerEventId} has no linked internal payment intent`,
            resolved: false,
            createdAt: now,
          });
        }
      }

      for (const pi of state.paymentIntents.values()) {
        const linked = eventsByIntent.get(pi.id) || [];
        if (pi.status === PaymentIntentStatus.SUCCEEDED && linked.length === 0) {
          items.push({
            id: crypto.randomUUID(),
            runId,
            paymentIntentId: pi.id,
            status: ReconciliationStatus.MISSING_PROVIDER_EVENT,
            internalAmountMinor: pi.amountMinor,
            currency: pi.currency,
            details: `Succeeded payment intent ${pi.id} is missing a provider confirmation event`,
            resolved: false,
            createdAt: now,
          });
          continue;
        }

        if (linked.length > 1) {
          items.push({
            id: crypto.randomUUID(),
            runId,
            paymentIntentId: pi.id,
            providerEventId: linked.map((l) => l.providerEventId).join(','),
            status: ReconciliationStatus.DUPLICATE_PROVIDER_EVENT,
            internalAmountMinor: pi.amountMinor,
            currency: pi.currency,
            details: `Multiple provider events (${linked.length}) reference payment intent ${pi.id}`,
            resolved: false,
            createdAt: now,
          });
          continue;
        }

        if (linked.length === 1) {
          const ev = linked[0];
          if (ev.currency !== pi.currency) {
            items.push({
              id: crypto.randomUUID(),
              runId,
              paymentIntentId: pi.id,
              providerEventId: ev.providerEventId,
              status: ReconciliationStatus.CURRENCY_MISMATCH,
              internalAmountMinor: pi.amountMinor,
              providerAmountMinor: ev.amountMinor,
              currency: pi.currency,
              details: `Currency mismatch: internal=${pi.currency}, provider=${ev.currency}`,
              resolved: false,
              createdAt: now,
            });
          } else if (ev.amountMinor !== pi.amountMinor) {
            items.push({
              id: crypto.randomUUID(),
              runId,
              paymentIntentId: pi.id,
              providerEventId: ev.providerEventId,
              status: ReconciliationStatus.AMOUNT_MISMATCH,
              internalAmountMinor: pi.amountMinor,
              providerAmountMinor: ev.amountMinor,
              currency: pi.currency,
              details: `Amount mismatch: internal=${pi.amountMinor}, provider=${ev.amountMinor}`,
              resolved: false,
              createdAt: now,
            });
          } else {
            items.push({
              id: crypto.randomUUID(),
              runId,
              paymentIntentId: pi.id,
              providerEventId: ev.providerEventId,
              status: ReconciliationStatus.MATCHED,
              internalAmountMinor: pi.amountMinor,
              providerAmountMinor: ev.amountMinor,
              currency: pi.currency,
              details: 'Internal ledger and provider event reconciled cleanly',
              resolved: true,
              createdAt: now,
            });
          }
        }
      }

      // Check failed settlements
      for (const s of state.settlements) {
        if (s.status === 'FAILED') {
          items.push({
            id: crypto.randomUUID(),
            runId,
            transferId: s.transferId,
            paymentIntentId: s.paymentIntentId,
            status: ReconciliationStatus.FAILED_SETTLEMENT,
            internalAmountMinor: s.amountMinor,
            currency: s.currency,
            details: `Failed settlement (${s.id}): ${s.failureReason || 'Unknown provider error'}`,
            resolved: false,
            createdAt: now,
          });
        }
      }

      state.reconciliationRecords.unshift(...items);

      store.addAuditEvent(state, {
        actorUserId,
        action: 'RECONCILIATION_RUN_COMPLETED',
        resourceType: 'RECONCILIATION',
        resourceId: runId,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { totalItems: items.length },
      });

      const summary = {
        runId,
        totalChecked: items.length,
        matched: items.filter((i) => i.status === ReconciliationStatus.MATCHED).length,
        discrepancies: items.filter((i) => i.status !== ReconciliationStatus.MATCHED).length,
        items,
      };
      return summary;
    });
  },
};
