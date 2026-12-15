import { describe, expect, it } from '@jest/globals';
import { IdempotentJobProcessor } from './jobProcessor';

describe('FinCore Background Worker Idempotency & Dead-Letter Recovery', () => {
  it('processes notification sandbox job once and skips duplicate idempotency key', async () => {
    const processor = new IdempotentJobProcessor();
    const job = {
      jobId: 'job-1',
      idempotencyKey: 'notif-001',
      type: 'NOTIFICATION_DISPATCH' as const,
      payload: {
        channel: 'EMAIL_SANDBOX',
        recipient: 'alice@fincore.simulated.local',
        subject: 'Transfer Settled',
        body: 'Your simulated transfer settled.',
      },
      attempts: 1,
      maxAttempts: 3,
    };

    const first = await processor.process(job);
    expect(first.status).toBe('COMPLETED');

    const duplicate = await processor.process(job);
    expect(duplicate.status).toBe('SKIPPED_DUPLICATE');
  });

  it('records failed job after maxAttempts and supports controlled recovery', async () => {
    const processor = new IdempotentJobProcessor();
    const failingJob = {
      jobId: 'job-fail-1',
      idempotencyKey: 'settle-fail-001',
      type: 'SETTLEMENT_PROCESS' as const,
      payload: { transferId: 't-1', simulateFailure: true },
      attempts: 3,
      maxAttempts: 3,
    };

    const res = await processor.process(failingJob);
    expect(res.status).toBe('DEAD_LETTERED');
    expect(processor.failedJobs).toHaveLength(1);

    const recovered = await processor.recoverFailedJob('job-fail-1', { transferId: 't-1', simulateFailure: false });
    expect(recovered.status).toBe('COMPLETED');
    expect(processor.failedJobs).toHaveLength(0);
  });
});
