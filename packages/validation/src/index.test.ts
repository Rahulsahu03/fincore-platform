import { describe, expect, it } from '@jest/globals';
import {
  createDisputeSchema,
  createTransferSchema,
  positiveMinorAmountSchema,
  registerSchema,
} from './index';
import { CurrencyCode } from '@fincore/shared-types';

describe('@fincore/validation', () => {
  it('accepts valid positive minor integer amounts and rejects floats', () => {
    expect(positiveMinorAmountSchema.parse(1500)).toBe(1500);
    expect(() => positiveMinorAmountSchema.parse(15.25)).toThrow();
    expect(() => positiveMinorAmountSchema.parse(0)).toThrow();
    expect(() => positiveMinorAmountSchema.parse(-100)).toThrow();
  });

  it('validates registration password strength and normalizes email', () => {
    const parsed = registerSchema.parse({
      email: '  Alice@FinCore.Local ',
      password: 'StrongPassword1',
      fullName: 'Alice Demo',
    });
    expect(parsed.email).toBe('alice@fincore.local');

    expect(() =>
      registerSchema.parse({
        email: 'bad-email',
        password: 'weak',
        fullName: 'A',
      })
    ).toThrow();
  });

  it('requires either transferId or paymentIntentId for disputes', () => {
    expect(() =>
      createDisputeSchema.parse({
        reasonCode: 'UNAUTHORIZED',
        description: 'Unexpected debit in simulated ledger',
      })
    ).toThrow();

    const valid = createDisputeSchema.parse({
      transferId: '11111111-1111-4111-8111-111111111111',
      reasonCode: 'DUPLICATE_CHARGE',
      description: 'Charged twice for the same simulated transfer',
    });
    expect(valid.reasonCode).toBe('DUPLICATE_CHARGE');
  });

  it('validates transfer creation payload', () => {
    const valid = createTransferSchema.parse({
      sourceWalletId: '11111111-1111-4111-8111-111111111111',
      beneficiaryId: '22222222-2222-4222-8222-222222222222',
      amountMinor: 25000,
      currency: CurrencyCode.USD,
      description: 'Simulated rent payment',
    });
    expect(valid.amountMinor).toBe(25000);
  });
});
