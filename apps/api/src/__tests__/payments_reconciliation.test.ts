import request from 'supertest';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { createApp } from '../app';
import { env } from '../config/env';
import { incidentService } from '../services/incidentService';
import { store } from '../store';
import { signWebhookPayload } from '../utils/crypto';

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

describe('Assessments 08, 12, 15 – Payment Provider Sandbox, Webhooks, Reconciliation & Incident Drills', () => {
  const aliceWalletId = '30000000-0000-4000-8000-000000000001';

  beforeEach(() => {
    store.reset();
  });

  it('verifies HMAC-SHA256 webhook signatures and deduplicates replayed webhook events', async () => {
    const aliceToken = await loginAs('alice.customer@fincore.simulated.local');

    // Create a payment intent ($200.00 = 20000 minor)
    const piRes = await request(app)
      .post('/api/v1/payments/intents')
      .set('Authorization', `Bearer ${aliceToken}`)
      .set('Idempotency-Key', 'pi-create-0001')
      .send({
        walletId: aliceWalletId,
        amountMinor: 20000,
        currency: 'USD',
        paymentMethod: 'SIMULATED_CARD',
        description: 'Top-up via webhook test',
      });
    expect(piRes.status).toBe(201);
    const piId = piRes.body.data.paymentIntent.id;

    const webhookPayload = {
      providerName: 'FINCORE_SANDBOX_PAY',
      providerEventId: 'evt_webhook_replay_001',
      eventType: 'payment_intent.succeeded',
      paymentIntentId: piId,
      amountMinor: 20000,
      currency: 'USD',
    };
    const rawBody = JSON.stringify(webhookPayload);
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = signWebhookPayload(rawBody, env.webhookSecret, ts);

    // Invalid signature must be rejected
    const badSigRes = await request(app)
      .post('/api/v1/payments/webhooks/sandbox')
      .set('x-fincore-timestamp', ts)
      .set('x-fincore-signature', '00'.repeat(32))
      .send(webhookPayload);
    expect(badSigRes.status).toBe(401);

    // Valid signature credits wallet once
    const goodRes = await request(app)
      .post('/api/v1/payments/webhooks/sandbox')
      .set('x-fincore-timestamp', ts)
      .set('x-fincore-signature', sig)
      .send(webhookPayload);
    expect(goodRes.status).toBe(200);
    expect(goodRes.body.data.duplicateIgnored).toBe(false);

    // Replay same webhook -> deduplicated, wallet NOT credited twice
    const replayRes = await request(app)
      .post('/api/v1/payments/webhooks/sandbox')
      .set('x-fincore-timestamp', ts)
      .set('x-fincore-signature', sig)
      .send(webhookPayload);
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.duplicateIgnored).toBe(true);

    const walletRes = await request(app)
      .get(`/api/v1/wallets/${aliceWalletId}`)
      .set('Authorization', `Bearer ${aliceToken}`);
    expect(walletRes.body.data.availableMinor).toBe(270000);
    expect(incidentService.verifyGlobalLedgerInvariant().balanced).toBe(true);
  });

  it('detects mismatched settlements and unbalanced ledger incident drills safely', async () => {
    const adminToken = await loginAs('admin@fincore.simulated.local');
    const opsToken = await loginAs('ops@fincore.simulated.local');

    // Drill 1: Unbalanced ledger attempt must be rejected
    const unbalancedRes = await request(app)
      .post('/api/v1/operations/incidents/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ scenario: 'UNBALANCED_LEDGER_ATTEMPT' });
    expect(unbalancedRes.status).toBe(200);
    expect(unbalancedRes.body.data.contained).toBe(true);
    expect(unbalancedRes.body.data.ledgerInvariant.balanced).toBe(true);

    // Drill 2: Mismatched settlement detected by reconciliation engine
    const mismatchRes = await request(app)
      .post('/api/v1/operations/incidents/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ scenario: 'MISMATCHED_SETTLEMENT' });
    expect(mismatchRes.status).toBe(200);

    const reconRes = await request(app)
      .post('/api/v1/operations/reconciliation/run')
      .set('Authorization', `Bearer ${opsToken}`);
    expect(reconRes.status).toBe(200);
    expect(reconRes.body.data.discrepancies).toBeGreaterThanOrEqual(1);
    expect(
      reconRes.body.data.items.some((i: { status: string }) => i.status === 'AMOUNT_MISMATCH')
    ).toBe(true);
  });
});
