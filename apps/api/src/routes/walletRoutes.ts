import crypto from 'crypto';
import { Router } from 'express';
import { AccountType, LedgerEntryDirection, UserRole } from '@fincore/shared-types';
import { createWalletSchema, paginationQuerySchema } from '@fincore/validation';
import { authenticate, requirePermission } from '../middleware/auth';
import { store } from '../store';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { sendSuccess } from '../utils/response';

export const walletRouter = Router();

walletRouter.use(authenticate);

walletRouter.get('/', (req, res, next) => {
  try {
    const isStaff = req.user!.role !== UserRole.CUSTOMER;
    const query = paginationQuerySchema.parse(req.query);
    let wallets = Array.from(store.state.wallets.values());
    if (!isStaff) {
      wallets = wallets.filter((w) => w.userId === req.user!.id);
    }

    const enriched = wallets.map((w) => {
      const acc = store.state.financialAccounts.get(w.accountId);
      return {
        ...w,
        accountCode: acc?.accountCode,
        availableMinor: acc?.availableMinor ?? 0,
        pendingMinor: acc?.pendingMinor ?? 0,
      };
    });

    const total = enriched.length;
    const start = (query.page - 1) * query.limit;
    const paged = enriched.slice(start, start + query.limit);

    return sendSuccess(res, 200, paged, { page: query.page, limit: query.limit, total });
  } catch (err) {
    return next(err);
  }
});

walletRouter.post('/', requirePermission('wallet:create'), async (req, res, next) => {
  try {
    const parsed = createWalletSchema.parse(req.body);
    const result = await store.runInTransaction((state) => {
      const now = new Date().toISOString();
      const walletId = crypto.randomUUID();
      const accountId = crypto.randomUUID();

      state.financialAccounts.set(accountId, {
        id: accountId,
        walletId,
        accountCode: `CUST-${req.user!.id.slice(0, 6).toUpperCase()}-${walletId.slice(0, 4).toUpperCase()}`,
        name: `${parsed.name} Ledger Account`,
        accountType: AccountType.CUSTOMER_WALLET,
        currency: parsed.currency,
        availableMinor: 0,
        pendingMinor: 0,
        version: 1,
        createdAt: now,
      });

      const wallet = {
        id: walletId,
        userId: req.user!.id,
        tenantId: req.user!.tenantId,
        name: parsed.name,
        currency: parsed.currency,
        isSimulated: true as const,
        isFrozen: false,
        accountId,
        createdAt: now,
      };
      state.wallets.set(walletId, wallet);

      if (parsed.initialSimulatedTopUpMinor > 0) {
        const sysSettlement = store.getSystemAccount(state, AccountType.SETTLEMENT_POOL, parsed.currency);
        store.postLedgerTransaction(state, {
          referenceType: 'OPENING_SIM_GRANT',
          referenceId: walletId,
          description: `Initial simulated funding for ${parsed.name}`,
          currency: parsed.currency,
          idempotencyKey: `wallet-init-${walletId}`,
          createdBy: req.user!.id,
          entries: [
            {
              accountId: sysSettlement.id,
              direction: LedgerEntryDirection.DEBIT,
              amountMinor: parsed.initialSimulatedTopUpMinor,
            },
            {
              accountId,
              direction: LedgerEntryDirection.CREDIT,
              amountMinor: parsed.initialSimulatedTopUpMinor,
            },
          ],
        });
      }

      const acc = state.financialAccounts.get(accountId)!;
      store.addAuditEvent(state, {
        actorUserId: req.user!.id,
        actorRole: req.user!.role,
        action: 'WALLET_CREATED',
        resourceType: 'WALLET',
        resourceId: walletId,
        correlationId: res.locals.requestId,
        outcome: 'SUCCESS',
        metadataJson: { currency: parsed.currency },
      });

      return {
        ...wallet,
        accountCode: acc.accountCode,
        availableMinor: acc.availableMinor,
        pendingMinor: acc.pendingMinor,
      };
    });

    return sendSuccess(res, 201, result);
  } catch (err) {
    return next(err);
  }
});

walletRouter.get('/:id', (req, res, next) => {
  try {
    const wallet = store.state.wallets.get(req.params.id);
    if (!wallet) throw new NotFoundError('Wallet not found');
    if (req.user!.role === UserRole.CUSTOMER && wallet.userId !== req.user!.id) {
      throw new ForbiddenError('Access denied to another customer wallet');
    }
    const acc = store.state.financialAccounts.get(wallet.accountId);
    return sendSuccess(res, 200, {
      ...wallet,
      accountCode: acc?.accountCode,
      availableMinor: acc?.availableMinor ?? 0,
      pendingMinor: acc?.pendingMinor ?? 0,
    });
  } catch (err) {
    return next(err);
  }
});

walletRouter.get('/:id/statements', (req, res, next) => {
  try {
    const wallet = store.state.wallets.get(req.params.id);
    if (!wallet) throw new NotFoundError('Wallet not found');
    if (req.user!.role === UserRole.CUSTOMER && wallet.userId !== req.user!.id) {
      throw new ForbiddenError('Access denied to another customer statement');
    }
    const acc = store.state.financialAccounts.get(wallet.accountId);
    const entries = store.state.ledgerEntries
      .filter((e) => e.accountId === wallet.accountId)
      .map((e) => {
        const tx = store.state.ledgerTransactions.get(e.ledgerTransactionId);
        return {
          ...e,
          description: tx?.description || '',
          referenceType: tx?.referenceType || '',
          referenceId: tx?.referenceId || '',
        };
      });

    const totalCreditsMinor = entries
      .filter((e) => e.direction === LedgerEntryDirection.CREDIT)
      .reduce((sum, e) => sum + e.amountMinor, 0);
    const totalDebitsMinor = entries
      .filter((e) => e.direction === LedgerEntryDirection.DEBIT)
      .reduce((sum, e) => sum + e.amountMinor, 0);

    return sendSuccess(res, 200, {
      walletId: wallet.id,
      walletName: wallet.name,
      currency: wallet.currency,
      isSimulated: true,
      openingBalanceMinor: 0,
      closingBalanceMinor: acc?.availableMinor ?? 0,
      totalCreditsMinor,
      totalDebitsMinor,
      entryCount: entries.length,
      entries,
    });
  } catch (err) {
    return next(err);
  }
});
