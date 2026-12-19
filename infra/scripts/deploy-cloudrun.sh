#!/usr/bin/env bash
# Deploy managie-api to Google Cloud Run (staging or production).
# Usage: infra/scripts/deploy-cloudrun.sh <staging|production> <image>
#
# Required env:
#   GCP_PROJECT, GCP_REGION (default europe-west1), CLOUD_RUN_SERVICE (default managie-api-<env>)
#   PUBLIC_API_URL, PUBLIC_WEB_URL, PUBLIC_MARKETING_URL, CORS_ORIGINS  (no localhost in production)
#   Cloud Run env name prefix for Secret Manager secrets: <ENV>_DATABASE_URL, <ENV>_BILLING_WEBHOOK_SECRET
# Optional env passed to the service when set:
#   DEMO_MODE, BILLING_PROVIDER, BILLING_TVA_BP, BILLING_GRACE_DAYS, BILLING_TRIAL_DAYS,
#   BILLING_CHECKOUT_URL, BILLING_BANK_NAME, BILLING_BANK_BENEFICIARY, BILLING_BANK_RIB,
#   SELLER_LEGAL_NAME, SELLER_ICE, SELLER_IF, SELLER_RC, SELLER_PATENTE, SELLER_CNSS,
#   SELLER_ADDRESS, SELLER_PHONE, SELLER_EMAIL, SELLER_RIB, PLATFORM_ADMIN_EMAILS,
#   MIN_APP_VERSION, SESSION_TTL_MINUTES, REFRESH_TTL_DAYS, SENTRY_DSN_API, S3_ENDPOINT, S3_BUCKET,
#   S3_CDN_URL, S3_ACCESS_KEY, S3_SECRET_KEY, SMTP_URL, MAIL_FROM, REDIS_URL,
#   CLOUD_RUN_MAX_INSTANCES (default 4, keep low on the free tier), CLOUD_RUN_MEMORY (default 512Mi)
# Secret Manager (optional): <ENV>_BILLING_SECRET_KEY, <ENV>_S3_ACCESS_KEY, <ENV>_S3_SECRET_KEY,
#   <ENV>_SENTRY_DSN_API, <ENV>_REDIS_URL, <ENV>_SMTP_URL
# Migrations run automatically inside the API at boot (sqlx::migrate!), before the server binds.
# Rollback: gcloud run services update-traffic <service> --to-revisions=<PREV>=100
set -euo pipefail

ENV_NAME="${1:?usage: deploy-cloudrun.sh <staging|production> <image>}"
IMAGE="${2:?usage: deploy-cloudrun.sh <staging|production> <image>}"
: "${GCP_PROJECT:?GCP_PROJECT is required}"
: "${GCP_REGION:=europe-west1}"
: "${CLOUD_RUN_SERVICE:=managie-api-${ENV_NAME}}"
: "${PUBLIC_API_URL:?PUBLIC_API_URL is required}"
: "${PUBLIC_WEB_URL:?PUBLIC_WEB_URL is required}"
: "${PUBLIC_MARKETING_URL:?PUBLIC_MARKETING_URL is required}"
: "${CORS_ORIGINS:?CORS_ORIGINS is required}"

ENV_VARS=(
  "APP_ENV=$([ "${ENV_NAME}" = "production" ] && echo production || echo staging)"
  "API_BIND=0.0.0.0:8080"
  "PUBLIC_API_URL=${PUBLIC_API_URL}"
  "PUBLIC_WEB_URL=${PUBLIC_WEB_URL}"
  "PUBLIC_MARKETING_URL=${PUBLIC_MARKETING_URL}"
  "CORS_ORIGINS=${CORS_ORIGINS}"
  # One trusted proxy hop (Cloud Run) so X-Forwarded-For cannot be spoofed for rate limits.
  "TRUST_PROXY_HOPS=${TRUST_PROXY_HOPS:-1}"
)
for key in DEMO_MODE BILLING_PROVIDER BILLING_TVA_BP BILLING_GRACE_DAYS BILLING_TRIAL_DAYS \
  BILLING_CHECKOUT_URL BILLING_BANK_NAME BILLING_BANK_BENEFICIARY BILLING_BANK_RIB \
  SELLER_LEGAL_NAME SELLER_ICE SELLER_IF SELLER_RC SELLER_PATENTE SELLER_CNSS \
  SELLER_ADDRESS SELLER_PHONE SELLER_EMAIL SELLER_RIB PLATFORM_ADMIN_EMAILS \
  MIN_APP_VERSION SESSION_TTL_MINUTES REFRESH_TTL_DAYS; do
  if [[ -n "${!key:-}" ]]; then ENV_VARS+=("${key}=${!key}"); fi
