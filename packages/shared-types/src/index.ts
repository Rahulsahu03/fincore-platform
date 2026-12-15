export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  SUPPORT_AGENT = 'SUPPORT_AGENT',
  OPERATIONS_ANALYST = 'OPERATIONS_ANALYST',
  FINANCE_ADMIN = 'FINANCE_ADMIN',
  PLATFORM_ADMIN = 'PLATFORM_ADMIN',
}

export enum CurrencyCode {
  USD = 'USD',
  EUR = 'EUR',
  GBP = 'GBP',
  INR = 'INR',
}

export enum AccountType {
  CUSTOMER_WALLET = 'CUSTOMER_WALLET',
  CLEARING_HOLD = 'CLEARING_HOLD',
  SETTLEMENT_POOL = 'SETTLEMENT_POOL',
  FEE_REVENUE = 'FEE_REVENUE',
  PROVIDER_SUSPENSE = 'PROVIDER_SUSPENSE',
}

export enum LedgerEntryDirection {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT',
}

export enum TransferStatus {
  INITIATED = 'INITIATED',
  AUTHORIZED = 'AUTHORIZED',
  HELD = 'HELD',
  SETTLED = 'SETTLED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
  REVERSED = 'REVERSED',
}

export enum PaymentIntentStatus {
  REQUIRES_CONFIRMATION = 'REQUIRES_CONFIRMATION',
  PROCESSING = 'PROCESSING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  CANCELLED = 'CANCELLED',
}

export enum DisputeStatus {
  OPEN = 'OPEN',
  UNDER_REVIEW = 'UNDER_REVIEW',
  ESCALATED = 'ESCALATED',
  RESOLVED_REFUNDED = 'RESOLVED_REFUNDED',
  RESOLVED_REJECTED = 'RESOLVED_REJECTED',
}

export enum RiskSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

export enum RiskAlertStatus {
  OPEN = 'OPEN',
  INVESTIGATING = 'INVESTIGATING',
  FALSE_POSITIVE = 'FALSE_POSITIVE',
  CONFIRMED_SUSPICIOUS = 'CONFIRMED_SUSPICIOUS',
  RESOLVED = 'RESOLVED',
}

export enum ReconciliationStatus {
  MATCHED = 'MATCHED',
  MISSING_PROVIDER_EVENT = 'MISSING_PROVIDER_EVENT',
  DUPLICATE_PROVIDER_EVENT = 'DUPLICATE_PROVIDER_EVENT',
  AMOUNT_MISMATCH = 'AMOUNT_MISMATCH',
  CURRENCY_MISMATCH = 'CURRENCY_MISMATCH',
  FAILED_SETTLEMENT = 'FAILED_SETTLEMENT',
  UNMATCHED_TRANSACTION = 'UNMATCHED_TRANSACTION',
}

export enum AgentExecutionStatus {
  PENDING = 'PENDING',
  PLANNING = 'PLANNING',
  RETRIEVING = 'RETRIEVING',
  TOOL_CALLING = 'TOOL_CALLING',
  AWAITING_HUMAN_APPROVAL = 'AWAITING_HUMAN_APPROVAL',
  COMPLETED = 'COMPLETED',
  REJECTED = 'REJECTED',
  ESCALATED = 'ESCALATED',
  FAILED = 'FAILED',
}

export interface ApiMeta {
  requestId: string;
  timestamp: string;
  simulated: true;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: ApiMeta;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  tenantId: string;
  mfaEnabled: boolean;
  sessionId: string;
}

export interface AiCitation {
  documentId: string;
  sourceType: string;
  sourceId: string;
  title: string;
  excerpt: string;
  score: number;
}

export interface AiResponseEnvelope {
  conversationId: string;
  messageId: string;
  answer: string;
  isFactGrounded: boolean;
  factVsSuggestionNotice: string;
  citations: AiCitation[];
  provider: string;
  model: string;
  promptVersion: string;
  latencyMs: number;
  correlationId: string;
  degradedFallback: boolean;
}
