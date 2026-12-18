#!/usr/bin/env bash
# Deploy managie-api to Google Cloud Run (staging or production).
# Usage: infra/scripts/deploy-cloudrun.sh <staging|production> <image>
# Required env: GCP_PROJECT, GCP_REGION (e.g. europe-west1), CLOUD_RUN_SERVICE,
#               and (optional) CLOUD_RUN_DB_INSTANCE for Cloud SQL socket.
# Migrations run automatically inside the API at boot (sqlx::migrate!), before
# the server binds the port. Rollback = send 100% of traffic to the previous
# revision with `gcloud run services update-traffic`.
set -euo pipefail

ENV_NAME="${1:?usage: deploy-cloudrun.sh <staging|production> <image>}"
IMAGE="${2:?usage: deploy-cloudrun.sh <staging|production> <image>}"
: "${GCP_PROJECT:?GCP_PROJECT is required}"
: "${GCP_REGION:=europe-west1}"
: "${CLOUD_RUN_SERVICE:=managie-api-${ENV_NAME}}"

ARGS=(
  run deploy "${CLOUD_RUN_SERVICE}"
  --project "${GCP_PROJECT}"
  --region "${GCP_REGION}"
  --image "${IMAGE}"
  --platform managed
  --allow-unauthenticated
  --port 8080
  --min-instances 0
  --max-instances 20
  --cpu 1
  --memory 512Mi
  --concurrency 80
  --timeout 60
  --set-env-vars "APP_ENV=$([ "${ENV_NAME}" = "production" ] && echo production || echo staging),API_BIND=0.0.0.0:8080"
  --set-secrets "DATABASE_URL=${ENV_NAME^^}_DATABASE_URL:latest,BILLING_WEBHOOK_SECRET=${ENV_NAME^^}_BILLING_WEBHOOK_SECRET:latest"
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
