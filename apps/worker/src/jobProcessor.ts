import { sendSandboxNotification } from './adapters/sandboxNotificationAdapter';

export type JobType = 'SETTLEMENT_PROCESS' | 'NOTIFICATION_DISPATCH' | 'RECONCILIATION_RUN' | 'AI_REINDEX';

export interface FinCoreJob {
  jobId: string;
  idempotencyKey: string;
  type: JobType;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
}

export interface FailedJobRecord {
  jobId: string;
  idempotencyKey: string;
  type: JobType;
  error: string;
  failedAt: string;
}

export class IdempotentJobProcessor {
  private processedKeys = new Set<string>();
  public readonly failedJobs: FailedJobRecord[] = [];

  async process(job: FinCoreJob): Promise<{ status: 'COMPLETED' | 'SKIPPED_DUPLICATE' | 'DEAD_LETTERED'; detail?: unknown }> {
    if (this.processedKeys.has(job.idempotencyKey)) {
      return { status: 'SKIPPED_DUPLICATE' };
    }

    try {
      let detail: unknown;
      if (job.type === 'NOTIFICATION_DISPATCH') {
        detail = await sendSandboxNotification({
          idempotencyKey: job.idempotencyKey,
          channel: (job.payload.channel as 'EMAIL_SANDBOX' | 'SMS_SANDBOX') || 'EMAIL_SANDBOX',
          recipient: String(job.payload.recipient || ''),
          subject: String(job.payload.subject || 'FinCore Notification'),
          body: String(job.payload.body || ''),
        });
      } else if (job.type === 'SETTLEMENT_PROCESS') {
        if (job.payload.simulateFailure) {
          throw new Error('SIMULATED_SETTLEMENT_RAIL_FAILURE');
        }
        detail = { settled: true, transferId: job.payload.transferId };
      } else if (job.type === 'RECONCILIATION_RUN') {
        detail = { reconciled: true, runAt: new Date().toISOString() };
      } else {
        detail = { reindexed: true };
      }

      this.processedKeys.add(job.idempotencyKey);
      return { status: 'COMPLETED', detail };
    } catch (err) {
      if (job.attempts >= job.maxAttempts) {
        this.failedJobs.push({
          jobId: job.jobId,
          idempotencyKey: job.idempotencyKey,
          type: job.type,
          error: err instanceof Error ? err.message : String(err),
          failedAt: new Date().toISOString(),
        });
        return { status: 'DEAD_LETTERED' };
      }
      throw err;
    }
  }

  async recoverFailedJob(jobId: string, overridePayload?: Record<string, unknown>) {
    const idx = this.failedJobs.findIndex((f) => f.jobId === jobId);
    if (idx === -1) throw new Error('Failed job not found');
    const failed = this.failedJobs[idx];
    this.failedJobs.splice(idx, 1);
    return this.process({
      jobId: failed.jobId,
      idempotencyKey: failed.idempotencyKey,
      type: failed.type,
      payload: overridePayload || {},
      attempts: 1,
      maxAttempts: 3,
    });
  }
}
