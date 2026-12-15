# Financial Incident Simulation Reports & Response Template

## Incident Response Template
1. **Detection**: Alert/metric/log trigger and correlation ID
2. **Investigation**: Affected entities, SQL/ledger checks, timeline
3. **Root Cause**: Technical or integration defect
4. **Containment**: Immediate blast-radius control
5. **Corrective Action & Recovery**: Fix and data verification
6. **Regression Test & Prevention**: Automated test proving non-recurrence

---

## Simulated Incident 01: Duplicate Payment Webhook Replay
- **Detection**: Duplicate `providerEventId` (`evt_webhook_replay_001`) logged as `WEBHOOK_DUPLICATE_DEDUPLICATED`.
- **Root Cause**: Sandbox provider retried webhook delivery after transient network ack delay.
- **Containment & Recovery**: Unique `(providerName, providerEventId)` deduplication returned HTTP 200 without re-posting ledger entries. Wallet balance credited once ($200.00); global ledger remained balanced.
- **Regression Test**: `apps/api/src/__tests__/payments_reconciliation.test.ts`

## Simulated Incident 02: Unbalanced Ledger Posting Attempt
- **Detection**: `LedgerIntegrityError` triggered on unbalanced debit/credit entry (`5000 != 4500`).
- **Containment & Recovery**: Database constraint trigger (`enforce_balanced_ledger_transaction`) and service transaction rollback rejected posting. `verifyGlobalLedgerInvariant()` confirmed `globalDebitMinor === globalCreditMinor`.
- **Regression Test**: `apps/api/src/__tests__/payments_reconciliation.test.ts`

## Simulated Incident 03: Mismatched Provider Settlement
- **Detection**: Reconciliation run flagged `AMOUNT_MISMATCH` (`internal=20000`, `provider=19500`).
- **Corrective Action**: Flagged in `reconciliation_records` for Operations Analyst review prior to settlement release.

## Simulated Incident 04: AI Provider Outage & Unsafe Agent Proposal
- **Detection**: `simulateAiOutage=true` increased `fincore_ai_fallbacks_total`; prompt-injection goal triggered `AGENT_UNSAFE_PROMPT_ESCALATED`.
- **Containment & Recovery**: Deterministic fallback provider kept assistant responsive; core wallet/transfer endpoints operated with 0% downtime; unsafe tool arguments (SQL/URLs) were blocked before execution.
- **Regression Test**: `apps/api/src/__tests__/ai_agent_security.test.ts`
