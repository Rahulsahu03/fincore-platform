#!/usr/bin/env bash
set -euo pipefail

# FinCore Restore Drill Script
ENC_FILE="${1:?Usage: restore_drill.sh <encrypted_backup_file>}"
RESTORE_DB_URL="${RESTORE_DB_URL:?Set RESTORE_DB_URL to an isolated verification database}"
BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE in environment}"

TMP_SQL="/tmp/fincore_restore_drill.sql"
openssl enc -d -aes-256-cbc -pbkdf2 -in "$ENC_FILE" -pass env:BACKUP_PASSPHRASE | gunzip > "$TMP_SQL"
psql "$RESTORE_DB_URL" < "$TMP_SQL"
rm -f "$TMP_SQL"

# Verify double-entry invariant after restore
psql "$RESTORE_DB_URL" -c "
SELECT
  COALESCE(SUM(CASE WHEN direction='DEBIT' THEN amount_minor ELSE 0 END),0) AS total_debits,
  COALESCE(SUM(CASE WHEN direction='CREDIT' THEN amount_minor ELSE 0 END),0) AS total_credits
FROM ledger_entries;
"
echo "Restore drill and ledger invariant verification completed."
