import dotenv from 'dotenv';
import { Worker } from 'bullmq';
import IORedis from 'ioredis';
import { IdempotentJobProcessor, JobType } from './jobProcessor';

dotenv.config();

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const processor = new IdempotentJobProcessor();

async function startWorker() {
  const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });

  const worker = new Worker(
    'fincore-jobs',
    async (job) => {
      return processor.process({
        jobId: String(job.id),
        idempotencyKey: String(job.data.idempotencyKey || job.id),
        type: job.name as JobType,
        payload: job.data,
        attempts: job.attemptsMade + 1,
        maxAttempts: job.opts.attempts || 3,
      });
    },
    { connection, concurrency: 5 }
  );

  worker.on('completed', (job) => {
    console.log(JSON.stringify({ level: 'INFO', event: 'job_completed', jobId: job.id, name: job.name }));
  });

  worker.on('failed', (job, err) => {
    console.error(JSON.stringify({ level: 'ERROR', event: 'job_failed', jobId: job?.id, error: err.message }));
  });

  const shutdown = async () => {
    await worker.close();
    await connection.quit();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  console.log(JSON.stringify({ level: 'INFO', service: 'fincore-worker', status: 'listening', redisUrl: '[CONFIGURED]' }));
}

if (require.main === module) {
  startWorker().catch((err) => {
    console.error('Worker startup failed:', err);
    process.exit(1);
  });
}
