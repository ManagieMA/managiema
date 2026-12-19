#!/usr/bin/env bash
# Nightly encrypted logical backup of the production PostgreSQL database to Cloudflare R2.
# Tools needed: pg_dump (same or newer major version as the server), openssl, aws CLI.
# Required env:
#   DATABASE_URL       postgres connection string (Neon: add ?sslmode=require)
#   BACKUP_PASSPHRASE  long random passphrase (stored only in GitHub Secrets / password manager)
#   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
# Optional env:
#   BACKUP_LOCAL_DIR   default ./backups (kept out of git)
#   BACKUP_RETENTION_DAYS default 30 (R2 lifecycle rule should also expire objects under db/)
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"
: "${R2_ACCOUNT_ID:?R2_ACCOUNT_ID is required}"
: "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID is required}"
: "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY is required}"
: "${R2_BUCKET:?R2_BUCKET is required}"
LOCAL_DIR="${BACKUP_LOCAL_DIR:-./backups}"
mkdir -p "${LOCAL_DIR}"

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT="${LOCAL_DIR}/managie-${STAMP}.dump.enc"
TMP="${LOCAL_DIR}/.managie-${STAMP}.dump"

echo "Dumping database (custom format) ..."
pg_dump --format=custom --no-owner --no-privileges --dbname "${DATABASE_URL}" > "${TMP}"
echo "Encrypting (AES-256-CBC, PBKDF2) ..."
openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_PASSPHRASE -in "${TMP}" -out "${OUT}"
rm -f "${TMP}"

echo "Uploading to R2 bucket ${R2_BUCKET} ..."
AWS_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID}" AWS_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY}" \
  aws s3 cp "${OUT}" "s3://${R2_BUCKET}/db/managie-${STAMP}.dump.enc" \
  --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com" --only-show-errors
printf '%s\n' "managie-${STAMP}.dump.enc" > "${LOCAL_DIR}/LATEST"
echo "Backup done: s3://${R2_BUCKET}/db/managie-${STAMP}.dump.enc"
echo "Keep local encrypted file in ${LOCAL_DIR} or remove it after upload (R2 keeps it for BACKUP_RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-30})."
