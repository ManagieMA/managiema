# Security

Purpose: how to report a vulnerability and the security guarantees of managie.ma.

## Reporting

Email `contact@managie.ma` with the affected URL, reproduction steps and impact. Do not open a public issue. We aim to reply within 3 business days. Do not test against other customers' data or run denial-of-service tests.

## Guarantees (checked in CI and `bun run verify`)

- Tenant isolation: forced PostgreSQL RLS (`app.tenant_id`) on every tenant table plus explicit `business_id` filters; cross-tenant access returns 403/404; verified by `tools/api-smoke.ts`.
- Auth: Argon2id passwords (min 10 chars), opaque hashed access tokens, single-use rotating refresh tokens with reuse detection, PIN lockout after 5 attempts.
- Secrets: only `PUBLIC_*`, `NEXT_PUBLIC_*`, `EXPO_PUBLIC_*` reach client bundles; `bun run build` fails if any `.env` secret value or `PLACEHOLDER` appears in web/marketing output. `.env`, `.ai/` and backups are git-ignored.
- Input and abuse: JSON body size limit, per-IP/per-email rate limits, strict validation, generic 500 messages, CORS allow-list, CSP and security headers on web, marketing and desktop, HMAC-signed billing webhooks with replay protection, CSV exports protected against formula injection.
- Money and documents: integer centimes, gapless document counters, issued invoices immutable at the database trigger level (credit notes only), hash-chained audit log.

## Known limits

- Rate limits are in-process per API instance (not shared across Cloud Run instances); add Redis/Valkey before scaling out widely.
- Web tokens live in sessionStorage (cleared on tab close); strict CSP limits XSS impact.
- Dependency, secret and container scans are not wired into CI yet (no scanner binaries in this environment); run `gitleaks`, `cargo audit`, `bun audit` and a container scan before go-live.
- Report vulnerabilities in third-party services to their owners; this repo covers managie.ma code only.
