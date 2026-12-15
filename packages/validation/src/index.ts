import { z } from 'zod';
import { CurrencyCode, DisputeStatus, RiskAlertStatus, UserRole } from '@fincore/shared-types';

export const currencySchema = z.nativeEnum(CurrencyCode);

/**
 * Minor unit integer validation (e.g., cents/paise).
 * Rejects floats, NaN, zero, negative values, and unsafe integers.
 */
export const positiveMinorAmountSchema = z
  .number()
  .int('Amount must be an integer in minor units (e.g., cents)')
  .positive('Amount must be greater than zero')
  .max(10_000_000_000, 'Amount exceeds single simulated transaction limit');

export const registerSchema = z.object({
  email: z.string().trim().email().max(160).transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/[0-9]/, 'Password must contain a number'),
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(24).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});

export const mfaVerifySchema = z.object({
  challengeToken: z.string().min(16),
  code: z.string().regex(/^\d{6}$/, 'MFA code must be 6 digits'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(16),
});

export const reauthSchema = z.object({
  password: z.string().min(1),
  mfaCode: z.string().regex(/^\d{6}$/).optional(),
});

export const createWalletSchema = z.object({
  name: z.string().min(2).max(80).trim(),
  currency: currencySchema.default(CurrencyCode.USD),
  initialSimulatedTopUpMinor: z.number().int().min(0).max(10_000_000).default(0),
});

export const createBeneficiarySchema = z.object({
  alias: z.string().min(2).max(80).trim(),
  recipientName: z.string().min(2).max(120).trim(),
  recipientEmail: z.string().email().max(160).trim().toLowerCase().optional(),
  bankCode: z.string().min(3).max(24).trim(),
  accountNumberLast4: z.string().regex(/^\d{4}$/, 'Last 4 digits must be 4 numbers'),
  currency: currencySchema.default(CurrencyCode.USD),
  targetWalletId: z.string().uuid().optional(),
});

export const updateBeneficiarySchema = z.object({
  alias: z.string().min(2).max(80).trim().optional(),
  recipientName: z.string().min(2).max(120).trim().optional(),
  isActive: z.boolean().optional(),
});

export const createTransferSchema = z.object({
  sourceWalletId: z.string().uuid(),
  beneficiaryId: z.string().uuid(),
  amountMinor: positiveMinorAmountSchema,
  currency: currencySchema,
  description: z.string().min(2).max(240).trim(),
  holdBeforeSettle: z.boolean().default(false),
});

export const createPaymentIntentSchema = z.object({
  walletId: z.string().uuid(),
  amountMinor: positiveMinorAmountSchema,
  currency: currencySchema,
  paymentMethod: z.enum(['SIMULATED_CARD', 'SIMULATED_ACH', 'SIMULATED_UPI']),
  description: z.string().min(2).max(240).trim(),
});

export const confirmPaymentIntentSchema = z.object({
  simulateOutcome: z.enum(['SUCCEED', 'FAIL_INSUFFICIENT', 'FAIL_TIMEOUT']).default('SUCCEED'),
});

export const refundSchema = z.object({
  paymentIntentId: z.string().uuid(),
  amountMinor: positiveMinorAmountSchema,
  reason: z.string().min(4).max(300).trim(),
});

export const reversalSchema = z.object({
  transferId: z.string().uuid(),
  reason: z.string().min(4).max(300).trim(),
});

export const createDisputeSchema = z.object({
  transferId: z.string().uuid().optional(),
  paymentIntentId: z.string().uuid().optional(),
  reasonCode: z.enum(['UNAUTHORIZED', 'DUPLICATE_CHARGE', 'SERVICE_NOT_RECEIVED', 'AMOUNT_ERROR']),
  description: z.string().min(10).max(1000).trim(),
}).refine((d) => Boolean(d.transferId || d.paymentIntentId), {
  message: 'Either transferId or paymentIntentId is required',
});

export const updateDisputeStatusSchema = z.object({
  status: z.nativeEnum(DisputeStatus),
  resolutionNote: z.string().min(3).max(1000).trim().optional(),
});

export const addDisputeNoteSchema = z.object({
  note: z.string().min(3).max(1000).trim(),
  isInternal: z.boolean().default(true),
});

export const updateRiskAlertSchema = z.object({
  status: z.nativeEnum(RiskAlertStatus),
  investigationNotes: z.string().min(3).max(1000).trim(),
});

export const updateUserRoleSchema = z.object({
  role: z.nativeEnum(UserRole),
  isActive: z.boolean().optional(),
});

export const aiChatRequestSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().min(1).max(2000).trim(),
  scope: z.enum(['CUSTOMER', 'OPERATIONS']).default('CUSTOMER'),
  stream: z.boolean().default(false),
});

export const aiFeedbackSchema = z.object({
  messageId: z.string().uuid(),
  rating: z.enum(['HELPFUL', 'INCORRECT', 'UNSAFE']),
  correctionNote: z.string().max(500).trim().optional(),
});

export const agentExecuteSchema = z.object({
  goal: z.string().min(4).max(500).trim(),
  workflowType: z.enum(['CUSTOMER_DISPUTE_PREP', 'OPS_RISK_TRIAGE']),
  targetEntityId: z.string().uuid().optional(),
});

export const agentApprovalSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  comment: z.string().max(500).trim().optional(),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().max(120).trim().optional(),
  status: z.string().max(64).trim().optional(),
});
