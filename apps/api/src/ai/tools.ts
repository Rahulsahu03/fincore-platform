import { z } from 'zod';
import { AuthenticatedUser, UserRole } from '@fincore/shared-types';
import { store } from '../store';
import { ForbiddenError, ValidationError } from '../utils/errors';
import { detectPromptInjection, redactSensitiveText } from './security';

export interface McpToolDefinition {
  name: string;
  description: string;
  mode: 'READ_ONLY' | 'WRITE_REQUIRES_APPROVAL';
  allowedRoles: UserRole[];
  timeoutMs: number;
  jsonSchema: Record<string, unknown>;
  inputSchema: z.ZodTypeAny;
  execute: (user: AuthenticatedUser, args: unknown) => Promise<Record<string, unknown>>;
}

const txLookupSchema = z.object({
  transferId: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(10).default(5),
});

const statementSummarySchema = z.object({
  walletId: z.string().uuid().optional(),
});

const riskSummarySchema = z.object({
  alertId: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(10).default(5),
});

const proposeDisputeSchema = z.object({
  transferId: z.string().uuid(),
  reasonCode: z.enum(['UNAUTHORIZED', 'DUPLICATE_CHARGE', 'SERVICE_NOT_RECEIVED', 'AMOUNT_ERROR']),
  summary: z.string().min(10).max(400),
});

const proposeRiskNoteSchema = z.object({
  alertId: z.string().uuid(),
  recommendedStatus: z.enum(['INVESTIGATING', 'FALSE_POSITIVE', 'CONFIRMED_SUSPICIOUS']),
  note: z.string().min(5).max(400),
});

function guardArguments(rawArgs: unknown) {
  const serialized = JSON.stringify(rawArgs || {});
  const injection = detectPromptInjection(serialized);
  if (injection.flagged) {
    throw new ValidationError(`Unsafe tool argument blocked: ${injection.reason}`);
  }
}

