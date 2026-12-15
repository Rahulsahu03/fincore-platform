import {
  AccountType,
  AgentExecutionStatus,
  CurrencyCode,
  DisputeStatus,
  LedgerEntryDirection,
  PaymentIntentStatus,
  ReconciliationStatus,
  RiskAlertStatus,
  RiskSeverity,
  TransferStatus,
  UserRole,
} from '@fincore/shared-types';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  tenantId: string;
  isActive: boolean;
  mfaEnabled: boolean;
  phone?: string;
  country: string;
  kycTier: string;
  lastLoginAt?: string;
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  refreshTokenHash: string;
  tokenFamily: string;
  reauthenticatedAt?: string;
  expiresAt: string;
  revokedAt?: string;
  revokedReason?: string;
  createdAt: string;
}

export interface MfaRecord {
  id: string;
  userId: string;
  challengeToken: string;
  codeHash: string;
  debugCode?: string; // Only populated in simulated test/dev mode for deterministic testing
  verifiedAt?: string;
  expiresAt: string;
  attempts: number;
  createdAt: string;
}

export interface WalletRecord {
  id: string;
  userId: string;
  tenantId: string;
  name: string;
  currency: CurrencyCode;
  isSimulated: true;
  isFrozen: boolean;
  accountId: string;
  createdAt: string;
}

export interface FinancialAccountRecord {
  id: string;
  walletId?: string;
  accountCode: string;
  name: string;
  accountType: AccountType;
  currency: CurrencyCode;
  availableMinor: number;
  pendingMinor: number;
  version: number;
  createdAt: string;
}

export interface BeneficiaryRecord {
  id: string;
  userId: string;
  alias: string;
  recipientName: string;
  recipientEmail?: string;
  bankCode: string;
  accountNumberLast4: string;
  currency: CurrencyCode;
  targetWalletId?: string;
  isVerified: boolean;
  verifiedAt?: string;
  isActive: boolean;
  createdAt: string;
}

export interface LedgerTransactionRecord {
  id: string;
  referenceType: string;
  referenceId: string;
  description: string;
  currency: CurrencyCode;
  idempotencyKey: string;
  postedAt: string;
  createdBy: string;
}

export interface LedgerEntryRecord {
  id: string;
  ledgerTransactionId: string;
  accountId: string;
  direction: LedgerEntryDirection;
  amountMinor: number;
  currency: CurrencyCode;
  createdAt: string;
}

export interface HoldRecord {
  id: string;
  accountId: string;
  transferId: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'ACTIVE' | 'CAPTURED' | 'RELEASED';
  expiresAt: string;
  releasedAt?: string;
  createdAt: string;
}

