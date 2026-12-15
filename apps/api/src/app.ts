import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestContextMiddleware } from './middleware/requestContext';
import { openApiSpec } from './openapi/spec';
import { aiRouter } from './routes/aiRoutes';
import { authRouter } from './routes/authRoutes';
import { beneficiaryRouter } from './routes/beneficiaryRoutes';
import { disputeRouter } from './routes/disputeRoutes';
import { operationsRouter } from './routes/operationsRoutes';
import { paymentRouter } from './routes/paymentRoutes';
import { transferRouter } from './routes/transferRoutes';
import { walletRouter } from './routes/walletRoutes';
import { incidentService } from './services/incidentService';
import { store } from './store';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (origin === env.corsOrigin || origin.endsWith('.vercel.app') || origin.startsWith('http://localhost:')) {
          return cb(null, true);
        }
        return cb(null, false);
      },
      credentials: true,
    })
  );

  // Capture rawBody for webhook HMAC-SHA256 verification
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf-8');
      },
    })
  );

  app.use(requestContextMiddleware);

  if (env.nodeEnv !== 'test') {
    const limiter = rateLimit({
      windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
      max: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 300),
      standardHeaders: true,
      legacyHeaders: false,
    });
    app.use('/api', limiter);
  }

  // Health, readiness & Prometheus metrics (exposed both at root for internal bindings and under /api for public rewrites)
  const healthHandler = (_req: express.Request, res: express.Response) => {
    res.json({
      status: 'ok',
      service: 'fincore-api',
      simulated: true,
      storageMode: env.storageMode,
      timestamp: new Date().toISOString(),
    });
  };
  const readyHandler = (_req: express.Request, res: express.Response) => {
    const invariant = incidentService.verifyGlobalLedgerInvariant();
    res.status(invariant.balanced ? 200 : 503).json({
      ready: invariant.balanced,
      ledgerBalanced: invariant.balanced,
      totalTransactions: invariant.totalTransactions,
    });
  };
  const metricsHandler = (_req: express.Request, res: express.Response) => {
    const invariant = incidentService.verifyGlobalLedgerInvariant();
    const lines = [
      '# HELP fincore_ledger_balanced Whether global debits equal credits (1=true, 0=false)',
      '# TYPE fincore_ledger_balanced gauge',
      `fincore_ledger_balanced ${invariant.balanced ? 1 : 0}`,
      '# HELP fincore_transfers_total Total simulated transfers created',
      '# TYPE fincore_transfers_total counter',
      `fincore_transfers_total ${store.state.transfers.size}`,
      '# HELP fincore_ai_requests_total Total AI requests processed',
      '# TYPE fincore_ai_requests_total counter',
      `fincore_ai_requests_total ${store.state.aiRequestMetadata.length}`,
      '# HELP fincore_ai_fallbacks_total Total AI fallback activations',
      '# TYPE fincore_ai_fallbacks_total counter',
      `fincore_ai_fallbacks_total ${store.state.aiRequestMetadata.filter((m) => m.degradedFallback).length}`,
    ];
    res.setHeader('Content-Type', 'text/plain; version=0.0.4');
    res.send(lines.join('\n') + '\n');
  };

  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);
  app.get('/ready', readyHandler);
  app.get('/api/ready', readyHandler);
  app.get('/metrics', metricsHandler);
  app.get('/api/metrics', metricsHandler);

  // OpenAPI & Swagger UI (wrapped safely for serverless environments)
  app.get('/api/openapi.json', (_req, res) => {
    res.json(openApiSpec);
  });
  try {
    app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));
  } catch {
    app.get('/api/docs', (_req, res) => {
      res.json({
        message: 'Swagger static UI assets unavailable in this runtime; inspect /api/openapi.json',
        openApiUrl: '/api/openapi.json',
      });
    });
  }

  // Versioned REST APIs (/api/v1)
  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/wallets', walletRouter);
  app.use('/api/v1/beneficiaries', beneficiaryRouter);
  app.use('/api/v1/transfers', transferRouter);
  app.use('/api/v1/payments', paymentRouter);
  app.use('/api/v1/disputes', disputeRouter);
  app.use('/api/v1/operations', operationsRouter);
  app.use('/api/v1/ai', aiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
