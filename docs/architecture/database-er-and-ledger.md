# Database ER Diagram & Double-Entry Ledger Design

## Entity Relationship Diagram

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : has
  USERS ||--o{ WALLETS : owns
  USERS ||--o{ BENEFICIARIES : saves
  WALLETS ||--|| FINANCIAL_ACCOUNTS : maps_to
  FINANCIAL_ACCOUNTS ||--o{ LEDGER_ENTRIES : records
  LEDGER_TRANSACTIONS ||--|{ LEDGER_ENTRIES : balances
  WALLETS ||--o{ TRANSFERS : sources
  TRANSFERS ||--o| HOLDS : locks
  TRANSFERS ||--o| REVERSALS : reverses
  WALLETS ||--o{ PAYMENT_INTENTS : funds
  PAYMENT_INTENTS ||--o{ REFUNDS : refunds
  PAYMENT_INTENTS ||--o{ PROVIDER_EVENTS : reconciles
  KNOWLEDGE_DOCUMENTS ||--|{ KNOWLEDGE_CHUNKS : chunks
  AGENT_EXECUTION_STATES ||--o{ HUMAN_APPROVAL_RECORDS : gates
```

## Double-Entry Invariants (Enforced in PostgreSQL & Application Layer)
1. **Minor-Unit Integer Representation**: All monetary columns use `BIGINT` (`amount_minor`, `available_minor`, `fee_minor`) to completely eliminate IEEE-754 binary floating-point rounding bugs.
2. **Zero-Sum Balance Constraint**: A `DEFERRABLE INITIALLY DEFERRED` PostgreSQL constraint trigger (`enforce_balanced_ledger_transaction`) verifies `SUM(DEBIT) = SUM(CREDIT)` and `COUNT(*) >= 2` at commit time.
3. **Immutability**: `BEFORE UPDATE OR DELETE` trigger (`prevent_ledger_mutation`) rejects any modification of posted `ledger_transactions` or `ledger_entries`. Corrections occur exclusively via compensating reversal/refund transactions.
4. **Non-Negative Customer Wallets**: `CHECK (account_type <> 'CUSTOMER_WALLET' OR available_minor >= 0)` prevents overdrafts at the database layer.
