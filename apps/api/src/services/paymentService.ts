import crypto from 'crypto';
import {
  AccountType,
  CurrencyCode,
  LedgerEntryDirection,
  PaymentIntentStatus,
} from '@fincore/shared-types';
import { env } from '../config/env';
import { PaymentIntentRecord, store } from '../store';
import { verifyWebhookSignature } from '../utils/crypto';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../utils/errors';

export const paymentService = {
  async createPaymentIntent(
    input: {
      userId: string;
      walletId: string;
      amountMinor: number;
      currency: CurrencyCode;
      paymentMethod: string;
      description: string;
      idempotencyKey: string;
    },
    correlationId: string
  ): Promise<{ paymentIntent: PaymentIntentRecord; idempotentReplay: boolean }> {
    return store.runInTransaction((state) => {
      const existing = Array.from(state.paymentIntents.values()).find(
        (pi) => pi.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        if (existing.userId !== input.userId || existing.amountMinor !== input.amountMinor) {
          throw new ConflictError('IDEMPOTENCY_KEY_MISMATCH', 'Payment intent idempotency key mismatch');
        }
        return { paymentIntent: existing, idempotentReplay: true };
      }

      const wallet = state.wallets.get(input.walletId);
      if (!wallet) throw new NotFoundError('Wallet not found');
      if (wallet.userId !== input.userId) throw new ForbiddenError('Wallet belongs to another customer');
      if (wallet.currency !== input.currency) {
        throw new ValidationError(`Wallet currency ${wallet.currency} does not match ${input.currency}`);
      }

      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const pi: PaymentIntentRecord = {
        id,
        userId: input.userId,
        walletId: input.walletId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        paymentMethod: input.paymentMethod,
        status: PaymentIntentStatus.REQUIRES_CONFIRMATION,
        providerName: 'FINCORE_SANDBOX_PAY',
        providerIntentId: `pi_sim_${id.slice(0, 12)}`,
        idempotencyKey: input.idempotencyKey,
        description: input.description,
        createdAt: now,
        updatedAt: now,
      };
      state.paymentIntents.set(id, pi);

      store.addAuditEvent(state, {
        actorUserId: input.userId,
        action: 'PAYMENT_INTENT_CREATED',
        resourceType: 'PAYMENT_INTENT',
        resourceId: id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { amountMinor: input.amountMinor, currency: input.currency },
      });

      return { paymentIntent: pi, idempotentReplay: false };
    });
  },

  async confirmPaymentIntent(
    paymentIntentId: string,
    actorUserId: string,
    simulateOutcome: 'SUCCEED' | 'FAIL_INSUFFICIENT' | 'FAIL_TIMEOUT',
    correlationId: string
  ) {
    // Simulated bounded retry loop for transient provider timeout
    let attempts = 0;
    const maxRetries = simulateOutcome === 'FAIL_TIMEOUT' ? Math.min(2, env.providerMaxRetries) : 1;

    while (attempts < maxRetries) {
      attempts += 1;
      if (simulateOutcome === 'FAIL_TIMEOUT' && attempts < maxRetries) {
        await new Promise((r) => setTimeout(r, 15));
        continue;
      }
      break;
    }

    return store.runInTransaction((state) => {
      const pi = state.paymentIntents.get(paymentIntentId);
      if (!pi) throw new NotFoundError('Payment intent not found');
      if (pi.userId !== actorUserId) throw new ForbiddenError('Not payment intent owner');
      if (pi.status === PaymentIntentStatus.SUCCEEDED) {
        return { paymentIntent: pi, attempts, idempotentAlreadySucceeded: true };
      }
      if (pi.status !== PaymentIntentStatus.REQUIRES_CONFIRMATION && pi.status !== PaymentIntentStatus.FAILED) {
        throw new ConflictError('INVALID_PAYMENT_STATE', `Cannot confirm payment in status ${pi.status}`);
      }

      const now = new Date().toISOString();
      if (simulateOutcome === 'FAIL_INSUFFICIENT' || simulateOutcome === 'FAIL_TIMEOUT') {
        pi.status = PaymentIntentStatus.FAILED;
        pi.updatedAt = now;
        state.settlements.push({
          id: crypto.randomUUID(),
          paymentIntentId: pi.id,
          amountMinor: pi.amountMinor,
          currency: pi.currency,
          status: 'FAILED',
          failureReason:
            simulateOutcome === 'FAIL_TIMEOUT'
              ? `SANDBOX_PROVIDER_TIMEOUT after ${attempts} bounded retries`
              : 'SANDBOX_CARD_INSUFFICIENT_FUNDS',
          createdAt: now,
        });
        return { paymentIntent: pi, attempts, idempotentAlreadySucceeded: false };
      }

      // Succeeded: credit customer wallet from provider suspense via balanced double-entry
      const wallet = state.wallets.get(pi.walletId)!;
      const sysSuspense = store.getSystemAccount(state, AccountType.PROVIDER_SUSPENSE, pi.currency);
      const tx = store.postLedgerTransaction(state, {
        referenceType: 'PAYMENT_TOPUP',
        referenceId: pi.id,
        description: `Simulated top-up via ${pi.paymentMethod}: ${pi.description}`,
        currency: pi.currency,
        idempotencyKey: `ledger-pi-${pi.id}`,
        createdBy: actorUserId,
        entries: [
          { accountId: sysSuspense.id, direction: LedgerEntryDirection.DEBIT, amountMinor: pi.amountMinor },
          { accountId: wallet.accountId, direction: LedgerEntryDirection.CREDIT, amountMinor: pi.amountMinor },
        ],
      });

      pi.status = PaymentIntentStatus.SUCCEEDED;
      pi.ledgerTransactionId = tx.id;
      pi.updatedAt = now;

      state.settlements.push({
        id: crypto.randomUUID(),
        paymentIntentId: pi.id,
        amountMinor: pi.amountMinor,
        currency: pi.currency,
        status: 'SETTLED',
        providerBatchId: `PI-BATCH-${now.slice(0, 10)}`,
        settledAt: now,
        createdAt: now,
      });

      // Record corresponding provider event so reconciliation matches cleanly
      const eventId = `evt_sim_${pi.id.slice(0, 12)}`;
      state.providerEvents.set(`FINCORE_SANDBOX_PAY:${eventId}`, {
        id: crypto.randomUUID(),
        providerName: pi.providerName,
        providerEventId: eventId,
        eventType: 'payment_intent.succeeded',
        paymentIntentId: pi.id,
        amountMinor: pi.amountMinor,
        currency: pi.currency,
        signatureValid: true,
        payloadJson: { providerIntentId: pi.providerIntentId, amountMinor: pi.amountMinor },
        processedAt: now,
        createdAt: now,
      });

      store.addAuditEvent(state, {
        actorUserId,
        action: 'PAYMENT_INTENT_SUCCEEDED',
        resourceType: 'PAYMENT_INTENT',
        resourceId: pi.id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { amountMinor: pi.amountMinor, ledgerTransactionId: tx.id },
      });

      return { paymentIntent: pi, attempts, idempotentAlreadySucceeded: false };
    });
  },

  async handleProviderWebhook(
    input: {
      rawBody: string;
      signature: string;
      timestamp: string;
      providerName: string;
      providerEventId: string;
      eventType: string;
      paymentIntentId?: string;
      amountMinor: number;
      currency: CurrencyCode;
      payload: Record<string, unknown>;
    },
    correlationId: string
  ) {
    const signatureValid = verifyWebhookSignature(
      input.rawBody,
      env.webhookSecret,
      input.timestamp,
      input.signature
    );

    if (!signatureValid) {
      store.addAuditEvent(store.state, {
        action: 'WEBHOOK_SIGNATURE_INVALID',
        resourceType: 'PROVIDER_WEBHOOK',
        resourceId: input.providerEventId || 'unknown',
        correlationId,
        outcome: 'DENIED',
        metadataJson: { providerName: input.providerName, eventType: input.eventType },
      });
      throw new UnauthorizedError('Invalid webhook HMAC signature');
    }

    return store.runInTransaction((state) => {
      const dedupKey = `${input.providerName}:${input.providerEventId}`;
      const existing = state.providerEvents.get(dedupKey);
      if (existing) {
        store.addAuditEvent(state, {
          action: 'WEBHOOK_DUPLICATE_DEDUPLICATED',
          resourceType: 'PROVIDER_EVENT',
          resourceId: existing.id,
          correlationId,
          outcome: 'SUCCESS',
          metadataJson: { providerEventId: input.providerEventId },
        });
        return { event: existing, duplicateIgnored: true };
      }

      const now = new Date().toISOString();
      const eventRecord = {
        id: crypto.randomUUID(),
        providerName: input.providerName,
        providerEventId: input.providerEventId,
        eventType: input.eventType,
        paymentIntentId: input.paymentIntentId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        signatureValid: true,
        payloadJson: input.payload,
        processedAt: now,
        createdAt: now,
      };
      state.providerEvents.set(dedupKey, eventRecord);

      if (input.paymentIntentId && input.eventType === 'payment_intent.succeeded') {
        const pi = state.paymentIntents.get(input.paymentIntentId);
        if (pi && pi.status !== PaymentIntentStatus.SUCCEEDED && pi.amountMinor === input.amountMinor) {
          const wallet = state.wallets.get(pi.walletId)!;
          const sysSuspense = store.getSystemAccount(state, AccountType.PROVIDER_SUSPENSE, pi.currency);
          const tx = store.postLedgerTransaction(state, {
            referenceType: 'PAYMENT_WEBHOOK_SETTLE',
            referenceId: pi.id,
            description: `Webhook settled payment intent ${pi.id}`,
            currency: pi.currency,
            idempotencyKey: `ledger-wh-${dedupKey}`,
            createdBy: 'WEBHOOK_PROCESSOR',
            entries: [
              { accountId: sysSuspense.id, direction: LedgerEntryDirection.DEBIT, amountMinor: pi.amountMinor },
              { accountId: wallet.accountId, direction: LedgerEntryDirection.CREDIT, amountMinor: pi.amountMinor },
            ],
          });
          pi.status = PaymentIntentStatus.SUCCEEDED;
          pi.ledgerTransactionId = tx.id;
          pi.updatedAt = now;
        }
      }

      store.addAuditEvent(state, {
        action: 'WEBHOOK_PROCESSED',
        resourceType: 'PROVIDER_EVENT',
        resourceId: eventRecord.id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { providerEventId: input.providerEventId, eventType: input.eventType },
      });

      return { event: eventRecord, duplicateIgnored: false };
    });
  },

  async refundPaymentIntent(
    input: {
      paymentIntentId: string;
      amountMinor: number;
      reason: string;
      processedBy: string;
      idempotencyKey: string;
    },
    correlationId: string
  ) {
    return store.runInTransaction((state) => {
      const existing = Array.from(state.refunds.values()).find(
        (r) => r.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        return { refund: existing, idempotentReplay: true };
      }

      const pi = state.paymentIntents.get(input.paymentIntentId);
      if (!pi) throw new NotFoundError('Payment intent not found');
      if (
        pi.status !== PaymentIntentStatus.SUCCEEDED &&
        pi.status !== PaymentIntentStatus.PARTIALLY_REFUNDED
      ) {
        throw new ConflictError('INVALID_REFUND_STATE', `Cannot refund payment intent in status ${pi.status}`);
      }

      const alreadyRefunded = Array.from(state.refunds.values())
        .filter((r) => r.paymentIntentId === pi.id)
        .reduce((sum, r) => sum + r.amountMinor, 0);

      if (alreadyRefunded + input.amountMinor > pi.amountMinor) {
        throw new ValidationError(
          `Refund total (${alreadyRefunded + input.amountMinor}) exceeds payment amount (${pi.amountMinor})`
        );
      }

      const wallet = state.wallets.get(pi.walletId)!;
      const sysSuspense = store.getSystemAccount(state, AccountType.PROVIDER_SUSPENSE, pi.currency);

      const tx = store.postLedgerTransaction(state, {
        referenceType: 'PAYMENT_REFUND',
        referenceId: pi.id,
        description: `Refund for payment ${pi.id}: ${input.reason}`,
        currency: pi.currency,
        idempotencyKey: `ledger-refund-${input.idempotencyKey}`,
        createdBy: input.processedBy,
        entries: [
          { accountId: wallet.accountId, direction: LedgerEntryDirection.DEBIT, amountMinor: input.amountMinor },
          { accountId: sysSuspense.id, direction: LedgerEntryDirection.CREDIT, amountMinor: input.amountMinor },
        ],
      });

      const now = new Date().toISOString();
      const refundId = crypto.randomUUID();
      const refund = {
        id: refundId,
        paymentIntentId: pi.id,
        amountMinor: input.amountMinor,
        currency: pi.currency,
        reason: input.reason,
        status: 'COMPLETED' as const,
        idempotencyKey: input.idempotencyKey,
        ledgerTransactionId: tx.id,
        processedBy: input.processedBy,
        createdAt: now,
      };
      state.refunds.set(refundId, refund);

      const totalRefunded = alreadyRefunded + input.amountMinor;
      pi.status =
        totalRefunded === pi.amountMinor
          ? PaymentIntentStatus.REFUNDED
          : PaymentIntentStatus.PARTIALLY_REFUNDED;
      pi.updatedAt = now;

      store.addAuditEvent(state, {
        actorUserId: input.processedBy,
        action: 'PAYMENT_REFUNDED',
        resourceType: 'PAYMENT_INTENT',
        resourceId: pi.id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { refundId, amountMinor: input.amountMinor, ledgerTransactionId: tx.id },
      });

      return { refund, idempotentReplay: false };
    });
  },
};
