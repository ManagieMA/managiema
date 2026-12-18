# infra/ — deployment automation

Everything the owner needs to deploy without hand-wiring servers. The long
step-by-step guide is `docs/SHIPPING_GUIDE.md` (sections 3–6, 9, 10).

| Path | What it does |
| --- | --- |
| `Dockerfile.api` | Builds the Rust API into a small non-root container on port 8080. |
| `scripts/deploy-cloudrun.sh` | Deploys the container image to Google Cloud Run (staging or production) and checks `/healthz`. |
| `cloudflare/web/` | `_headers` (CSP, HSTS, cache) and `_redirects` (SPA fallback) for the web app on Cloudflare Pages. |
| `cloudflare/marketing/` | `_headers` for the static marketing site. |
| `load/load-probe.ts` | Bun load probe (k6 is not installed): real POS sales, catalogue, report and billing reads; writes `docs/ship/evidence/load-test.json`. |
| `../.github/workflows/deploy.yml` | Staging on merge to `main`; production on `v*` tag behind a manual approval environment. |

## Quick local container build
```bash
docker build -f infra/Dockerfile.api -t managie-api:local .
```
Docker was not installed in the build environment; this image was NOT built
locally. The first CI run builds it (`.github/workflows/deploy.yml`).

## Migrations
The API runs `sqlx::migrate!` at boot before binding the port. Migrations are
additive SQL files in `crates/db/migrations`; never edit an applied file. Take a
manual database backup (or confirm PITR) before every production deploy.
Rollback: `gcloud run services update-traffic managie-api-production --to-revisions=<PREVIOUS>=100`.
