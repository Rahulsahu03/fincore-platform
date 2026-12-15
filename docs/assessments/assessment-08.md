# Assessment 08 – Payment & Notification Integrations (& MCP Tool Calling)

## Objective
Integrate a sandbox payment provider with HMAC-SHA256 webhook verification, deduplication, email/SMS sandbox adapters, bounded retries, and MCP-compatible tool schemas.

## Implementation Details
- `apps/api/src/services/paymentService.ts`: Payment intent lifecycle, bounded retry simulation on `FAIL_TIMEOUT`, timing-safe HMAC-SHA256 webhook signature verification (`verifyWebhookSignature`), `(providerName, providerEventId)` deduplication, and full/partial refunds.
- `apps/worker/src/adapters/sandboxNotificationAdapter.ts` & `jobProcessor.ts`: Idempotent BullMQ worker and Email/SMS sandbox delivery with dead-letter failed-job tracking and controlled recovery.
- `apps/api/src/ai/tools.ts`: MCP tool definitions (`GET /api/v1/ai/tools`) separating `READ_ONLY` from `WRITE_REQUIRES_APPROVAL` tools with strict Zod + injection argument guards.

## Test Cases & Actual Results
- `apps/api/src/__tests__/payments_reconciliation.test.ts`: Passed (invalid signature 401, valid webhook credit, replayed webhook deduplicated without double-crediting).
- `apps/worker/src/jobProcessor.test.ts`: 2/2 passed (idempotent skip + dead-letter recovery).
