import { CurrencyCode, UserRole } from '@fincore/shared-types';

export type Permission =
  | 'profile:read'
  | 'profile:update'
  | 'wallet:create'
  | 'wallet:read:own'
  | 'wallet:read:all'
  | 'beneficiary:manage:own'
  | 'transfer:create:own'
  | 'transfer:read:own'
  | 'transfer:read:all'
  | 'transfer:cancel:own'
  | 'payment:create:own'
  | 'payment:read:own'
  | 'payment:read:all'
  | 'statement:read:own'
  | 'statement:read:all'
  | 'dispute:create:own'
  | 'dispute:read:own'
  | 'dispute:read:all'
  | 'dispute:investigate'
  | 'dispute:escalate'
  | 'dispute:resolve'
  | 'refund:execute'
  | 'reversal:execute'
  | 'settlement:manage'
  | 'reconciliation:run'
  | 'reconciliation:read'
  | 'ledger:read:all'
  | 'risk:read'
  | 'risk:investigate'
  | 'report:financial:read'
  | 'report:operations:read'
  | 'audit:read'
  | 'user:manage'
  | 'system:configure'
  | 'system:monitor'
  | 'incident:simulate'
  | 'ai:customer:use'
  | 'ai:operations:use'
  | 'agent:approve:own'
  | 'agent:approve:operations';

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  [UserRole.CUSTOMER]: [
    'profile:read',
    'profile:update',
    'wallet:create',
    'wallet:read:own',
    'beneficiary:manage:own',
    'transfer:create:own',
    'transfer:read:own',
    'transfer:cancel:own',
    'payment:create:own',
    'payment:read:own',
    'statement:read:own',
    'dispute:create:own',
    'dispute:read:own',
    'ai:customer:use',
    'agent:approve:own',
  ],
  [UserRole.SUPPORT_AGENT]: [
    'profile:read',
    'wallet:read:all',
    'transfer:read:all',
    'payment:read:all',
    'dispute:read:all',
    'dispute:investigate',
    'dispute:escalate',
    'ai:operations:use',
  ],
  [UserRole.OPERATIONS_ANALYST]: [
    'profile:read',
    'wallet:read:all',
    'transfer:read:all',
    'payment:read:all',
    'dispute:read:all',
    'dispute:investigate',
    'dispute:escalate',
    'settlement:manage',
    'reconciliation:run',
    'reconciliation:read',
    'risk:read',
    'risk:investigate',
    'report:operations:read',
    'ai:operations:use',
    'agent:approve:operations',
  ],
  [UserRole.FINANCE_ADMIN]: [
    'profile:read',
    'wallet:read:all',
    'transfer:read:all',
    'payment:read:all',
    'statement:read:all',
    'dispute:read:all',
    'dispute:resolve',
    'refund:execute',
    'reversal:execute',
    'settlement:manage',
    'reconciliation:read',
    'reconciliation:run',
    'ledger:read:all',
    'report:financial:read',
    'report:operations:read',
    'ai:operations:use',
    'agent:approve:operations',
  ],
  [UserRole.PLATFORM_ADMIN]: [
    'profile:read',
    'profile:update',
    'wallet:read:all',
    'transfer:read:all',
    'payment:read:all',
    'statement:read:all',
    'dispute:read:all',
    'ledger:read:all',
    'risk:read',
    'reconciliation:read',
    'report:financial:read',
    'report:operations:read',
    'audit:read',
    'user:manage',
    'system:configure',
    'system:monitor',
    'incident:simulate',
    'ai:operations:use',
    'agent:approve:operations',
  ],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export const CURRENCY_DECIMALS: Record<CurrencyCode, number> = {
  [CurrencyCode.USD]: 2,
  [CurrencyCode.EUR]: 2,
  [CurrencyCode.GBP]: 2,
  [CurrencyCode.INR]: 2,
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  [CurrencyCode.USD]: '$',
  [CurrencyCode.EUR]: '€',
  [CurrencyCode.GBP]: '£',
  [CurrencyCode.INR]: '₹',
};

export const SIMULATION_DISCLAIMER =
  'SIMULATED FINANCIAL DATA: Balances, transfers, and payment events are synthetic for educational evaluation only.';
