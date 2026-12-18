# Architecture

## Shape

A Bun + Cargo monorepo: one Rust API, one PostgreSQL schema, four apps that use the API.

```text
apps/web        React 19 SPA (Vite, TanStack Router/Query, Tailwind); served as static files
apps/desktop    Tauri 2 shell around apps/web/dist; ESC/POS printing, cash drawer, offline outbox (SQLite)
apps/mobile     Expo app, native only (iOS / Android), Hermes; camera barcode scan, favourites, haptics
apps/marketing  Next.js 16 public site, FR / AR / EN, nonce CSP in proxy.ts
crates/
  api             axum 0.8 HTTP API (binary managie-api), OpenAPI 3.1, auth, billing and entitlement guard
  domain          pure rules: integer centimes, TVA, stock ledger/CMUP, FIFO credit, gapless numbering, identifiers, words, CSV, Casablanca time
  billing         TTC/TVA totals, paid period, entitlements, webhook HMAC, PaymentProvider trait and adapters
  db              sqlx queries and SQL migrations (0001 init, 0002 ship fixes, 0003 billing)
  auth            argon2id, opaque sessions and rotating refresh tokens
  documents       document/PDF support, jobs, notifications, config, observability, test-support
packages/
  api-client      generated OpenAPI JSON + TypeScript schema + fetch wrapper
  domain-ts       TypeScript copy of money/TVA rules, checked against Rust conformance vectors
  config, i18n, sync, brand, design-tokens, fixtures, ui-web, ui-native
```

## Data flow

- The server is authoritative. The web and mobile apps call `/v1/*` with an opaque bearer token; refresh tokens rotate.
- Each business is a tenant. Tenant tables are protected by Postgres row-level security, and the API runs queries inside a tenant transaction with the business id.
- Stock is derived from the append-only movement ledger (CMUP). Product stock columns are not trusted.
- Sales create movements, cash-session rows and documents. Document numbers come from a locked counter row per business/type/year (no Postgres sequences).
- Credit payments allocate oldest invoices first. Credit notes reduce debt, ageing and TVA.
- Billing is platform-level (not tenant RLS): plans, subscriptions, invoices, payments, refunds, webhook events and audit. Admin routes require `PLATFORM_ADMIN_EMAILS`.
- The API applies migrations on start (`sqlx::migrate!`), before it binds the port.

## Billing and entitlements

- Plans come from the owner prices in `config/site.json` seeded in `0003_billing.sql`: Essentiel 0, Pro 299,00 DH, Business 799,00 DH per month, TTC.
- New business: 14-day trial (one per business). Paid period > active > grace (7 days) > read-only. A paid period supersedes the trial.
- Read-only: mutating `/v1/*` calls return `402 subscription_read_only`; reads, exports, billing, admin, auth, account and business calls stay open. Data is never deleted.
- `PaymentProvider` trait: `manual` (bank transfer / cash agency, launch default), `mock` (tests only, refused in production), `payzone` and `cmi` via `HostedGatewayProvider` (documented contract, not yet tested against a live sandbox).
- Webhooks: `X-Managie-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "{t}.{body}")>`, ±300 s window, constant-time compare, unique (provider, event_id), amount/reference checks, paid payments never downgraded.
- Issued billing invoices are immutable by database trigger. Corrections use credit notes/refunds.

## Marketing

- `apps/marketing/proxy.ts` sets a per-request nonce, strict CSP and security headers.
- `/app` redirects to `NEXT_PUBLIC_APP_URL` (fallback `PUBLIC_WEB_URL`) with `?demo=1`.
- `/api/contact` validates with zod, checks same-origin and rate-limits in memory; it returns a `mailto:` payload. No mail provider is connected.

## Desktop and mobile

- Desktop loads `apps/web/dist`. Rust commands: `runtime_config`, `print_escpos`, `open_cash_drawer`, `outbox_add`, `outbox_list`, `outbox_remove`.
- Mobile is native only (`platforms: ['ios','android']`). It shows plan status (grace / read-only) but no prices, buy buttons or payment links.

## Security boundaries

- No secrets in the repo; only env names in docs. `bun run build` scans client bundles for secret values and `PLACEHOLDER`.
- Tenant isolation by RLS; admin routes by email allowlist; all manual billing actions are audited.
- Marketing: nonce CSP, HSTS, nosniff, DENY frame, strict referrer, permissions policy, COOP/CORP, no-store on contact API.
- Web hosting headers are in `infra/cloudflare/web/_headers`.
- Residual risks and open items: `docs/SECURITY_REPORT.md`.

## Deployment shape

- API: container from `infra/Dockerfile.api` on Google Cloud Run (EU), stateless, scales by instances.
- Database: managed Postgres in EU with PITR and a pooler.
- Web and marketing: Cloudflare Pages. Files: Cloudflare R2.
- CI/CD: `.github/workflows/ci.yml` and `.github/workflows/deploy.yml` (staging on merge to `main`, production on a `v*` tag behind manual approval).
- Details and steps: `docs/SHIPPING_GUIDE.md`, `docs/SCALING.md`, `infra/README.md`.