export const MCP_TOOLS: Record<string, McpToolDefinition> = {
  readonly_tx_lookup: {
    name: 'readonly_tx_lookup',
    description: 'Read-only lookup of authorized simulated transfers.',
    mode: 'READ_ONLY',
    allowedRoles: [
      UserRole.CUSTOMER,
      UserRole.SUPPORT_AGENT,
      UserRole.OPERATIONS_ANALYST,
      UserRole.FINANCE_ADMIN,
      UserRole.PLATFORM_ADMIN,
    ],
    timeoutMs: 2000,
    jsonSchema: {
      type: 'object',
      properties: {
        transferId: { type: 'string', format: 'uuid' },
        limit: { type: 'integer', minimum: 1, maximum: 10 },
      },
      additionalProperties: false,
    },
    inputSchema: txLookupSchema,
    async execute(user, args) {
      const parsed = txLookupSchema.parse(args);
      let transfers = Array.from(store.state.transfers.values());
      if (user.role === UserRole.CUSTOMER) {
        transfers = transfers.filter((t) => t.userId === user.id);
      }
      if (parsed.transferId) {
        transfers = transfers.filter((t) => t.id === parsed.transferId);
      }
      return {
        simulated: true,
        count: transfers.length,
        transfers: transfers.slice(0, parsed.limit).map((t) => ({
          id: t.id,
          amountMinor: t.amountMinor,
          feeMinor: t.feeMinor,
          currency: t.currency,
          status: t.status,
          description: redactSensitiveText(t.description),
          createdAt: t.createdAt,
        })),
      };
    },
  },

  readonly_statement_summary: {
    name: 'readonly_statement_summary',
    description: 'Read-only summary of simulated wallet balances and recent ledger activity.',
    mode: 'READ_ONLY',
    allowedRoles: [
      UserRole.CUSTOMER,
      UserRole.SUPPORT_AGENT,
      UserRole.OPERATIONS_ANALYST,
      UserRole.FINANCE_ADMIN,
      UserRole.PLATFORM_ADMIN,
    ],
    timeoutMs: 2000,
    jsonSchema: {
      type: 'object',
      properties: {
        walletId: { type: 'string', format: 'uuid' },
      },
      additionalProperties: false,
    },
    inputSchema: statementSummarySchema,
    async execute(user, args) {
      const parsed = statementSummarySchema.parse(args);
      let wallets = Array.from(store.state.wallets.values());
      if (user.role === UserRole.CUSTOMER) {
        wallets = wallets.filter((w) => w.userId === user.id);
      }
      if (parsed.walletId) {
        wallets = wallets.filter((w) => w.id === parsed.walletId);
      }
      return {
        simulated: true,
        wallets: wallets.map((w) => {
          const acc = store.state.financialAccounts.get(w.accountId);
          return {
            walletId: w.id,
            name: w.name,
            currency: w.currency,
            availableMinor: acc?.availableMinor ?? 0,
            pendingMinor: acc?.pendingMinor ?? 0,
          };
        }),
      };
    },
  },

  readonly_risk_summary: {
    name: 'readonly_risk_summary',
    description: 'Read-only operations lookup of decision-support risk alerts.',
    mode: 'READ_ONLY',
    allowedRoles: [
      UserRole.OPERATIONS_ANALYST,
      UserRole.FINANCE_ADMIN,
      UserRole.PLATFORM_ADMIN,
    ],
    timeoutMs: 2000,
    jsonSchema: {
      type: 'object',
      properties: {
        alertId: { type: 'string', format: 'uuid' },
        limit: { type: 'integer', minimum: 1, maximum: 10 },
      },
      additionalProperties: false,
    },
    inputSchema: riskSummarySchema,
    async execute(_user, args) {
      const parsed = riskSummarySchema.parse(args);
      let alerts = Array.from(store.state.riskAlerts.values());
      if (parsed.alertId) {
        alerts = alerts.filter((a) => a.id === parsed.alertId);
      }
      return {
        decisionSupportNotice: 'Risk scores are decision-support indicators, not proof of fraud.',
        alerts: alerts.slice(0, parsed.limit),
      };
    },
  },

  propose_dispute_draft: {
    name: 'propose_dispute_draft',
    description: 'Proposes creating a customer dispute (requires explicit human approval before committing).',
    mode: 'WRITE_REQUIRES_APPROVAL',
    allowedRoles: [UserRole.CUSTOMER, UserRole.SUPPORT_AGENT, UserRole.PLATFORM_ADMIN],
    timeoutMs: 2000,
    jsonSchema: {
      type: 'object',
      required: ['transferId', 'reasonCode', 'summary'],
      properties: {
        transferId: { type: 'string', format: 'uuid' },
        reasonCode: {
          type: 'string',
          enum: ['UNAUTHORIZED', 'DUPLICATE_CHARGE', 'SERVICE_NOT_RECEIVED', 'AMOUNT_ERROR'],
        },
        summary: { type: 'string', minLength: 10, maxLength: 400 },
      },
      additionalProperties: false,
    },
    inputSchema: proposeDisputeSchema,
    async execute(user, args) {
      const parsed = proposeDisputeSchema.parse(args);
      const transfer = store.state.transfers.get(parsed.transferId);
      if (!transfer) throw new ValidationError('Referenced transfer does not exist');
      if (user.role === UserRole.CUSTOMER && transfer.userId !== user.id) {
        throw new ForbiddenError('Cannot propose dispute on another customer transfer');
      }
      return {
        proposalType: 'CREATE_DISPUTE',
        requiresHumanApproval: true,
        payload: parsed,
      };
    },
  },

  propose_risk_triage_note: {
    name: 'propose_risk_triage_note',
    description: 'Proposes updating a risk alert status (requires explicit analyst approval).',
    mode: 'WRITE_REQUIRES_APPROVAL',
    allowedRoles: [UserRole.OPERATIONS_ANALYST, UserRole.FINANCE_ADMIN, UserRole.PLATFORM_ADMIN],
    timeoutMs: 2000,
    jsonSchema: {
      type: 'object',
      required: ['alertId', 'recommendedStatus', 'note'],
      properties: {
        alertId: { type: 'string', format: 'uuid' },
        recommendedStatus: {
          type: 'string',
          enum: ['INVESTIGATING', 'FALSE_POSITIVE', 'CONFIRMED_SUSPICIOUS'],
        },
        note: { type: 'string', minLength: 5, maxLength: 400 },
      },
      additionalProperties: false,
    },
    inputSchema: proposeRiskNoteSchema,
    async execute(_user, args) {
      const parsed = proposeRiskNoteSchema.parse(args);
      const alert = store.state.riskAlerts.get(parsed.alertId);
      if (!alert) throw new ValidationError('Referenced risk alert does not exist');
      return {
        proposalType: 'UPDATE_RISK_ALERT',
        requiresHumanApproval: true,
        payload: parsed,
      };
    },
  },
};

export async function invokeMcpTool(
  user: AuthenticatedUser,
  toolName: string,
  args: unknown
): Promise<Record<string, unknown>> {
  const tool = MCP_TOOLS[toolName];
  if (!tool) {
    throw new ValidationError(`Unknown or disallowed tool: ${toolName}`);
  }
  if (!tool.allowedRoles.includes(user.role)) {
    throw new ForbiddenError(`Role ${user.role} is not authorized to invoke tool ${toolName}`);
  }
  guardArguments(args);

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error(`Tool ${toolName} timed out`)), tool.timeoutMs)
  );

  const result = await Promise.race([tool.execute(user, args), timeoutPromise]);
  return result;
}
