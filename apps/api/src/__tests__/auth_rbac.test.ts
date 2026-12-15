import request from 'supertest';
import { beforeEach, describe, expect, it } from '@jest/globals';
import { createApp } from '../app';
import { store } from '../store';

const app = createApp();

async function loginAs(email: string, password = 'FinCoreDemo#2026') {
  const loginRes = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(loginRes.status).toBe(200);
  const { challengeToken } = loginRes.body.data;

  const verifyRes = await request(app)
    .post('/api/v1/auth/mfa/verify')
    .send({ challengeToken, code: '123456' });
  expect(verifyRes.status).toBe(200);
  return verifyRes.body.data as {
    accessToken: string;
    refreshToken: string;
    user: { id: string; role: string };
  };
}

describe('Assessment 04 – Financial Identity, MFA, Refresh Rotation & RBAC', () => {
  beforeEach(() => {
    store.reset();
  });

  it('registers a customer, issues MFA challenge, verifies, and rotates refresh tokens with reuse detection', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'newuser@fincore.simulated.local',
      password: 'StrongPassword1',
      fullName: 'Charlie New',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.data.user.role).toBe('CUSTOMER');

    const session1 = await loginAs('newuser@fincore.simulated.local', 'StrongPassword1');
    const profileRes = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${session1.accessToken}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.email).toBe('newuser@fincore.simulated.local');

    // Rotate refresh token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session1.refreshToken });
    expect(refreshRes.status).toBe(200);
    const rotatedRefresh = refreshRes.body.data.refreshToken;
    const rotatedAccess = refreshRes.body.data.accessToken;
    expect(rotatedRefresh).not.toBe(session1.refreshToken);

    // Replay old refresh token -> triggers reuse detection and revokes entire session family
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session1.refreshToken });
    expect(replayRes.status).toBe(401);

    // Subsequent request with the rotated access token should now fail because family was revoked
    const revokedCheck = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${rotatedAccess}`);
    expect(revokedCheck.status).toBe(401);
  });

  it('enforces cross-customer isolation and role-based access control on backend', async () => {
    const alice = await loginAs('alice.customer@fincore.simulated.local');
    const bobWalletId = '30000000-0000-4000-8000-000000000002';

    // Alice cannot read Bob's wallet
    const bobWalletRes = await request(app)
      .get(`/api/v1/wallets/${bobWalletId}`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(bobWalletRes.status).toBe(403);

    // Customer cannot access ledger explorer, audit logs, or execute reversals
    const ledgerRes = await request(app)
      .get('/api/v1/operations/ledger')
      .set('Authorization', `Bearer ${alice.accessToken}`);
    expect(ledgerRes.status).toBe(403);

    const reversalRes = await request(app)
      .post('/api/v1/operations/reversals')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .set('Idempotency-Key', 'rev-attempt-001')
      .send({
        transferId: '50000000-0000-4000-8000-000000000001',
        reason: 'Unauthorized reversal attempt',
      });
    expect(reversalRes.status).toBe(403);

    // Support Agent can read disputes but cannot execute refunds
    const support = await loginAs('support@fincore.simulated.local');
    const disputesRes = await request(app)
      .get('/api/v1/disputes')
      .set('Authorization', `Bearer ${support.accessToken}`);
    expect(disputesRes.status).toBe(200);

    const supportRefundRes = await request(app)
      .post('/api/v1/operations/refunds')
      .set('Authorization', `Bearer ${support.accessToken}`)
      .set('Idempotency-Key', 'refund-attempt-001')
      .send({
        paymentIntentId: '60000000-0000-4000-8000-000000000001',
        amountMinor: 1000,
        reason: 'Support agent unauthorized refund',
      });
    expect(supportRefundRes.status).toBe(403);
  });
});
