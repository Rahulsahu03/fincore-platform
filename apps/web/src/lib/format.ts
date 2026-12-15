import { CURRENCY_SYMBOLS } from '@fincore/config';
import { CurrencyCode } from '@fincore/shared-types';

/**
 * Formats integer minor units (e.g. 250000 -> "$2,500.00") without floating-point arithmetic.
 */
export function formatMinorUnits(amountMinor: number, currency: CurrencyCode = CurrencyCode.USD): string {
  const safeInt = Number.isFinite(amountMinor) ? Math.trunc(amountMinor) : 0;
  const negative = safeInt < 0;
  const abs = Math.abs(safeInt);
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const symbol = CURRENCY_SYMBOLS[currency] || '$';
  const formattedMajor = major.toLocaleString('en-US');
  const formattedMinor = String(minor).padStart(2, '0');
  return `${negative ? '-' : ''}${symbol}${formattedMajor}.${formattedMinor} ${currency}`;
}

export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getStatusBadgeClass(status: string): string {
  switch (status) {
    case 'SETTLED':
    case 'SUCCEEDED':
    case 'MATCHED':
    case 'COMPLETED':
    case 'RESOLVED_REFUNDED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'HELD':
    case 'OPEN':
    case 'INVESTIGATING':
    case 'AWAITING_HUMAN_APPROVAL':
    case 'REQUIRES_CONFIRMATION':
      return 'bg-amber-50 text-amber-700 border-amber-200';
    case 'FAILED':
    case 'REVERSED':
    case 'REJECTED':
    case 'AMOUNT_MISMATCH':
    case 'HIGH':
    case 'CRITICAL':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}
