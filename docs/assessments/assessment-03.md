# Assessment 03 – Double-Entry Ledger Database (& AI-Ready Vector Data Model)

## Objective
Design PostgreSQL tables, constraints, triggers, and pgvector retrieval structures enforcing immutable balanced double-entry postings (`SUM(DEBIT) == SUM(CREDIT)`).

## Implementation Details
- Prisma schema (`database/prisma/schema.prisma`) defines all 28 domain & AI entities using `BIGINT` minor units.
- SQL migration `database/migrations/002_ledger_constraints_and_triggers.sql` enforces:
  - `chk_financial_accounts_non_negative_available`
  - `chk_ledger_entries_positive_amount`
  - `prevent_ledger_mutation()` trigger blocking `UPDATE`/`DELETE` on posted ledger entries/transactions
  - `enforce_balanced_ledger_transaction()` `DEFERRABLE INITIALLY DEFERRED` constraint trigger ensuring `SUM(DEBIT) == SUM(CREDIT)` and `COUNT(*) >= 2`
- `database/migrations/003_pgvector_ai_retrieval.sql` adds HNSW cosine index and tenant/role/retention ACL indexes on `knowledge_documents` and `knowledge_chunks`.

## Test Cases & Actual Results
- Ledger invariant checks (`verifyGlobalLedgerInvariant`), negative-balance rejection, and unbalanced posting rejection verified in `apps/api/src/__tests__/transfer_ledger.test.ts` and `payments_reconciliation.test.ts` (all passing).
- Tenant, role, and revocation filtering verified in `apps/api/src/__tests__/ai_agent_security.test.ts`.

## Known Limitations
- Live PostgreSQL container (`pgvector/pgvector:pg16`) execution was not run locally because Docker/PostgreSQL are not installed on this host.