export interface TransferRecord {
  id: string;
  userId: string;
  sourceWalletId: string;
  beneficiaryId: string;
  amountMinor: number;
  feeMinor: number;
  currency: CurrencyCode;
  status: TransferStatus;
  description: string;
  idempotencyKey: string;
  ledgerTransactionId?: string;
  failureReason?: string;
  settledAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentIntentRecord {
  id: string;
  userId: string;
  walletId: string;
  amountMinor: number;
  currency: CurrencyCode;
  paymentMethod: string;
  status: PaymentIntentStatus;
  providerName: string;
  providerIntentId: string;
  idempotencyKey: string;
  description: string;
  ledgerTransactionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementRecord {
  id: string;
  transferId?: string;
  paymentIntentId?: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'PENDING' | 'SETTLED' | 'FAILED';
  providerBatchId?: string;
  failureReason?: string;
  settledAt?: string;
  createdAt: string;
}

export interface RefundRecord {
  id: string;
  paymentIntentId: string;
  amountMinor: number;
  currency: CurrencyCode;
  reason: string;
  status: 'COMPLETED';
  idempotencyKey: string;
  ledgerTransactionId: string;
  processedBy: string;
  createdAt: string;
}

export interface ReversalRecord {
  id: string;
  transferId: string;
  amountMinor: number;
  currency: CurrencyCode;
  reason: string;
  status: 'COMPLETED';
  idempotencyKey: string;
  ledgerTransactionId: string;
  processedBy: string;
  createdAt: string;
}

export interface DisputeNoteRecord {
  id: string;
  disputeId: string;
  authorId: string;
  note: string;
  isInternal: boolean;
  createdAt: string;
}

export interface DisputeRecord {
  id: string;
  userId: string;
  transferId?: string;
  paymentIntentId?: string;
  reasonCode: string;
  description: string;
  status: DisputeStatus;
  resolutionNote?: string;
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderEventRecord {
  id: string;
  providerName: string;
  providerEventId: string;
  eventType: string;
  paymentIntentId?: string;
  amountMinor: number;
  currency: CurrencyCode;
  signatureValid: boolean;
  payloadJson: Record<string, unknown>;
  processedAt?: string;
  createdAt: string;
}

export interface ReconciliationRecordItem {
  id: string;
  runId: string;
  transferId?: string;
  paymentIntentId?: string;
  providerEventId?: string;
  status: ReconciliationStatus;
  internalAmountMinor?: number;
  providerAmountMinor?: number;
  currency?: CurrencyCode;
  details: string;
  resolved: boolean;
  createdAt: string;
}

export interface RiskAlertRecord {
  id: string;
  entityType: string;
  entityId: string;
  userId?: string;
  riskScore: number;
  severity: RiskSeverity;
  status: RiskAlertStatus;
  ruleTriggered: string;
  summary: string;
  isDecisionSupport: true;
  investigationNotes?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEventRecord {
  id: string;
  actorUserId?: string;
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId: string;
  correlationId: string;
  ipAddress?: string;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILURE';
  metadataJson: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  channel: 'EMAIL_SANDBOX' | 'SMS_SANDBOX' | 'IN_APP';
  recipient: string;
  subject: string;
  body: string;
  status: 'SENT_SANDBOX' | 'FAILED';
  readAt?: string;
  createdAt: string;
}

export interface AiConversationRecord {
  id: string;
  userId: string;
  tenantId: string;
  scope: 'CUSTOMER' | 'OPERATIONS';
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessageRecord {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  citationsJson?: unknown[];
  feedbackRating?: 'HELPFUL' | 'INCORRECT' | 'UNSAFE';
  feedbackNote?: string;
  createdAt: string;
}

export interface AiRequestMetadataRecord {
  id: string;
  userId: string;
  correlationId: string;
  provider: string;
  model: string;
  promptVersion: string;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
  outcome: 'SUCCESS' | 'FALLBACK' | 'REFUSED' | 'ERROR';
  degradedFallback: boolean;
  createdAt: string;
}

export interface KnowledgeDocRecord {
  id: string;
  tenantId: string;
  ownerUserId?: string;
  allowedRoles: UserRole[];
  sourceType: string;
  sourceId: string;
  title: string;
  content: string;
  contentHash: string;
  embeddingVersion: string;
  embedding: number[];
  retentionUntil?: string;
  revokedAt?: string;
  createdAt: string;
}

export interface AgentExecutionRecord {
  id: string;
  userId: string;
  tenantId: string;
  workflowType: 'CUSTOMER_DISPUTE_PREP' | 'OPS_RISK_TRIAGE';
  status: AgentExecutionStatus;
  currentNode: string;
  iterationCount: number;
  maxIterations: number;
  stateJson: Record<string, unknown>;
  proposedAction?: Record<string, unknown>;
  idempotencyKey: string;
  correlationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface HumanApprovalRecordItem {
  id: string;
  agentExecutionId: string;
  approverUserId: string;
  decision: 'APPROVE' | 'REJECT';
  proposedAction: Record<string, unknown>;
  comment?: string;
  approvedAt: string;
}
