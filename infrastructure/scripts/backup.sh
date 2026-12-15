#!/usr/bin/env bash
set -euo pipefail

# FinCore Encrypted PostgreSQL Backup Script (Educational Simulation)
TIMESTAMP=$(date -u +"%Y%m%dT%H%M%SZ")
BACKUP_DIR="${BACKUP_DIR:-./backups}"
mkdir -p "$BACKUP_DIR"

DUMP_FILE="${BACKUP_DIR}/fincore_${TIMESTAMP}.sql.gz"
ENC_FILE="${DUMP_FILE}.enc"
BACKUP_PASSPHRASE="${BACKUP_PASSPHRASE:?Set BACKUP_PASSPHRASE in environment}"

pg_dump "${DATABASE_URL:?DATABASE_URL required}" | gzip > "$DUMP_FILE"
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$DUMP_FILE" -out "$ENC_FILE" -pass env:BACKUP_PASSPHRASE
rm -f "$DUMP_FILE"

echo "Encrypted backup created: ${ENC_FILE}"
