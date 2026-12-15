import dotenv from 'dotenv';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

function requireOrDevDefault(key: string, devDefault: string): string {
  const val = process.env[key];
  if (val && val.trim().length > 0) return val;
  if (isProd) {
    throw new Error(`Missing required production environment variable: ${key}`);
  }
  return devDefault;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || process.env.API_PORT || 4000),
  corsOrigin: process.env.CORS_ORIGIN || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000'),
  databaseUrl: process.env.DATABASE_URL || '',
  storageMode: (process.env.FINCORE_STORAGE_MODE || (process.env.DATABASE_URL ? 'postgres' : 'memory')) as
    | 'memory'
    | 'postgres',
  jwtAccessSecret: requireOrDevDefault('JWT_ACCESS_SECRET', 'fincore-dev-access-secret-do-not-use-in-prod-32chars'),
  jwtRefreshSecret: requireOrDevDefault('JWT_REFRESH_SECRET', 'fincore-dev-refresh-secret-do-not-use-in-prod-32chars'),
  jwtAccessTtlSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS || 900),
  jwtRefreshTtlSeconds: Number(process.env.JWT_REFRESH_TTL_SECONDS || 604800),
  reauthTtlSeconds: Number(process.env.REAUTH_TTL_SECONDS || 300),
  analyticsBaseUrl: process.env.ANALYTICS_URL || process.env.ANALYTICS_BASE_URL || 'http://localhost:8000',
  serviceSharedSecret: requireOrDevDefault('SERVICE_SHARED_SECRET', 'fincore-dev-internal-service-secret'),
  webhookSecret: requireOrDevDefault('PAYMENT_PROVIDER_WEBHOOK_SECRET', 'fincore-dev-sandbox-webhook-secret'),
  providerTimeoutMs: Number(process.env.PAYMENT_PROVIDER_TIMEOUT_MS || 5000),
  providerMaxRetries: Number(process.env.PAYMENT_PROVIDER_MAX_RETRIES || 3),
  aiEnabled: (process.env.AI_ENABLED || 'true') === 'true',
  aiProvider: (process.env.AI_PROVIDER || 'mock') as 'mock' | 'openai_compatible',
  openaiBaseUrl: process.env.OPENAI_COMPATIBLE_BASE_URL || 'https://api.openai.com/v1',
  openaiApiKey: process.env.OPENAI_COMPATIBLE_API_KEY || '',
  openaiModel: process.env.OPENAI_COMPATIBLE_MODEL || 'gpt-4o-mini',
  aiTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 8000),
  aiMaxTokens: Number(process.env.AI_MAX_TOKENS || 800),
  aiDailyTokenBudget: Number(process.env.AI_DAILY_TOKEN_BUDGET || 100000),
  aiPromptVersion: process.env.AI_PROMPT_VERSION || 'v1.2.0',
  agentMaxIterations: Number(process.env.AGENT_MAX_ITERATIONS || 6),
};
