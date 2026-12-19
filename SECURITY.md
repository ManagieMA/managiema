# Security

Purpose: how to report a vulnerability and the security guarantees of managie.ma.

## Reporting

Email `contact@managie.ma` with the affected URL, reproduction steps and impact. Do not open a public issue. We aim to reply within 3 business days. Do not test against other customers' data or run denial-of-service tests.

## Guarantees (checked in CI and `bun run verify`)

- Tenant isolation: forced PostgreSQL RLS (`app.tenant_id`) on every tenant table plus explicit `business_id` filters; cross-tenant access returns 403/404; verified by `tools/api-smoke.ts`.
- Auth: Argon2id passwords (min 10 chars), opaque hashed access tokens, single-use rotating refresh tokens with reuse detection, atomic PIN lockout after 5 attempts (15 min); verified by `tools/api-smoke.ts`.
- Secrets: only `PUBLIC_*`, `NEXT_PUBLIC_*`, `EXPO_PUBLIC_*` reach client bundles; `bun run build` fails if any `.env` secret value or `PLACEHOLDER` appears in web/marketing output. `.env`, `.ai/` and backups are git-ignored; `tools/security-check.ts` blocks tracked `.env`/`.ai/` and secret patterns.
- Input and abuse: JSON body size limit, per-IP/per-email rate limits keyed by socket peer unless `TRUST_PROXY_HOPS=1` (Cloud Run sets it, so `X-Forwarded-For` cannot be spoofed), strict validation, generic 500 messages, CORS allow-list, CSP and security headers on web, marketing and desktop, HMAC-signed billing webhooks with replay protection, CSV exports protected against formula injection. `GET /metrics` requires `Authorization: Bearer <METRICS_TOKEN>` when set and returns 404 in production without a token.
- Money and documents: integer centimes, gapless document counters, credit policy/limit enforced on credit sales, hash-chained audit log; issued invoices and issued document lines are immutable at trigger level, and sales/sale_lines/sale_payments are append-only (except purge mode) at trigger level.
- Scans in CI (`.github/workflows/security.yml`, on push/PR/weekly): gitleaks full history (Docker CLI, no org license), `bun audit` gate failing on high/critical, RustSec audit, Trivy repo + API image scans, ZAP baseline on the built web preview (report only).

## Known limits

- Rate limits are in-process per API instance (not shared across Cloud Run instances); add Redis/Valkey before scaling out widely.
- Web tokens live in sessionStorage (cleared on tab close); strict CSP limits XSS impact.
- Security workflow has not been executed on GitHub Actions yet (no `gh`/Docker locally). Locally verified with podman: gitleaks v8.30.1 (0 leaks, 72 commits), Trivy 0.77 fs (0 HIGH/CRITICAL), `bun audit` (0 high/critical, 6 moderate transitive). ZAP baseline, Trivy image scan and Maestro Android emulator jobs run in CI only; review their first run.
- Mobile dependencies pull 6 moderate npm advisories through Expo tooling (`css-what`, `glob`, `minimatch`); track upstream upgrades. No high/critical findings at time of writing.
- Report vulnerabilities in third-party services to their owners; this repo covers managie.ma code only.
