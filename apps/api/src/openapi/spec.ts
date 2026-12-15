export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'FinCore Digital Wallet, Double-Entry Ledger & Payment Processing API',
    version: '1.0.0',
    description:
      'Educational simulated FinTech REST API under /api/v1. Uses integer minor units for money, immutable double-entry ledger postings, RBAC across 5 roles, HMAC-SHA256 webhooks, and bounded AI/agentic endpoints.',
  },
  servers: [{ url: '/api/v1', description: 'FinCore v1 API' }],
  components: {
    securitySchemes: {
      BearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    parameters: {
      IdempotencyKey: {
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
        schema: { type: 'string', minLength: 8, maxLength: 128 },
      },
    },
  },
  paths: {
    '/auth/register': { post: { tags: ['Auth'], summary: 'Register simulated customer account' } },
    '/auth/login': { post: { tags: ['Auth'], summary: 'Authenticate password and issue MFA challenge' } },
    '/auth/mfa/verify': { post: { tags: ['Auth'], summary: 'Verify simulated 6-digit MFA code and issue JWT + refresh token' } },
    '/auth/refresh': { post: { tags: ['Auth'], summary: 'Rotate refresh token with reuse detection' } },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Revoke active session', security: [{ BearerAuth: [] }] } },
    '/auth/reauthenticate': { post: { tags: ['Auth'], summary: 'Re-verify password before sensitive financial action', security: [{ BearerAuth: [] }] } },
    '/auth/profile': {
      get: { tags: ['Auth'], summary: 'Get authenticated user profile', security: [{ BearerAuth: [] }] },
      patch: { tags: ['Auth'], summary: 'Update profile fields', security: [{ BearerAuth: [] }] },
    },
    '/wallets': {
      get: { tags: ['Wallets'], summary: 'List authorized wallets', security: [{ BearerAuth: [] }] },
      post: { tags: ['Wallets'], summary: 'Create simulated wallet', security: [{ BearerAuth: [] }] },
    },
    '/wallets/{id}': { get: { tags: ['Wallets'], summary: 'Get wallet & account details', security: [{ BearerAuth: [] }] } },
    '/wallets/{id}/statements': { get: { tags: ['Wallets'], summary: 'Generate wallet statement & ledger entries', security: [{ BearerAuth: [] }] } },
    '/beneficiaries': {
      get: { tags: ['Beneficiaries'], summary: 'List customer beneficiaries', security: [{ BearerAuth: [] }] },
      post: { tags: ['Beneficiaries'], summary: 'Add beneficiary', security: [{ BearerAuth: [] }] },
    },
    '/beneficiaries/{id}': {
      patch: { tags: ['Beneficiaries'], summary: 'Update beneficiary', security: [{ BearerAuth: [] }] },
      delete: { tags: ['Beneficiaries'], summary: 'Deactivate beneficiary', security: [{ BearerAuth: [] }] },
    },
    '/beneficiaries/{id}/verify': { post: { tags: ['Beneficiaries'], summary: 'Verify beneficiary (simulated)', security: [{ BearerAuth: [] }] } },
    '/transfers': {
      get: { tags: ['Transfers'], summary: 'List authorized transfers', security: [{ BearerAuth: [] }] },
      post: {
        tags: ['Transfers'],
        summary: 'Execute atomic double-entry simulated transfer',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
      },
    },
    '/transfers/{id}': { get: { tags: ['Transfers'], summary: 'Get transfer details', security: [{ BearerAuth: [] }] } },
    '/transfers/{id}/confirm': { post: { tags: ['Transfers'], summary: 'Settle a held transfer', security: [{ BearerAuth: [] }] } },
    '/transfers/{id}/cancel': { post: { tags: ['Transfers'], summary: 'Cancel and release a held transfer', security: [{ BearerAuth: [] }] } },
    '/payments/intents': {
      get: { tags: ['Payments'], summary: 'List payment intents', security: [{ BearerAuth: [] }] },
      post: {
        tags: ['Payments'],
        summary: 'Create sandbox payment intent',
        security: [{ BearerAuth: [] }],
        parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }],
      },
    },
    '/payments/intents/{id}/confirm': { post: { tags: ['Payments'], summary: 'Confirm payment intent with sandbox provider', security: [{ BearerAuth: [] }] } },
    '/payments/webhooks/sandbox': { post: { tags: ['Payments'], summary: 'Receive HMAC-SHA256 signed sandbox provider webhook' } },
    '/disputes': {
      get: { tags: ['Disputes'], summary: 'List disputes', security: [{ BearerAuth: [] }] },
      post: { tags: ['Disputes'], summary: 'Raise dispute', security: [{ BearerAuth: [] }] },
    },
    '/disputes/{id}/status': { patch: { tags: ['Disputes'], summary: 'Update dispute status (staff)', security: [{ BearerAuth: [] }] } },
    '/disputes/{id}/notes': { post: { tags: ['Disputes'], summary: 'Add dispute investigation note', security: [{ BearerAuth: [] }] } },
    '/operations/refunds': { post: { tags: ['Operations'], summary: 'Execute payment refund (Finance Admin + Reauth)', security: [{ BearerAuth: [] }] } },
    '/operations/reversals': { post: { tags: ['Operations'], summary: 'Reverse settled transfer (Finance Admin + Reauth)', security: [{ BearerAuth: [] }] } },
    '/operations/reconciliation/run': { post: { tags: ['Operations'], summary: 'Run reconciliation engine', security: [{ BearerAuth: [] }] } },
    '/operations/ledger': { get: { tags: ['Operations'], summary: 'Explore immutable double-entry ledger', security: [{ BearerAuth: [] }] } },
    '/operations/risk-alerts': { get: { tags: ['Operations'], summary: 'List decision-support risk alerts', security: [{ BearerAuth: [] }] } },
    '/operations/audit-events': { get: { tags: ['Operations'], summary: 'Query audit trail', security: [{ BearerAuth: [] }] } },
    '/operations/incidents/simulate': { post: { tags: ['Operations'], summary: 'Trigger controlled incident drill', security: [{ BearerAuth: [] }] } },
    '/ai/chat': { post: { tags: ['AI'], summary: 'Grounded FinCore AI assistant (JSON or SSE stream)', security: [{ BearerAuth: [] }] } },
    '/ai/search': { get: { tags: ['AI'], summary: 'Authorized natural-language semantic search', security: [{ BearerAuth: [] }] } },
    '/ai/feedback': { post: { tags: ['AI'], summary: 'Submit feedback or correction on AI response', security: [{ BearerAuth: [] }] } },
    '/ai/agent/execute': { post: { tags: ['AI Agent'], summary: 'Run bounded stateful agent workflow', security: [{ BearerAuth: [] }] } },
    '/ai/agent/executions/{id}/approve': { post: { tags: ['AI Agent'], summary: 'Human-in-the-loop approval or rejection', security: [{ BearerAuth: [] }] } },
  },
};