done

PREFIX="${ENV_NAME^^}"
SECRETS=(
  "DATABASE_URL=${PREFIX}_DATABASE_URL:latest"
  "BILLING_WEBHOOK_SECRET=${PREFIX}_BILLING_WEBHOOK_SECRET:latest"
)
EXISTING_SECRETS="$(gcloud secrets list --project "${GCP_PROJECT}" --format 'value(name)' 2>/dev/null || true)"
add_optional_secret() {
  local secret_name="$1" env_name="$2"
  if grep -qx "${secret_name}" <<<"${EXISTING_SECRETS}"; then
    SECRETS+=("${env_name}=${secret_name}:latest")
  fi
}
add_optional_secret "${PREFIX}_BILLING_SECRET_KEY" "BILLING_SECRET_KEY"
add_optional_secret "${PREFIX}_S3_ACCESS_KEY" "S3_ACCESS_KEY"
add_optional_secret "${PREFIX}_S3_SECRET_KEY" "S3_SECRET_KEY"
add_optional_secret "${PREFIX}_SENTRY_DSN_API" "SENTRY_DSN_API"
add_optional_secret "${PREFIX}_REDIS_URL" "REDIS_URL"
add_optional_secret "${PREFIX}_SMTP_URL" "SMTP_URL"
add_optional_secret "${PREFIX}_METRICS_TOKEN" "METRICS_TOKEN"
for key in S3_ENDPOINT S3_BUCKET S3_CDN_URL MAIL_FROM; do
  if [[ -n "${!key:-}" ]]; then ENV_VARS+=("${key}=${!key}"); fi
done

ARGS=(
  run deploy "${CLOUD_RUN_SERVICE}"
  --project "${GCP_PROJECT}"
  --region "${GCP_REGION}"
  --image "${IMAGE}"
  --platform managed
  --allow-unauthenticated
  --port 8080
  --min-instances 0
  --max-instances "${CLOUD_RUN_MAX_INSTANCES:-4}"
  --cpu 1
  --memory "${CLOUD_RUN_MEMORY:-512Mi}"
  --concurrency 80
  --timeout 60
  --set-env-vars "$(IFS=,; echo "${ENV_VARS[*]}")"
  --set-secrets "$(IFS=,; echo "${SECRETS[*]}")"
)
if [[ -n "${CLOUD_RUN_DB_INSTANCE:-}" ]]; then
  ARGS+=(--add-cloudsql-instances "${CLOUD_RUN_DB_INSTANCE}")
fi

echo "Deploying ${IMAGE} to ${CLOUD_RUN_SERVICE} (${ENV_NAME}) in ${GCP_REGION}..."
gcloud "${ARGS[@]}"

URL="$(gcloud run services describe "${CLOUD_RUN_SERVICE}" --project "${GCP_PROJECT}" --region "${GCP_REGION}" --format 'value(status.url)')"
echo "Service URL: ${URL}"
curl -fsS "${URL}/healthz" && echo " healthz OK"
echo "Rollback: gcloud run services update-traffic ${CLOUD_RUN_SERVICE} --project ${GCP_PROJECT} --region ${GCP_REGION} --to-revisions=<PREVIOUS_REVISION>=100"
