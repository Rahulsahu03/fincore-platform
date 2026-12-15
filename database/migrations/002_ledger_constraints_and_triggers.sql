-- FinCore Migration 002: Double-Entry Ledger Constraints & Immutability Triggers
-- Guarantees:
-- 1. Ledger entries must have positive minor-unit amounts (> 0).
-- 2. Posted ledger entries and ledger transactions are strictly immutable (no UPDATE or DELETE).
-- 3. Every ledger transaction must balance: SUM(DEBIT) == SUM(CREDIT) enforced via DEFERRABLE CONSTRAINT TRIGGER.
-- 4. Customer financial accounts cannot drop below zero available balance.

ALTER TABLE financial_accounts
  ADD CONSTRAINT chk_financial_accounts_non_negative_available
  CHECK (
    account_type <> 'CUSTOMER_WALLET' OR available_minor >= 0
  );

ALTER TABLE ledger_entries
  ADD CONSTRAINT chk_ledger_entries_positive_amount
  CHECK (amount_minor > 0);

ALTER TABLE transfers
  ADD CONSTRAINT chk_transfers_positive_amount
  CHECK (amount_minor > 0 AND fee_minor >= 0);

ALTER TABLE holds
  ADD CONSTRAINT chk_holds_positive_amount
  CHECK (amount_minor > 0);

-- Immutability trigger for ledger_entries and ledger_transactions
CREATE OR REPLACE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'FinCore Ledger Integrity Violation: posted ledger records are strictly immutable (% on %)', TG_OP, TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_immutable_ledger_entries ON ledger_entries;
CREATE TRIGGER trg_immutable_ledger_entries
  BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW
  EXECUTE FUNCTION prevent_ledger_mutation();

DROP TRIGGER IF EXISTS trg_immutable_ledger_transactions ON ledger_transactions;
CREATE TRIGGER trg_immutable_ledger_transactions
  BEFORE UPDATE OR DELETE ON ledger_transactions
  FOR EACH ROW
  EXECUTE FUNCTION prevent_ledger_mutation();

-- Double-entry zero-sum enforcement at transaction commit time
CREATE OR REPLACE FUNCTION enforce_balanced_ledger_transaction()
RETURNS TRIGGER AS $$
DECLARE
  v_debit_sum BIGINT;
  v_credit_sum BIGINT;
  v_entry_count INT;
  v_tx_id TEXT;
BEGIN
  v_tx_id := COALESCE(NEW.ledger_transaction_id, OLD.ledger_transaction_id);

  SELECT
    COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount_minor ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount_minor ELSE 0 END), 0),
    COUNT(*)
  INTO v_debit_sum, v_credit_sum, v_entry_count
  FROM ledger_entries
  WHERE ledger_transaction_id = v_tx_id;

  IF v_entry_count < 2 THEN
    RAISE EXCEPTION 'FinCore Ledger Integrity Violation: transaction % has fewer than 2 entries (%)', v_tx_id, v_entry_count;
  END IF;

  IF v_debit_sum <> v_credit_sum THEN
    RAISE EXCEPTION 'FinCore Ledger Integrity Violation: unbalanced transaction % (debits=%, credits=%)', v_tx_id, v_debit_sum, v_credit_sum;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_balanced_ledger ON ledger_entries;
CREATE CONSTRAINT TRIGGER trg_check_balanced_ledger
  AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION enforce_balanced_ledger_transaction();
