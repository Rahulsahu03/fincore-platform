# Assessment 02 – Financial REST APIs (& LLM-Backed Application APIs)

## Objective
Implement versioned REST APIs under `/api/v1` for accounts, wallets, beneficiaries, transfers, payment intents, refunds, reversals, disputes, statements, and LLM-backed assistant capabilities with strict validation and consistent error envelopes.

## Implementation Details
- Express 4 + TypeScript modular router/service/store architecture in `apps/api/src/`.
- Consistent JSON envelope (`success`, `data`/`error`, `meta.requestId`, `meta.simulated: true`).
- Zod validation shared via `@fincore/validation`, correlation ID middleware, helmet headers, rate limiting, and safe error handler (no stack traces leaked).
- Provider-agnostic AI gateway (`apps/api/src/ai/provider.ts`) supporting deterministic mock and OpenAI-compatible server-side models with versioned prompts, timeouts, retries, and request metadata persistence.

## Files & Modules
- `apps/api/src/app.ts`, `apps/api/src/routes/*.ts`, `apps/api/src/middleware/*.ts`, `apps/api/src/ai/*.ts`
- `packages/validation/src/index.ts`

## Test Cases & Actual Results
- `@fincore/validation`: 4/4 tests passed (`packages/validation/src/index.test.ts`).
- `@fincore/api` Supertest integration suites: 4 suites, 14/14 tests passed.
- Golden AI evaluation (`npm run eval:ai`): 5/5 (100%) passed.

## Known Limitations
- Tested against deterministic `MemoryFinCoreStore` because PostgreSQL is not installed locally; SQL schema & migrations are provided for PostgreSQL runtime.
