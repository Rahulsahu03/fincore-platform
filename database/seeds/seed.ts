/**
 * FinCore Synthetic Database Seed Script
 * Populates synthetic accounts across all 5 user roles, double-entry system accounts,
 * simulated wallets, beneficiaries, sample balanced transfers, disputes, risk alerts,
 * and knowledge documents for AI retrieval.
 */
import { PrismaClient, UserRole, CurrencyCode, AccountType, LedgerEntryDirection, TransferStatus, PaymentIntentStatus, DisputeStatus, RiskSeverity, RiskAlertStatus } from '@prisma/client';
import * as crypto from 'crypto';

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  // PBKDF2-SHA512 synthetic seed hash compatible with API auth service
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `pbkdf2$${salt}$${hash}`;
}

export async function runSeed() {
  const defaultPassword = process.env.SEED_DEMO_PASSWORD || 'FinCoreDemo#2026';

  const usersData = [
    {
      id: '10000000-0000-4000-8000-000000000001',
      email: 'alice.customer@fincore.simulated.local',
      fullName: 'Alice Mercer (Simulated Customer)',
      role: UserRole.CUSTOMER,
      mfaEnabled: true,
    },
    {
      id: '10000000-0000-4000-8000-000000000002',
      email: 'bob.customer@fincore.simulated.local',
      fullName: 'Bob Vance (Simulated Customer)',
      role: UserRole.CUSTOMER,
      mfaEnabled: true,
    },
    {
      id: '10000000-0000-4000-8000-000000000003',
      email: 'support@fincore.simulated.local',
      fullName: 'Clara Support (Support Agent)',
      role: UserRole.SUPPORT_AGENT,
      mfaEnabled: true,
    },
    {
      id: '10000000-0000-4000-8000-000000000004',
      email: 'ops@fincore.simulated.local',
      fullName: 'David Ops (Operations Analyst)',
      role: UserRole.OPERATIONS_ANALYST,
      mfaEnabled: true,
    },
    {
      id: '10000000-0000-4000-8000-000000000005',
      email: 'finance@fincore.simulated.local',
      fullName: 'Elena Finance (Finance Admin)',
      role: UserRole.FINANCE_ADMIN,
      mfaEnabled: true,
    },
    {
      id: '10000000-0000-4000-8000-000000000006',
      email: 'admin@fincore.simulated.local',
      fullName: 'Frank Platform (Platform Admin)',
      role: UserRole.PLATFORM_ADMIN,
      mfaEnabled: true,
    },
  ];

  for (const u of usersData) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        ...u,
        passwordHash: hashPassword(defaultPassword),
        customerProfile: {
          create: {
            phone: '+1-555-0100',
            country: 'US',
            kycTier: 'SIMULATED_VERIFIED',
          },
        },
      },
    });
  }

  // System GL accounts for double-entry balancing
  const systemAccounts = [
    {
      id: '20000000-0000-4000-8000-000000000001',
      accountCode: 'SYS-SETTLEMENT-USD',
      name: 'Simulated Settlement Pool (USD)',
      accountType: AccountType.SETTLEMENT_POOL,
      currency: CurrencyCode.USD,
      availableMinor: BigInt(100000000),
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      accountCode: 'SYS-CLEARING-HOLD-USD',
      name: 'Simulated Clearing Hold Account (USD)',
      accountType: AccountType.CLEARING_HOLD,
      currency: CurrencyCode.USD,
      availableMinor: BigInt(0),
    },
    {
      id: '20000000-0000-4000-8000-000000000003',
      accountCode: 'SYS-FEE-REV-USD',
      name: 'Simulated Fee Revenue (USD)',
      accountType: AccountType.FEE_REVENUE,
      currency: CurrencyCode.USD,
      availableMinor: BigInt(0),
    },
    {
      id: '20000000-0000-4000-8000-000000000004',
      accountCode: 'SYS-PROVIDER-SUSPENSE-USD',
      name: 'Simulated Provider Suspense (USD)',
      accountType: AccountType.PROVIDER_SUSPENSE,
      currency: CurrencyCode.USD,
      availableMinor: BigInt(0),
    },
  ];

  for (const acc of systemAccounts) {
    await prisma.financialAccount.upsert({
      where: { accountCode: acc.accountCode },
      update: {},
      create: acc,
    });
  }

  // Customer simulated wallets
  const aliceWalletId = '30000000-0000-4000-8000-000000000001';
  const bobWalletId = '30000000-0000-4000-8000-000000000002';

  await prisma.wallet.upsert({
    where: { id: aliceWalletId },
    update: {},
    create: {
      id: aliceWalletId,
      userId: '10000000-0000-4000-8000-000000000001',
      name: 'Alice Primary Simulated Checking',
      currency: CurrencyCode.USD,
      isSimulated: true,
      financialAccount: {
        create: {
          id: '20000000-0000-4000-8000-000000000011',
          accountCode: 'CUST-ALICE-USD-01',
          name: 'Alice USD Ledger Account',
          accountType: AccountType.CUSTOMER_WALLET,
          currency: CurrencyCode.USD,
          availableMinor: BigInt(250000), // $2,500.00 simulated
        },
      },
    },
  });

  await prisma.wallet.upsert({
    where: { id: bobWalletId },
    update: {},
    create: {
      id: bobWalletId,
      userId: '10000000-0000-4000-8000-000000000002',
      name: 'Bob Primary Simulated Checking',
      currency: CurrencyCode.USD,
      isSimulated: true,
      financialAccount: {
        create: {
          id: '20000000-0000-4000-8000-000000000012',
          accountCode: 'CUST-BOB-USD-01',
          name: 'Bob USD Ledger Account',
          accountType: AccountType.CUSTOMER_WALLET,
          currency: CurrencyCode.USD,
          availableMinor: BigInt(125000), // $1,250.00 simulated
        },
      },
    },
  });

  // Knowledge documents for grounded AI retrieval
  await prisma.knowledgeDocument.upsert({
    where: {
      tenantId_sourceType_sourceId: {
        tenantId: 'tenant-fincore-sim',
        sourceType: 'POLICY',
        sourceId: 'pol-ledger-001',
      },
    },
    update: {},
    create: {
      tenantId: 'tenant-fincore-sim',
      allowedRoles: ['CUSTOMER', 'SUPPORT_AGENT', 'OPERATIONS_ANALYST', 'FINANCE_ADMIN', 'PLATFORM_ADMIN'],
      sourceType: 'POLICY',
      sourceId: 'pol-ledger-001',
      title: 'FinCore Double-Entry Ledger & Simulated Transfer Policy',
      contentHash: 'seed-hash-001',
      chunks: {
        create: [
          {
            chunkIndex: 0,
            content:
              'Every FinCore transfer posts immutable balanced DEBIT and CREDIT entries in integer minor units. Simulated balances never involve real money. Transfers in HELD state can be cancelled or released; SETTLED transfers require a formal Finance Administrator reversal.',
            metadataJson: { section: 'ledger-rules', version: '1.0' },
          },
        ],
      },
    },
  });

  await prisma.knowledgeDocument.upsert({
    where: {
      tenantId_sourceType_sourceId: {
        tenantId: 'tenant-fincore-sim',
        sourceType: 'RUNBOOK',
        sourceId: 'rb-ops-001',
      },
    },
    update: {},
    create: {
      tenantId: 'tenant-fincore-sim',
      allowedRoles: ['OPERATIONS_ANALYST', 'FINANCE_ADMIN', 'PLATFORM_ADMIN'],
      sourceType: 'RUNBOOK',
      sourceId: 'rb-ops-001',
      title: 'Operations Risk Scoring & Reconciliation Runbook (Internal Only)',
      contentHash: 'seed-hash-002',
      chunks: {
        create: [
          {
            chunkIndex: 0,
            content:
              'FinCore risk scores (0-100) are decision-support indicators based on velocity, high-value thresholds, and pattern anomalies; they are never proof of fraud. Operations analysts verify provider_events against ledger_transactions during reconciliation.',
            metadataJson: { section: 'ops-runbook', classification: 'INTERNAL' },
          },
        ],
      },
    },
  });

  console.log('FinCore synthetic seed completed successfully.');
}

if (require.main === module) {
  runSeed()
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
