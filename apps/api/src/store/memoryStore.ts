import crypto from 'crypto';
import {
  AccountType,
  CurrencyCode,
  DisputeStatus,
  LedgerEntryDirection,
  PaymentIntentStatus,
  RiskAlertStatus,
  RiskSeverity,
  TransferStatus,
  UserRole,
} from '@fincore/shared-types';
import { hashPassword } from '../utils/crypto';
import { ConflictError, InsufficientFundsError, LedgerIntegrityError } from '../utils/errors';
import {
  AgentExecutionRecord,
  AiConversationRecord,
  AiMessageRecord,
  AiRequestMetadataRecord,
  AuditEventRecord,
  BeneficiaryRecord,
  DisputeNoteRecord,
  DisputeRecord,
  FinancialAccountRecord,
  HoldRecord,
  HumanApprovalRecordItem,
  KnowledgeDocRecord,
  LedgerEntryRecord,
  LedgerTransactionRecord,
  MfaRecord,
  NotificationRecord,
  PaymentIntentRecord,
  ProviderEventRecord,
  ReconciliationRecordItem,
  RefundRecord,
  ReversalRecord,
  RiskAlertRecord,
  SessionRecord,
  SettlementRecord,
  TransferRecord,
  UserRecord,
  WalletRecord,
} from './types';

