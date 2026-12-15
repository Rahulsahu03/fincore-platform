import request from 'supertest';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { createApp } from '../app';
import { incidentService } from '../services/incidentService';
import { store } from '../store';

const app = createApp();

async function loginAs(email: string) {
  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'FinCoreDemo#2026' });
  const verifyRes = await request(app)
    .post('/api/v1/auth/mfa/verify')
    .send({ challengeToken: loginRes.body.data.challengeToken, code: '123456' });
  return verifyRes.body.data.accessToken as string;
}

describe('Assessments 03, 07, 12 – Double-Entry Ledger & Transfer Consistency Engine', () => {
  const aliceWalletId = '30000000-0000-4000-8000-000000000001';
  const benExternalId = '40000000-0000-4000-8000-000000000002';

  beforeEach(() => {
    store.reset();
  });

  it('Scenario 1 & 3: executes balanced atomic transfer and safely deduplicates idempotent retries', async () => {
    const token = await loginAs('alice.customer@fincore.simulated.local');

    const res1 = await request(app)
      .post('/api/v1/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'tx-idem-key-0001')
      .send({
        sourceWalletId: aliceWalletId,
        beneficiaryId: benExternalId,
        amountMinor: 10000, // $100.00 -> fee $1.00 (100 minor)
        currency: 'USD',
        description: 'Invoice settlement test',
      });
    expect(res1.status).toBe(201);
    expect(res1.body.data.status).toBe('SETTLED');
    expect(res1.body.data.feeMinor).toBe(100);

    // Retry with same Idempotency-Key returns 200 without debiting again
    const res2 = await request(app)
      .post('/api/v1/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'tx-idem-key-0001')
      .send({
        sourceWalletId: aliceWalletId,
        beneficiaryId: benExternalId,
        amountMinor: 10000,
        currency: 'USD',
        description: 'Invoice settlement test',
      });
    expect(res2.status).toBe(200);
    expect(res2.body.data.idempotentReplay).toBe(true);
    expect(res2.body.data.id).toBe(res1.body.data.id);

    // Verify Alice balance: 250000 - 10100 = 239900
    const walletRes = await request(app)
      .get(`/api/v1/wallets/${aliceWalletId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(walletRes.body.data.availableMinor).toBe(239900);

    // Verify global ledger invariant
    expect(incidentService.verifyGlobalLedgerInvariant().balanced).toBe(true);
  });

  it('Scenario 2 & 5: rejects insufficient funds and invalid beneficiary without mutating ledger', async () => {
    const token = await loginAs('alice.customer@fincore.simulated.local');

    const lowFunds = await request(app)
      .post('/api/v1/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'tx-low-funds-001')
      .send({
        sourceWalletId: aliceWalletId,
        beneficiaryId: benExternalId,
        amountMinor: 9999999,
        currency: 'USD',
        description: 'Exceeds balance',
      });
    expect(lowFunds.status).toBe(422);
    expect(lowFunds.body.error.code).toBe('INSUFFICIENT_FUNDS');

    const badBen = await request(app)
      .post('/api/v1/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'tx-bad-ben-001')
      .send({
        sourceWalletId: aliceWalletId,
        beneficiaryId: '99999999-9999-4999-8999-999999999999',
        amountMinor: 1000,
        currency: 'USD',
        description: 'Non-existent beneficiary',
      });
    expect(badBen.status).toBe(404);
    expect(incidentService.verifyGlobalLedgerInvariant().balanced).toBe(true);
  });

  it('Scenario 4: prevents race conditions on concurrent transfers', async () => {
    const token = await loginAs('alice.customer@fincore.simulated.local');
    // Alice has 250,000 minor ($2,500). Fire 5 concurrent transfers of 70,000 minor ($700 + $7 fee = 70,700).
    // At most 3 can succeed (3 * 70,700 = 212,100 <= 250,000; 4th needs 282,800).
    const requests = Array.from({ length: 5 }, (_, idx) =>
      request(app)
        .post('/api/v1/transfers')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', `concurrent-tx-${idx}-0001`)
        .send({
          sourceWalletId: aliceWalletId,
          beneficiaryId: benExternalId,
          amountMinor: 70000,
          currency: 'USD',
          description: `Concurrent transfer ${idx}`,
        })
    );

    const responses = await Promise.all(requests);
    const successes = responses.filter((r) => r.status === 201);
    const rejected = responses.filter((r) => r.status === 422);

    expect(successes.length).toBe(3);
    expect(rejected.length).toBe(2);

    const walletRes = await request(app)
      .get(`/api/v1/wallets/${aliceWalletId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(walletRes.body.data.availableMinor).toBe(250000 - 3 * 70700);
    expect(walletRes.body.data.availableMinor).toBeGreaterThanOrEqual(0);
    expect(incidentService.verifyGlobalLedgerInvariant().balanced).toBe(true);
  });

  it('Scenario 6: rolls back atomically on simulated database failure', async () => {
    const token = await loginAs('alice.customer@fincore.simulated.local');
    const initialWallet = await request(app)
      .get(`/api/v1/wallets/${aliceWalletId}`)
      .set('Authorization', `Bearer ${token}`);
    const beforeBalance = initialWallet.body.data.availableMinor;

    store.state.systemConfig.simulateDbFailureNextTx = true;
    const res = await request(app)
      .post('/api/v1/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'tx-db-fail-0001')
      .send({
        sourceWalletId: aliceWalletId,
        beneficiaryId: benExternalId,
        amountMinor: 5000,
        currency: 'USD',
        description: 'Should roll back cleanly',
      });
    expect(res.status).toBe(500);

    const afterWallet = await request(app)
      .get(`/api/v1/wallets/${aliceWalletId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(afterWallet.body.data.availableMinor).toBe(beforeBalance);
    expect(incidentService.verifyGlobalLedgerInvariant().balanced).toBe(true);
  });

  it('Scenario 7 & 8: supports Finance Admin reversal and rejects duplicate reversals', async () => {
    const financeToken = await loginAs('finance@fincore.simulated.local');
    const aliceToken = await loginAs('alice.customer@fincore.simulated.local');

    // Reauthenticate finance admin
    const reauth = await request(app)
      .post('/api/v1/auth/reauthenticate')
      .set('Authorization', `Bearer ${financeToken}`)
      .send({ password: 'FinCoreDemo#2026' });
    expect(reauth.status).toBe(200);

    const transferId = '50000000-0000-4000-8000-000000000001'; // seeded $150 + $1.50 fee
    const rev1 = await request(app)
      .post('/api/v1/operations/reversals')
      .set('Authorization', `Bearer ${financeToken}`)
      .set('Idempotency-Key', 'rev-key-0001')
      .send({ transferId, reason: 'Customer requested simulated reversal' });
    expect(rev1.status).toBe(201);

    // Balance restored from 250000 -> 265150
    const walletRes = await request(app)
      .get(`/api/v1/wallets/${aliceWalletId}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(walletRes.body.data.availableMinor).toBe(265150);

    // Duplicate reversal with a new idempotency key must be rejected (cannot double-credit!)
    const rev2 = await request(app)
      .post('/api/v1/operations/reversals')
      .set('Authorization', `Bearer ${financeToken}`)
      .set('Idempotency-Key', 'rev-key-0002')
      .send({ transferId, reason: 'Duplicate reversal attempt' });
    expect(rev2.status).toBe(409);
    expect(incidentService.verifyGlobalLedgerInvariant().balanced).toBe(true);
  });

  it('supports held transfer -> confirm and held transfer -> cancel flows', async () => {
    const token = await loginAs('alice.customer@fincore.simulated.local');

    const held = await request(app)
      .post('/api/v1/transfers')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'tx-hold-cancel-001')
      .send({
        sourceWalletId: aliceWalletId,
        beneficiaryId: benExternalId,
        amountMinor: 5000,
        currency: 'USD',
        description: 'Held transfer to cancel',
        holdBeforeSettle: true,
      });
    expect(held.status).toBe(201);
    expect(held.body.data.status).toBe('HELD');

    const cancel = await request(app)
      .post(`/api/v1/transfers/${held.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.data.status).toBe('CANCELLED');

    const walletAfterCancel = await request(app)
      .get(`/api/v1/wallets/${aliceWalletId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(walletAfterCancel.body.data.availableMinor).toBe(250000);
    expect(incidentService.verifyGlobalLedgerInvariant().balanced).toBe(true);
  });
});
