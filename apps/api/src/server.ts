import { createApp } from './app';
import { env } from './config/env';
import { logger } from './utils/logger';

const app = createApp();
const server = app.listen(env.port, () => {
  logger.info('FinCore API listening', {
    port: env.port,
    nodeEnv: env.nodeEnv,
    storageMode: env.storageMode,
    aiProvider: env.aiProvider,
  });
});

function shutdown(signal: string) {
  logger.info('Graceful shutdown initiated', { signal });
  server.close(() => {
    logger.info('FinCore API HTTP server closed cleanly');
    process.exit(0);
  });
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
