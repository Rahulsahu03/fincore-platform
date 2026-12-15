# Assessment 15 – Financial Incident Simulation (& Agentic Resilience)

## Objective
Simulate duplicate webhooks, mismatched provider settlements, unbalanced ledger attempts, failed settlements, high latency, suspicious activity alerts, AI provider outages, and unsafe agent tool proposals; prove ledger integrity and safe recovery.

## Files & Modules
- `apps/api/src/services/incidentService.ts` & `POST /api/v1/operations/incidents/simulate`
- `apps/web/src/app/operations/admin/page.tsx` (UI incident drill controls)
- `docs/incidents/incident-reports.md`

## Test Cases & Actual Results
- Verified via `apps/api/src/__tests__/payments_reconciliation.test.ts` and `ai_agent_security.test.ts`:
  - Duplicate webhook deduplicated without double-credit.
  - Unbalanced ledger attempt rejected; `verifyGlobalLedgerInvariant().balanced === true`.
  - Mismatched settlement flagged as `AMOUNT_MISMATCH` by reconciliation engine.
  - AI outage triggers deterministic fallback while preserving core wallet/transfer endpoints.
