import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it } from '@jest/globals';
import { CurrencyCode } from '@fincore/shared-types';
import { CashflowChart } from '@/components/CashflowChart';
import { formatMinorUnits, getStatusBadgeClass } from '@/lib/format';

describe('Assessment 01 – Financial Frontend Formatting & Components', () => {
  it('formats minor units without floating-point rounding drift', () => {
    expect(formatMinorUnits(250000, CurrencyCode.USD)).toBe('$2,500.00 USD');
    expect(formatMinorUnits(105, CurrencyCode.USD)).toBe('$1.05 USD');
    expect(formatMinorUnits(-5099, CurrencyCode.EUR)).toBe('-€50.99 EUR');
  });

  it('assigns semantic status badge styles', () => {
    expect(getStatusBadgeClass('SETTLED')).toContain('emerald');
    expect(getStatusBadgeClass('HELD')).toContain('amber');
    expect(getStatusBadgeClass('FAILED')).toContain('rose');
  });

  it('renders CashflowChart empty state and populated bars', () => {
    const { rerender } = render(<CashflowChart points={[]} />);
    expect(screen.getByText(/No simulated transaction activity/i)).toBeInTheDocument();

    rerender(
      <CashflowChart
        points={[
          { label: 'Top-up', amountMinor: 50000, kind: 'CREDIT' },
          { label: 'Invoice', amountMinor: 15000, kind: 'DEBIT' },
        ]}
      />
    );
    expect(screen.getByLabelText('Simulated transaction flow chart')).toBeInTheDocument();
    expect(screen.getByTitle('Top-up: $500.00')).toBeInTheDocument();
  });
});
