import crypto from 'crypto';
import {
  AccountType,
  CurrencyCode,
  LedgerEntryDirection,
  RiskAlertStatus,
  RiskSeverity,
  TransferStatus,
} from '@fincore/shared-types';
import { store, TransferRecord } from '../store';
import {
  ConflictError,
  ForbiddenError,
  InsufficientFundsError,
  NotFoundError,
  ValidationError,
} from '../utils/errors';

/**
 * Pure integer minor-unit fee calculation (no floating point arithmetic).
 * Standard simulated transfer fee: 1.00% (100 bps), min 50 minor units ($0.50), max 5000 minor units ($50.00).
 * Uses half-up integer rounding: floor((amountMinor * 100 + 5000) / 10000).
 */
export function calculateTransferFeeMinor(amountMinor: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new ValidationError('Amount must be a positive integer in minor units');
  }
  const rawFee = Math.floor((amountMinor * 100 + 5000) / 10000);
  return Math.max(50, Math.min(5000, rawFee));
}

export const transferEngine = {
  async createTransfer(
    input: {
      userId: string;
      sourceWalletId: string;
      beneficiaryId: string;
      amountMinor: number;
      currency: CurrencyCode;
      description: string;
      holdBeforeSettle?: boolean;
      idempotencyKey: string;
    },
    correlationId: string
  ): Promise<{ transfer: TransferRecord; idempotentReplay: boolean }> {
    return store.runInTransaction((state) => {
      // 1. Idempotency check
      const existing = Array.from(state.transfers.values()).find(
        (t) => t.idempotencyKey === input.idempotencyKey
      );
      if (existing) {
        if (
          existing.userId !== input.userId ||
          existing.sourceWalletId !== input.sourceWalletId ||
          existing.beneficiaryId !== input.beneficiaryId ||
          existing.amountMinor !== input.amountMinor
        ) {
          throw new ConflictError(
            'IDEMPOTENCY_KEY_MISMATCH',
            'Idempotency-Key already used with different transfer parameters'
          );
        }
        return { transfer: existing, idempotentReplay: true };
      }

      // 2. Ownership & entity verification
      const wallet = state.wallets.get(input.sourceWalletId);
      if (!wallet) throw new NotFoundError('Source wallet not found');
      if (wallet.userId !== input.userId) {
        throw new ForbiddenError('Cannot initiate transfer from another customer wallet');
      }
      if (wallet.isFrozen) {
        throw new ForbiddenError('Source wallet is currently frozen');
      }
      if (wallet.currency !== input.currency) {
        throw new ValidationError(`Wallet currency is ${wallet.currency}, cannot send ${input.currency}`);
      }

      const beneficiary = state.beneficiaries.get(input.beneficiaryId);
      if (!beneficiary || !beneficiary.isActive || beneficiary.userId !== input.userId) {
        throw new NotFoundError('Active beneficiary not found for customer');
      }
      if (!beneficiary.isVerified) {
        throw new ValidationError('Beneficiary must be verified before initiating a simulated transfer');
      }
      if (beneficiary.currency !== input.currency) {
        throw new ValidationError(`Beneficiary currency mismatch (${beneficiary.currency})`);
      }
      if (beneficiary.targetWalletId && beneficiary.targetWalletId === wallet.id) {
        throw new ValidationError('Source and destination wallets cannot be the same');
      }

      // 3. Balance check (principal + fee)
      const sourceAccount = state.financialAccounts.get(wallet.accountId);
      if (!sourceAccount) throw new NotFoundError('Source financial account missing');

      const feeMinor = calculateTransferFeeMinor(input.amountMinor);
      const totalDebitMinor = input.amountMinor + feeMinor;

      if (sourceAccount.availableMinor < totalDebitMinor) {
        throw new InsufficientFundsError(
          `Available balance ${sourceAccount.availableMinor} is less than required ${totalDebitMinor} (amount ${input.amountMinor} + fee ${feeMinor})`
        );
      }

      const now = new Date().toISOString();
      const transferId = crypto.randomUUID();
      const sysHold = store.getSystemAccount(state, AccountType.CLEARING_HOLD, input.currency);
      const sysFee = store.getSystemAccount(state, AccountType.FEE_REVENUE, input.currency);
      const sysSettlement = store.getSystemAccount(state, AccountType.SETTLEMENT_POOL, input.currency);

      let destinationAccountId = sysSettlement.id;
      if (beneficiary.targetWalletId) {
        const destWallet = state.wallets.get(beneficiary.targetWalletId);
        if (destWallet) {
          destinationAccountId = destWallet.accountId;
        }
      }

      let status = TransferStatus.SETTLED;
      let ledgerTxId: string;

      if (input.holdBeforeSettle) {
        // Place funds into Clearing Hold via balanced double-entry
        const tx = store.postLedgerTransaction(state, {
          referenceType: 'TRANSFER_HOLD',
          referenceId: transferId,
          description: `Hold for transfer: ${input.description}`,
          currency: input.currency,
          idempotencyKey: `ledger-hold-${input.idempotencyKey}`,
          createdBy: input.userId,
          entries: [
            { accountId: sourceAccount.id, direction: LedgerEntryDirection.DEBIT, amountMinor: totalDebitMinor },
            { accountId: sysHold.id, direction: LedgerEntryDirection.CREDIT, amountMinor: totalDebitMinor },
          ],
        });
        ledgerTxId = tx.id;
        status = TransferStatus.HELD;
        sourceAccount.pendingMinor += totalDebitMinor;

        state.holds.set(transferId, {
          id: crypto.randomUUID(),
          accountId: sourceAccount.id,
          transferId,
          amountMinor: totalDebitMinor,
          currency: input.currency,
          status: 'ACTIVE',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          createdAt: now,
        });
      } else {
        // Atomic immediate double-entry settlement
        const tx = store.postLedgerTransaction(state, {
          referenceType: 'TRANSFER_SETTLEMENT',
          referenceId: transferId,
          description: input.description,
          currency: input.currency,
          idempotencyKey: `ledger-settle-${input.idempotencyKey}`,
          createdBy: input.userId,
          entries: [
            { accountId: sourceAccount.id, direction: LedgerEntryDirection.DEBIT, amountMinor: totalDebitMinor },
            { accountId: destinationAccountId, direction: LedgerEntryDirection.CREDIT, amountMinor: input.amountMinor },
            { accountId: sysFee.id, direction: LedgerEntryDirection.CREDIT, amountMinor: feeMinor },
          ],
        });
        ledgerTxId = tx.id;
        state.settlements.push({
          id: crypto.randomUUID(),
          transferId,
          amountMinor: input.amountMinor,
          currency: input.currency,
          status: 'SETTLED',
          providerBatchId: `BATCH-${now.slice(0, 10)}`,
          settledAt: now,
          createdAt: now,
        });
      }

      const transfer: TransferRecord = {
        id: transferId,
        userId: input.userId,
        sourceWalletId: input.sourceWalletId,
        beneficiaryId: input.beneficiaryId,
        amountMinor: input.amountMinor,
        feeMinor,
        currency: input.currency,
        status,
        description: input.description,
        idempotencyKey: input.idempotencyKey,
        ledgerTransactionId: ledgerTxId,
        settledAt: status === TransferStatus.SETTLED ? now : undefined,
        createdAt: now,
        updatedAt: now,
      };
      state.transfers.set(transferId, transfer);

      // Decision-support risk indicator evaluation (velocity / large transfer)
      const recentTransfers = Array.from(state.transfers.values()).filter(
        (t) =>
          t.userId === input.userId &&
          Date.now() - new Date(t.createdAt).getTime() < 10 * 60 * 1000
      );
      if (input.amountMinor >= 100_000 || recentTransfers.length >= 4) {
        const alertId = crypto.randomUUID();
        const score = Math.min(95, (input.amountMinor >= 100_000 ? 55 : 25) + recentTransfers.length * 10);
        state.riskAlerts.set(alertId, {
          id: alertId,
          entityType: 'TRANSFER',
          entityId: transferId,
          userId: input.userId,
          riskScore: score,
          severity: score >= 75 ? RiskSeverity.HIGH : RiskSeverity.MEDIUM,
          status: RiskAlertStatus.OPEN,
          ruleTriggered:
            recentTransfers.length >= 4 ? 'VELOCITY_BURST_10M' : 'HIGH_VALUE_TRANSFER_THRESHOLD',
          summary: `Decision-support indicator (score ${score}/100): ${recentTransfers.length} transfers in 10m window, amount=${input.amountMinor} minor units. Not proof of fraud.`,
          isDecisionSupport: true,
          createdAt: now,
          updatedAt: now,
        });
      }

      const actor = state.users.get(input.userId);
      state.notifications.unshift({
        id: crypto.randomUUID(),
        userId: input.userId,
        channel: 'EMAIL_SANDBOX',
        recipient: actor?.email || 'customer@fincore.simulated.local',
        subject: `Simulated Transfer ${status}: ${transferId.slice(0, 8)}`,
        body: `Simulated transfer of ${input.amountMinor} ${input.currency} minor units (fee ${feeMinor}) to ${beneficiary.recipientName} is ${status}.`,
        status: 'SENT_SANDBOX',
        createdAt: now,
      });

      store.addAuditEvent(state, {
        actorUserId: input.userId,
        actorRole: actor?.role,
        action: `TRANSFER_${status}`,
        resourceType: 'TRANSFER',
        resourceId: transferId,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { amountMinor: input.amountMinor, feeMinor, currency: input.currency },
      });

      return { transfer, idempotentReplay: false };
    });
  },

  async confirmHeldTransfer(transferId: string, actorUserId: string, correlationId: string) {
    return store.runInTransaction((state) => {
      const transfer = state.transfers.get(transferId);
      if (!transfer) throw new NotFoundError('Transfer not found');
      if (transfer.userId !== actorUserId) throw new ForbiddenError('Not transfer owner');
      if (transfer.status !== TransferStatus.HELD) {
        throw new ConflictError('INVALID_STATE_TRANSITION', `Cannot confirm transfer in status ${transfer.status}`);
      }

      const hold = state.holds.get(transferId);
      const wallet = state.wallets.get(transfer.sourceWalletId)!;
      const sourceAccount = state.financialAccounts.get(wallet.accountId)!;
      const beneficiary = state.beneficiaries.get(transfer.beneficiaryId)!;
      const sysHold = store.getSystemAccount(state, AccountType.CLEARING_HOLD, transfer.currency);
      const sysFee = store.getSystemAccount(state, AccountType.FEE_REVENUE, transfer.currency);
      const sysSettlement = store.getSystemAccount(state, AccountType.SETTLEMENT_POOL, transfer.currency);

      let destinationAccountId = sysSettlement.id;
      if (beneficiary.targetWalletId) {
        const destWallet = state.wallets.get(beneficiary.targetWalletId);
        if (destWallet) destinationAccountId = destWallet.accountId;
      }

      const totalMinor = transfer.amountMinor + transfer.feeMinor;
      const tx = store.postLedgerTransaction(state, {
        referenceType: 'TRANSFER_SETTLEMENT',
        referenceId: transfer.id,
        description: `Capture & settle held transfer: ${transfer.description}`,
        currency: transfer.currency,
        idempotencyKey: `ledger-capture-${transfer.id}`,
        createdBy: actorUserId,
        entries: [
          { accountId: sysHold.id, direction: LedgerEntryDirection.DEBIT, amountMinor: totalMinor },
          { accountId: destinationAccountId, direction: LedgerEntryDirection.CREDIT, amountMinor: transfer.amountMinor },
          { accountId: sysFee.id, direction: LedgerEntryDirection.CREDIT, amountMinor: transfer.feeMinor },
        ],
      });

      sourceAccount.pendingMinor = Math.max(0, sourceAccount.pendingMinor - totalMinor);
      if (hold) {
        hold.status = 'CAPTURED';
        hold.releasedAt = new Date().toISOString();
      }
      transfer.status = TransferStatus.SETTLED;
      transfer.ledgerTransactionId = tx.id;
      transfer.settledAt = new Date().toISOString();
      transfer.updatedAt = transfer.settledAt;

      store.addAuditEvent(state, {
        actorUserId,
        action: 'TRANSFER_CONFIRMED_SETTLED',
        resourceType: 'TRANSFER',
        resourceId: transfer.id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { ledgerTransactionId: tx.id },
      });

      return transfer;
    });
  },

  async cancelHeldTransfer(transferId: string, actorUserId: string, correlationId: string) {
    return store.runInTransaction((state) => {
      const transfer = state.transfers.get(transferId);
      if (!transfer) throw new NotFoundError('Transfer not found');
      if (transfer.userId !== actorUserId) throw new ForbiddenError('Not transfer owner');
      if (transfer.status !== TransferStatus.HELD) {
        throw new ConflictError(
          'INVALID_STATE_TRANSITION',
          `Only HELD transfers can be cancelled; current status is ${transfer.status}`
        );
      }

      const wallet = state.wallets.get(transfer.sourceWalletId)!;
      const sourceAccount = state.financialAccounts.get(wallet.accountId)!;
      const sysHold = store.getSystemAccount(state, AccountType.CLEARING_HOLD, transfer.currency);
      const totalMinor = transfer.amountMinor + transfer.feeMinor;

      const tx = store.postLedgerTransaction(state, {
        referenceType: 'TRANSFER_HOLD_RELEASE',
        referenceId: transfer.id,
        description: `Cancel & release held transfer: ${transfer.description}`,
        currency: transfer.currency,
        idempotencyKey: `ledger-cancel-${transfer.id}`,
        createdBy: actorUserId,
        entries: [
          { accountId: sysHold.id, direction: LedgerEntryDirection.DEBIT, amountMinor: totalMinor },
          { accountId: sourceAccount.id, direction: LedgerEntryDirection.CREDIT, amountMinor: totalMinor },
        ],
      });

      sourceAccount.pendingMinor = Math.max(0, sourceAccount.pendingMinor - totalMinor);
      const hold = state.holds.get(transferId);
      if (hold) {
        hold.status = 'RELEASED';
        hold.releasedAt = new Date().toISOString();
      }
      transfer.status = TransferStatus.CANCELLED;
      transfer.updatedAt = new Date().toISOString();

      store.addAuditEvent(state, {
        actorUserId,
        action: 'TRANSFER_CANCELLED',
        resourceType: 'TRANSFER',
        resourceId: transfer.id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { ledgerTransactionId: tx.id },
      });

      return transfer;
    });
  },

  async reverseTransfer(
    input: { transferId: string; reason: string; processedBy: string; idempotencyKey: string },
    correlationId: string
  ) {
    return store.runInTransaction((state) => {
      // Idempotency check on reversal key or existing reversal on transfer
      const existingByKey = Array.from(state.reversals.values()).find(
        (r) => r.idempotencyKey === input.idempotencyKey
      );
      if (existingByKey) {
        return { reversal: existingByKey, idempotentReplay: true };
      }

      const transfer = state.transfers.get(input.transferId);
      if (!transfer) throw new NotFoundError('Transfer not found');
      if (transfer.status === TransferStatus.REVERSED) {
        throw new ConflictError('TRANSFER_ALREADY_REVERSED', 'Transfer has already been reversed');
      }
      if (transfer.status !== TransferStatus.SETTLED) {
        throw new ConflictError(
          'INVALID_REVERSAL_STATE',
          `Only SETTLED transfers can be reversed (current status: ${transfer.status})`
        );
      }

      const wallet = state.wallets.get(transfer.sourceWalletId)!;
      const sourceAccount = state.financialAccounts.get(wallet.accountId)!;
      const beneficiary = state.beneficiaries.get(transfer.beneficiaryId)!;
      const sysFee = store.getSystemAccount(state, AccountType.FEE_REVENUE, transfer.currency);
      const sysSettlement = store.getSystemAccount(state, AccountType.SETTLEMENT_POOL, transfer.currency);

      let destinationAccountId = sysSettlement.id;
      if (beneficiary.targetWalletId) {
        const destWallet = state.wallets.get(beneficiary.targetWalletId);
        if (destWallet) {
          const destAcc = state.financialAccounts.get(destWallet.accountId);
          if (destAcc && destAcc.availableMinor < transfer.amountMinor) {
            throw new InsufficientFundsError(
              'Destination internal wallet has insufficient funds for automatic reversal; manual dispute required'
            );
          }
          destinationAccountId = destWallet.accountId;
        }
      }

      const totalMinor = transfer.amountMinor + transfer.feeMinor;
      const tx = store.postLedgerTransaction(state, {
        referenceType: 'TRANSFER_REVERSAL',
        referenceId: transfer.id,
        description: `Reversal of transfer ${transfer.id}: ${input.reason}`,
        currency: transfer.currency,
        idempotencyKey: `ledger-reversal-${transfer.id}`,
        createdBy: input.processedBy,
        entries: [
          { accountId: destinationAccountId, direction: LedgerEntryDirection.DEBIT, amountMinor: transfer.amountMinor },
          { accountId: sysFee.id, direction: LedgerEntryDirection.DEBIT, amountMinor: transfer.feeMinor },
          { accountId: sourceAccount.id, direction: LedgerEntryDirection.CREDIT, amountMinor: totalMinor },
        ],
      });

      const now = new Date().toISOString();
      const reversalId = crypto.randomUUID();
      const reversal = {
        id: reversalId,
        transferId: transfer.id,
        amountMinor: totalMinor,
        currency: transfer.currency,
        reason: input.reason,
        status: 'COMPLETED' as const,
        idempotencyKey: input.idempotencyKey,
        ledgerTransactionId: tx.id,
        processedBy: input.processedBy,
        createdAt: now,
      };
      state.reversals.set(reversalId, reversal);
      transfer.status = TransferStatus.REVERSED;
      transfer.updatedAt = now;

      store.addAuditEvent(state, {
        actorUserId: input.processedBy,
        action: 'TRANSFER_REVERSED',
        resourceType: 'TRANSFER',
        resourceId: transfer.id,
        correlationId,
        outcome: 'SUCCESS',
        metadataJson: { reversalId, reason: input.reason, ledgerTransactionId: tx.id },
      });

      return { reversal, idempotentReplay: false };
    });
  },
};