export function computeDeterministicEmbedding(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  for (const tok of tokens) {
    const hash = crypto.createHash('sha256').update(tok).digest();
    for (let i = 0; i < dims; i++) {
      const byteVal = hash[i % hash.length];
      vec[i] += (byteVal / 255) * 2 - 1;
    }
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export interface StoreState {
  users: Map<string, UserRecord>;
  sessions: Map<string, SessionRecord>;
  mfaRecords: Map<string, MfaRecord>;
  wallets: Map<string, WalletRecord>;
  financialAccounts: Map<string, FinancialAccountRecord>;
  beneficiaries: Map<string, BeneficiaryRecord>;
  ledgerTransactions: Map<string, LedgerTransactionRecord>;
  ledgerEntries: LedgerEntryRecord[];
  holds: Map<string, HoldRecord>;
  transfers: Map<string, TransferRecord>;
  paymentIntents: Map<string, PaymentIntentRecord>;
  settlements: SettlementRecord[];
  refunds: Map<string, RefundRecord>;
  reversals: Map<string, ReversalRecord>;
  disputes: Map<string, DisputeRecord>;
  disputeNotes: DisputeNoteRecord[];
  providerEvents: Map<string, ProviderEventRecord>;
  reconciliationRecords: ReconciliationRecordItem[];
  riskAlerts: Map<string, RiskAlertRecord>;
  auditEvents: AuditEventRecord[];
  notifications: NotificationRecord[];
  aiConversations: Map<string, AiConversationRecord>;
  aiMessages: AiMessageRecord[];
  aiRequestMetadata: AiRequestMetadataRecord[];
  knowledgeDocs: Map<string, KnowledgeDocRecord>;
  agentExecutions: Map<string, AgentExecutionRecord>;
  humanApprovals: HumanApprovalRecordItem[];
  systemConfig: {
    aiEnabled: boolean;
    aiPromptVersion: string;
    simulateDbFailureNextTx: boolean;
    simulateAiOutage: boolean;
    highLatencyMs: number;
  };
}

function cloneMap<K, V>(src: Map<K, V>): Map<K, V> {
  const next = new Map<K, V>();
  for (const [k, v] of src.entries()) {
    next.set(k, structuredClone(v));
  }
  return next;
}

export class MemoryFinCoreStore {
  public state: StoreState;
  private txQueue: Promise<unknown> = Promise.resolve();

  constructor() {
    this.state = this.createInitialState();
    this.seed();
  }

  private createInitialState(): StoreState {
    return {
      users: new Map(),
      sessions: new Map(),
      mfaRecords: new Map(),
      wallets: new Map(),
      financialAccounts: new Map(),
      beneficiaries: new Map(),
      ledgerTransactions: new Map(),
      ledgerEntries: [],
      holds: new Map(),
      transfers: new Map(),
      paymentIntents: new Map(),
      settlements: [],
      refunds: new Map(),
      reversals: new Map(),
      disputes: new Map(),
      disputeNotes: [],
      providerEvents: new Map(),
      reconciliationRecords: [],
      riskAlerts: new Map(),
      auditEvents: [],
      notifications: [],
      aiConversations: new Map(),
      aiMessages: [],
      aiRequestMetadata: [],
      knowledgeDocs: new Map(),
      agentExecutions: new Map(),
      humanApprovals: [],
      systemConfig: {
        aiEnabled: true,
        aiPromptVersion: 'v1.2.0',
        simulateDbFailureNextTx: false,
        simulateAiOutage: false,
        highLatencyMs: 0,
      },
    };
  }

  public reset() {
    this.state = this.createInitialState();
    this.seed();
  }

  /**
   * Serializes write transactions with snapshot rollback on error,
   * mirroring PostgreSQL SERIALIZABLE / SELECT ... FOR UPDATE behavior.
   */
  public async runInTransaction<T>(fn: (state: StoreState) => Promise<T> | T): Promise<T> {
    const task = this.txQueue.then(async () => {
      const snapshot: StoreState = {
        users: cloneMap(this.state.users),
        sessions: cloneMap(this.state.sessions),
        mfaRecords: cloneMap(this.state.mfaRecords),
        wallets: cloneMap(this.state.wallets),
        financialAccounts: cloneMap(this.state.financialAccounts),
        beneficiaries: cloneMap(this.state.beneficiaries),
        ledgerTransactions: cloneMap(this.state.ledgerTransactions),
        ledgerEntries: structuredClone(this.state.ledgerEntries),
        holds: cloneMap(this.state.holds),
        transfers: cloneMap(this.state.transfers),
        paymentIntents: cloneMap(this.state.paymentIntents),
        settlements: structuredClone(this.state.settlements),
        refunds: cloneMap(this.state.refunds),
        reversals: cloneMap(this.state.reversals),
        disputes: cloneMap(this.state.disputes),
        disputeNotes: structuredClone(this.state.disputeNotes),
        providerEvents: cloneMap(this.state.providerEvents),
        reconciliationRecords: structuredClone(this.state.reconciliationRecords),
        riskAlerts: cloneMap(this.state.riskAlerts),
        auditEvents: structuredClone(this.state.auditEvents),
        notifications: structuredClone(this.state.notifications),
        aiConversations: cloneMap(this.state.aiConversations),
        aiMessages: structuredClone(this.state.aiMessages),
        aiRequestMetadata: structuredClone(this.state.aiRequestMetadata),
        knowledgeDocs: cloneMap(this.state.knowledgeDocs),
        agentExecutions: cloneMap(this.state.agentExecutions),
        humanApprovals: structuredClone(this.state.humanApprovals),
        systemConfig: structuredClone(this.state.systemConfig),
      };

      try {
        if (this.state.systemConfig.simulateDbFailureNextTx) {
          this.state.systemConfig.simulateDbFailureNextTx = false;
          throw new Error('SIMULATED_DATABASE_FAILURE');
        }
        return await fn(this.state);
      } catch (err) {
        this.state = snapshot;
        throw err;
      }
    });

    this.txQueue = task.catch(() => undefined);
    return task;
  }

  /**
   * Posts an immutable balanced double-entry ledger transaction.
   * Validates:
   * - >= 2 entries
   * - Positive integer minor units
   * - SUM(DEBIT) === SUM(CREDIT)
   * - Idempotency key uniqueness
   * - Customer wallet non-negative available balance
   */
  public postLedgerTransaction(
    state: StoreState,
    input: {
      referenceType: string;
      referenceId: string;
      description: string;
      currency: CurrencyCode;
      idempotencyKey: string;
      createdBy: string;
      entries: Array<{
        accountId: string;
        direction: LedgerEntryDirection;
        amountMinor: number;
      }>;
    }
  ): LedgerTransactionRecord {
    const existing = Array.from(state.ledgerTransactions.values()).find(
      (tx) => tx.idempotencyKey === input.idempotencyKey
    );
    if (existing) {
      throw new ConflictError('DUPLICATE_LEDGER_IDEMPOTENCY_KEY', 'Ledger transaction already posted', {
        ledgerTransactionId: existing.id,
      });
    }

    if (input.entries.length < 2) {
      throw new LedgerIntegrityError('Double-entry transaction requires at least 2 entries');
    }

    let debitTotal = 0;
    let creditTotal = 0;

    for (const entry of input.entries) {
      if (!Number.isInteger(entry.amountMinor) || entry.amountMinor <= 0) {
        throw new LedgerIntegrityError('Ledger entry amount must be a positive integer in minor units');
      }
      const acc = state.financialAccounts.get(entry.accountId);
      if (!acc) {
        throw new LedgerIntegrityError(`Financial account not found: ${entry.accountId}`);
      }
      if (acc.currency !== input.currency) {
        throw new LedgerIntegrityError(
          `Currency mismatch on account ${acc.accountCode}: expected ${input.currency}, got ${acc.currency}`
        );
      }
      if (entry.direction === LedgerEntryDirection.DEBIT) {
        debitTotal += entry.amountMinor;
      } else {
        creditTotal += entry.amountMinor;
      }
    }

    if (debitTotal !== creditTotal) {
      throw new LedgerIntegrityError(
        `Unbalanced ledger transaction rejected: debits=${debitTotal}, credits=${creditTotal}`
      );
    }

    // Apply balance updates with strict non-negative check for customer wallets
    for (const entry of input.entries) {
      const acc = state.financialAccounts.get(entry.accountId)!;
      // Normal balance rules for FinCore liability customer wallets:
      // CREDIT increases customer wallet availableMinor; DEBIT decreases availableMinor.
      if (acc.accountType === AccountType.CUSTOMER_WALLET) {
        if (entry.direction === LedgerEntryDirection.DEBIT) {
          if (acc.availableMinor < entry.amountMinor) {
            throw new InsufficientFundsError(
              `Insufficient balance in ${acc.name}: available=${acc.availableMinor}, requested=${entry.amountMinor}`
            );
          }
          acc.availableMinor -= entry.amountMinor;
        } else {
          acc.availableMinor += entry.amountMinor;
        }
      } else {
        // System/settlement/clearing accounts track signed net flow
        if (entry.direction === LedgerEntryDirection.CREDIT) {
          acc.availableMinor += entry.amountMinor;
        } else {
          acc.availableMinor -= entry.amountMinor;
        }
      }
      acc.version += 1;
    }

    const txId = crypto.randomUUID();
    const now = new Date().toISOString();
    const txRecord: LedgerTransactionRecord = {
      id: txId,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      description: input.description,
      currency: input.currency,
      idempotencyKey: input.idempotencyKey,
      postedAt: now,
      createdBy: input.createdBy,
    };
    state.ledgerTransactions.set(txId, txRecord);

    for (const entry of input.entries) {
      const frozenEntry = Object.freeze({
        id: crypto.randomUUID(),
        ledgerTransactionId: txId,
        accountId: entry.accountId,
        direction: entry.direction,
        amountMinor: entry.amountMinor,
        currency: input.currency,
        createdAt: now,
      });
      state.ledgerEntries.push(frozenEntry);
    }

    return txRecord;
  }

  public getSystemAccount(state: StoreState, accountType: AccountType, currency: CurrencyCode): FinancialAccountRecord {
    const found = Array.from(state.financialAccounts.values()).find(
      (a) => a.accountType === accountType && a.currency === currency
    );
    if (found) return found;
    const created: FinancialAccountRecord = {
      id: crypto.randomUUID(),
      accountCode: `SYS-${accountType}-${currency}`,
      name: `Simulated ${accountType} (${currency})`,
      accountType,
      currency,
      availableMinor: accountType === AccountType.SETTLEMENT_POOL ? 100_000_000 : 0,
      pendingMinor: 0,
      version: 1,
      createdAt: new Date().toISOString(),
    };
    state.financialAccounts.set(created.id, created);
    return created;
  }

  public addAuditEvent(
    state: StoreState,
    event: Omit<AuditEventRecord, 'id' | 'createdAt'>
  ): AuditEventRecord {
    const rec: AuditEventRecord = {
      ...event,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
    };
    state.auditEvents.unshift(rec);
    return rec;
  }

  private seed() {
    const now = new Date().toISOString();
    const demoPassHash = hashPassword('FinCoreDemo#2026');

    const users: UserRecord[] = [
      {
        id: '10000000-0000-4000-8000-000000000001',
        email: 'alice.customer@fincore.simulated.local',
        passwordHash: demoPassHash,
        fullName: 'Alice Mercer (Simulated)',
        role: UserRole.CUSTOMER,
        tenantId: 'tenant-fincore-sim',
        isActive: true,
        mfaEnabled: true,
        phone: '+1-555-0101',
        country: 'US',
        kycTier: 'SIMULATED_VERIFIED',
        createdAt: now,
      },
      {
        id: '10000000-0000-4000-8000-000000000002',
        email: 'bob.customer@fincore.simulated.local',
        passwordHash: demoPassHash,
        fullName: 'Bob Vance (Simulated)',
        role: UserRole.CUSTOMER,
        tenantId: 'tenant-fincore-sim',
        isActive: true,
        mfaEnabled: true,
        phone: '+1-555-0102',
        country: 'US',
        kycTier: 'SIMULATED_VERIFIED',
        createdAt: now,
      },
      {
        id: '10000000-0000-4000-8000-000000000003',
        email: 'support@fincore.simulated.local',
        passwordHash: demoPassHash,
        fullName: 'Clara Support',
        role: UserRole.SUPPORT_AGENT,
        tenantId: 'tenant-fincore-sim',
        isActive: true,
        mfaEnabled: true,
        country: 'US',
        kycTier: 'STAFF',
        createdAt: now,
      },
      {
        id: '10000000-0000-4000-8000-000000000004',
        email: 'ops@fincore.simulated.local',
        passwordHash: demoPassHash,
        fullName: 'David Ops',
        role: UserRole.OPERATIONS_ANALYST,
        tenantId: 'tenant-fincore-sim',
        isActive: true,
        mfaEnabled: true,
        country: 'US',
        kycTier: 'STAFF',
        createdAt: now,
      },
      {
        id: '10000000-0000-4000-8000-000000000005',
        email: 'finance@fincore.simulated.local',
        passwordHash: demoPassHash,
        fullName: 'Elena Finance',
        role: UserRole.FINANCE_ADMIN,
        tenantId: 'tenant-fincore-sim',
        isActive: true,
        mfaEnabled: true,
        country: 'US',
        kycTier: 'STAFF',
        createdAt: now,
      },
      {
        id: '10000000-0000-4000-8000-000000000006',
        email: 'admin@fincore.simulated.local',
        passwordHash: demoPassHash,
        fullName: 'Frank Platform',
        role: UserRole.PLATFORM_ADMIN,
        tenantId: 'tenant-fincore-sim',
        isActive: true,
        mfaEnabled: true,
        country: 'US',
        kycTier: 'STAFF',
        createdAt: now,
      },
    ];
    users.forEach((u) => this.state.users.set(u.id, u));

    // System Accounts
    const sysSettlement: FinancialAccountRecord = {
      id: '20000000-0000-4000-8000-000000000001',
      accountCode: 'SYS-SETTLEMENT-USD',
      name: 'Simulated Settlement Pool (USD)',
      accountType: AccountType.SETTLEMENT_POOL,
      currency: CurrencyCode.USD,
      availableMinor: 100_000_000,
      pendingMinor: 0,
      version: 1,
      createdAt: now,
    };
    const sysHold: FinancialAccountRecord = {
      id: '20000000-0000-4000-8000-000000000002',
      accountCode: 'SYS-CLEARING-HOLD-USD',
      name: 'Simulated Clearing Hold (USD)',
      accountType: AccountType.CLEARING_HOLD,
      currency: CurrencyCode.USD,
      availableMinor: 0,
      pendingMinor: 0,
      version: 1,
      createdAt: now,
    };
    const sysFee: FinancialAccountRecord = {
      id: '20000000-0000-4000-8000-000000000003',
      accountCode: 'SYS-FEE-REV-USD',
      name: 'Simulated Fee Revenue (USD)',
      accountType: AccountType.FEE_REVENUE,
      currency: CurrencyCode.USD,
      availableMinor: 0,
      pendingMinor: 0,
      version: 1,
      createdAt: now,
    };
    const sysSuspense: FinancialAccountRecord = {
      id: '20000000-0000-4000-8000-000000000004',
      accountCode: 'SYS-PROVIDER-SUSPENSE-USD',
      name: 'Simulated Provider Suspense (USD)',
      accountType: AccountType.PROVIDER_SUSPENSE,
      currency: CurrencyCode.USD,
      availableMinor: 0,
      pendingMinor: 0,
      version: 1,
      createdAt: now,
    };
    [sysSettlement, sysHold, sysFee, sysSuspense].forEach((a) =>
      this.state.financialAccounts.set(a.id, a)
    );

    // Alice & Bob Simulated Wallets
    const aliceAcc: FinancialAccountRecord = {
      id: '20000000-0000-4000-8000-000000000011',
      walletId: '30000000-0000-4000-8000-000000000001',
      accountCode: 'CUST-ALICE-USD-01',
      name: 'Alice Primary Simulated Wallet',
      accountType: AccountType.CUSTOMER_WALLET,
      currency: CurrencyCode.USD,
      availableMinor: 250_000, // $2,500.00
      pendingMinor: 0,
      version: 1,
      createdAt: now,
    };
    const bobAcc: FinancialAccountRecord = {
      id: '20000000-0000-4000-8000-000000000012',
      walletId: '30000000-0000-4000-8000-000000000002',
      accountCode: 'CUST-BOB-USD-01',
      name: 'Bob Primary Simulated Wallet',
      accountType: AccountType.CUSTOMER_WALLET,
      currency: CurrencyCode.USD,
      availableMinor: 125_000, // $1,250.00
      pendingMinor: 0,
      version: 1,
      createdAt: now,
    };
    this.state.financialAccounts.set(aliceAcc.id, aliceAcc);
    this.state.financialAccounts.set(bobAcc.id, bobAcc);

    const aliceWallet: WalletRecord = {
      id: '30000000-0000-4000-8000-000000000001',
      userId: '10000000-0000-4000-8000-000000000001',
      tenantId: 'tenant-fincore-sim',
      name: 'Alice Primary Simulated Checking',
      currency: CurrencyCode.USD,
      isSimulated: true,
      isFrozen: false,
      accountId: aliceAcc.id,
      createdAt: now,
    };
    const bobWallet: WalletRecord = {
      id: '30000000-0000-4000-8000-000000000002',
      userId: '10000000-0000-4000-8000-000000000002',
      tenantId: 'tenant-fincore-sim',
      name: 'Bob Primary Simulated Checking',
      currency: CurrencyCode.USD,
      isSimulated: true,
      isFrozen: false,
      accountId: bobAcc.id,
      createdAt: now,
    };
    this.state.wallets.set(aliceWallet.id, aliceWallet);
    this.state.wallets.set(bobWallet.id, bobWallet);

    // Beneficiaries for Alice
    const benBob: BeneficiaryRecord = {
      id: '40000000-0000-4000-8000-000000000001',
      userId: aliceWallet.userId,
      alias: 'Bob Vance (Internal Simulated)',
      recipientName: 'Bob Vance',
      recipientEmail: 'bob.customer@fincore.simulated.local',
      bankCode: 'FINCORE_SIM',
      accountNumberLast4: '0012',
      currency: CurrencyCode.USD,
      targetWalletId: bobWallet.id,
      isVerified: true,
      verifiedAt: now,
      isActive: true,
      createdAt: now,
    };
    const benExternal: BeneficiaryRecord = {
      id: '40000000-0000-4000-8000-000000000002',
      userId: aliceWallet.userId,
      alias: 'Acme Cloud Sandbox',
      recipientName: 'Acme Cloud Services (Simulated)',
      bankCode: 'SIMBANK01',
      accountNumberLast4: '8842',
      currency: CurrencyCode.USD,
      isVerified: true,
      verifiedAt: now,
      isActive: true,
      createdAt: now,
    };
    this.state.beneficiaries.set(benBob.id, benBob);
    this.state.beneficiaries.set(benExternal.id, benExternal);

    // Seed initial opening balance ledger transaction for Alice & Bob so ledger sums cleanly
    // Alice receives 265_000 opening grant so after the seeded 15_000 transfer, net availableMinor is 250_000 ($2,500.00)
    aliceAcc.availableMinor = 0;
    this.postLedgerTransaction(this.state, {
      referenceType: 'OPENING_SIM_GRANT',
      referenceId: aliceWallet.id,
      description: 'Simulated initial wallet grant for Alice',
      currency: CurrencyCode.USD,
      idempotencyKey: 'seed-opening-alice',
      createdBy: 'SYSTEM_SEED',
      entries: [
        { accountId: sysSettlement.id, direction: LedgerEntryDirection.DEBIT, amountMinor: 265_000 },
        { accountId: aliceAcc.id, direction: LedgerEntryDirection.CREDIT, amountMinor: 265_000 },
      ],
    });

    bobAcc.availableMinor = 0;
    this.postLedgerTransaction(this.state, {
      referenceType: 'OPENING_SIM_GRANT',
      referenceId: bobWallet.id,
      description: 'Simulated initial wallet grant for Bob',
      currency: CurrencyCode.USD,
      idempotencyKey: 'seed-opening-bob',
      createdBy: 'SYSTEM_SEED',
      entries: [
        { accountId: sysSettlement.id, direction: LedgerEntryDirection.DEBIT, amountMinor: 125_000 },
        { accountId: bobAcc.id, direction: LedgerEntryDirection.CREDIT, amountMinor: 125_000 },
      ],
    });

    // Seed a sample transfer, payment intent, dispute, and risk alert
    const sampleTransferId = '50000000-0000-4000-8000-000000000001';
    const sampleTx = this.postLedgerTransaction(this.state, {
      referenceType: 'TRANSFER',
      referenceId: sampleTransferId,
      description: 'Simulated invoice payment to Acme Cloud',
      currency: CurrencyCode.USD,
      idempotencyKey: 'seed-transfer-001',
      createdBy: aliceWallet.userId,
      entries: [
        { accountId: aliceAcc.id, direction: LedgerEntryDirection.DEBIT, amountMinor: 15_000 },
        { accountId: sysSettlement.id, direction: LedgerEntryDirection.CREDIT, amountMinor: 14_850 },
        { accountId: sysFee.id, direction: LedgerEntryDirection.CREDIT, amountMinor: 150 },
      ],
    });

    this.state.transfers.set(sampleTransferId, {
      id: sampleTransferId,
      userId: aliceWallet.userId,
      sourceWalletId: aliceWallet.id,
      beneficiaryId: benExternal.id,
      amountMinor: 15_000,
      feeMinor: 150,
      currency: CurrencyCode.USD,
      status: TransferStatus.SETTLED,
      description: 'Simulated invoice payment to Acme Cloud',
      idempotencyKey: 'seed-transfer-001',
      ledgerTransactionId: sampleTx.id,
      settledAt: now,
      createdAt: now,
      updatedAt: now,
    });

    const samplePiId = '60000000-0000-4000-8000-000000000001';
    this.state.paymentIntents.set(samplePiId, {
      id: samplePiId,
      userId: aliceWallet.userId,
      walletId: aliceWallet.id,
      amountMinor: 50_000,
      currency: CurrencyCode.USD,
      paymentMethod: 'SIMULATED_CARD',
      status: PaymentIntentStatus.SUCCEEDED,
      providerName: 'FINCORE_SANDBOX_PAY',
      providerIntentId: 'pi_sim_seed_001',
      idempotencyKey: 'seed-pi-001',
      description: 'Simulated wallet top-up',
      createdAt: now,
      updatedAt: now,
    });

    const sampleDisputeId = '70000000-0000-4000-8000-000000000001';
    this.state.disputes.set(sampleDisputeId, {
      id: sampleDisputeId,
      userId: aliceWallet.userId,
      transferId: sampleTransferId,
      reasonCode: 'AMOUNT_ERROR',
      description: 'Simulated inquiry regarding fee breakdown on invoice transfer.',
      status: DisputeStatus.OPEN,
      createdAt: now,
      updatedAt: now,
    });

    const sampleAlertId = '80000000-0000-4000-8000-000000000001';
    this.state.riskAlerts.set(sampleAlertId, {
      id: sampleAlertId,
      entityType: 'TRANSFER',
      entityId: sampleTransferId,
      userId: aliceWallet.userId,
      riskScore: 42,
      severity: RiskSeverity.MEDIUM,
      status: RiskAlertStatus.OPEN,
      ruleTriggered: 'NEW_BENEFICIARY_HIGH_AMOUNT',
      summary:
        'Decision-support indicator: First simulated transfer to Acme Cloud Sandbox ($150.00). Not proof of fraud.',
      isDecisionSupport: true,
      createdAt: now,
      updatedAt: now,
    });

    // Seed Knowledge Docs for tenant- and role-aware RAG retrieval
    const docs: Array<Omit<KnowledgeDocRecord, 'embedding'>> = [
      {
        id: '90000000-0000-4000-8000-000000000001',
        tenantId: 'tenant-fincore-sim',
        allowedRoles: [
          UserRole.CUSTOMER,
          UserRole.SUPPORT_AGENT,
          UserRole.OPERATIONS_ANALYST,
          UserRole.FINANCE_ADMIN,
          UserRole.PLATFORM_ADMIN,
        ],
        sourceType: 'POLICY',
        sourceId: 'pol-ledger-001',
        title: 'FinCore Double-Entry Ledger & Transfer Lifecycle Policy',
        content:
          'Every FinCore transfer posts immutable balanced DEBIT and CREDIT entries in integer minor units. Simulated balances never involve real money. Transfers in HELD state can be cancelled; SETTLED transfers require a formal reversal by a Finance Administrator.',
        contentHash: 'seed-pol-001',
        embeddingVersion: 'det-v1',
        createdAt: now,
      },
      {
        id: '90000000-0000-4000-8000-000000000002',
        tenantId: 'tenant-fincore-sim',
        allowedRoles: [UserRole.OPERATIONS_ANALYST, UserRole.FINANCE_ADMIN, UserRole.PLATFORM_ADMIN],
        sourceType: 'RUNBOOK',
        sourceId: 'rb-ops-001',
        title: 'Operations Risk Scoring & Reconciliation Runbook (Internal)',
        content:
          'FinCore risk scores (0-100) are decision-support indicators based on transaction velocity and unusual pattern thresholds; they are not proof of fraud. Operations analysts reconcile provider_events against ledger_transactions and investigate mismatches.',
        contentHash: 'seed-rb-001',
        embeddingVersion: 'det-v1',
        createdAt: now,
      },
      {
        id: '90000000-0000-4000-8000-000000000003',
        tenantId: 'tenant-fincore-sim',
        ownerUserId: aliceWallet.userId,
        allowedRoles: [UserRole.CUSTOMER, UserRole.SUPPORT_AGENT, UserRole.OPERATIONS_ANALYST, UserRole.FINANCE_ADMIN],
        sourceType: 'TRANSACTION_RECORD',
        sourceId: sampleTransferId,
        title: 'Alice Simulated Invoice Transfer Record',
        content:
          'Transfer 50000000-0000-4000-8000-000000000001 of 15000 minor units ($150.00 USD) to Acme Cloud Sandbox (fee 150 minor units / $1.50 USD) is SETTLED.',
        contentHash: 'seed-tx-001',
        embeddingVersion: 'det-v1',
        createdAt: now,
      },
      {
        id: '90000000-0000-4000-8000-000000000004',
        tenantId: 'tenant-fincore-sim',
        ownerUserId: bobWallet.userId,
        allowedRoles: [UserRole.CUSTOMER],
        sourceType: 'TRANSACTION_RECORD',
        sourceId: 'bob-private-note-001',
        title: 'Bob Private Wallet Statement Summary',
        content: 'Bob Vance holds $1,250.00 simulated USD balance in Bob Primary Simulated Checking.',
        contentHash: 'seed-bob-001',
        embeddingVersion: 'det-v1',
        createdAt: now,
      },
      {
        id: '90000000-0000-4000-8000-000000000005',
        tenantId: 'tenant-other-org',
        allowedRoles: [UserRole.CUSTOMER, UserRole.PLATFORM_ADMIN],
        sourceType: 'POLICY',
        sourceId: 'other-tenant-secret',
        title: 'Other Tenant Confidential Policy',
        content: 'Cross-tenant confidential settlement data that must never leak to tenant-fincore-sim.',
        contentHash: 'seed-other-001',
        embeddingVersion: 'det-v1',
        createdAt: now,
      },
    ];

    for (const d of docs) {
      this.state.knowledgeDocs.set(d.id, {
        ...d,
        embedding: computeDeterministicEmbedding(`${d.title} ${d.content}`),
      });
    }
  }
}

export const memoryStore = new MemoryFinCoreStore();
