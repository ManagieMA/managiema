#!/usr/bin/env bash
# Restore a managie PostgreSQL database from an encrypted R2 (or local) backup.
# Usage: infra/scripts/restore-db.sh [s3-object-name|/path/to/file.dump.enc]
#   With no argument it restores the newest object under s3://$R2_BUCKET/db/.
# Required env: DATABASE_URL, BACKUP_PASSPHRASE; plus R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
#   R2_SECRET_ACCESS_KEY, R2_BUCKET when restoring from R2.
# WARNING: --clean --if-exists drops and recreates objects in the target database. Test on a scratch database first.
set -euo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required}"
SOURCE="${1:-}"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "${WORK_DIR}"' EXIT

if [[ -z "${SOURCE}" ]]; then
  : "${R2_ACCOUNT_ID:?R2_ACCOUNT_ID is required for R2 restore}"
  : "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID is required for R2 restore}"
  : "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY is required for R2 restore}"
  : "${R2_BUCKET:?R2_BUCKET is required for R2 restore}"
  echo "Finding the newest backup in R2 ..."
  SOURCE="$(AWS_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID}" AWS_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY}" \
    aws s3 ls "s3://${R2_BUCKET}/db/" --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com" \
    | awk '{print $4}' | grep '\.dump\.enc$' | sort | tail -n 1)"
  if [[ -z "${SOURCE}" ]]; then echo "No backup found in s3://${R2_BUCKET}/db/" >&2; exit 1; fi
  echo "Downloading ${SOURCE} ..."
  AWS_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID}" AWS_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY}" \
    aws s3 cp "s3://${R2_BUCKET}/db/${SOURCE}" "${WORK_DIR}/backup.dump.enc" \
    --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com" --only-show-errors
  ENC="${WORK_DIR}/backup.dump.enc"
elif [[ -f "${SOURCE}" ]]; then
  ENC="${SOURCE}"
else
  : "${R2_ACCOUNT_ID:?R2_ACCOUNT_ID is required for R2 restore}"
  : "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID is required for R2 restore}"
  : "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY is required for R2 restore}"
  : "${R2_BUCKET:?R2_BUCKET is required for R2 restore}"
  AWS_ACCESS_KEY_ID="${R2_ACCESS_KEY_ID}" AWS_SECRET_ACCESS_KEY="${R2_SECRET_ACCESS_KEY}" \
    aws s3 cp "s3://${R2_BUCKET}/db/${SOURCE}" "${WORK_DIR}/backup.dump.enc" \
    --endpoint-url "https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com" --only-show-errors
  ENC="${WORK_DIR}/backup.dump.enc"
fi

echo "Decrypting ..."
openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE -in "${ENC}" -out "${WORK_DIR}/backup.dump"
echo "Restoring into target database ..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname "${DATABASE_URL}" "${WORK_DIR}/backup.dump"
echo "Counting businesses (sanity check) ..."
psql "${DATABASE_URL}" -Atc "SELECT count(*) FROM businesses;"
echo "Restore done. Run the API /healthz and /v1/meta checks before switching traffic."
