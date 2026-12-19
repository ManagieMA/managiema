# Architecture

Purpose: how managie.ma fits together, the data/sync and security model, conventions, and how to add a feature end to end.

## System

```mermaid
flowchart LR
  Web["Web SPA (Vite)"] -->|HTTPS /v1| API
  Desktop["Desktop (Tauri 2 + same web build)"] -->|HTTPS /v1, IPC print/outbox| API
  Mobile["Mobile (Expo native)"] -->|HTTPS /v1, offline outbox| API
  Marketing["Marketing (Next.js)"] -->|/app redirect, contact| Web
  API["managie-api (Rust, axum)"] -->|sqlx + RLS tenant tx| DB[(PostgreSQL)]
  API -->|signed webhooks| Billing["Payment provider (manual/mock/payzone/cmi)"]
```

One Rust API serves all clients. Web and desktop share one web build; desktop adds native ESC/POS printing, cash drawer, keychain tokens and a durable outbox. Mobile is native React Native (no WebView). Postgres holds all state: tenant tables have forced Row Level Security keyed on `app.tenant_id`; every tenant transaction calls `set_config('app.tenant_id', $1, true)`.

## Data and sync

- **Money:** integer centimes everywhere; quantities in milli-units (3 decimals). TVA rates are dated rows per business (`tax_rates`), resolved for the Casablanca date of the sale. Documents store `net`, `tax`, `gross`, `tax_bp`, `tax_mode`.
- **Stock:** append-only `stock_movements`, CMUP valuation; negative stock allowed only when the business enables it (warning otherwise).
- **Numbering:** gapless per business/type/year from a locked `document_counters` row; issued invoices are immutable triggers; corrections use credit notes (avoir).
- **Cash:** open cash session (`cash_sessions`), sale tenders in `sale_payments`, customer receipts in `payments.cash_session_id`; Z report merges both by method and computes expected cash.
- **Offline outbox:** clients queue commands (`sale.create`, `product.upsert`, `customer.upsert`, `stock.adjustment`, `payment.create`, `document.issue`) in IndexedDB (web/desktop) or AsyncStorage (mobile), per business. `POST /v1/sync/push` runs each command in its own tenant transaction with the command id as idempotency key; replays return `duplicate`. Rejected commands stay in the web outbox (`retainRejected`) and in a mobile rejected list for retry — never silently dropped. Mobile logout/expiry keeps the outbox. `GET /v1/sync/pull?cursor=` returns ordered changes.
- **Billing:** prepaid periods, gapless `MG-YYYY-NNNNNN` invoices, refunds, signed webhooks (HMAC + replay protection), grace period then read-only; data and exports stay available.

## Security model

- Opaque access tokens (hashed in DB) + single-use rotating refresh tokens with reuse detection; Argon2id passwords; PIN lockout.
- Authorization: membership role permissions per route; tenant scope enforced twice (query filter + RLS). Client id for `X-Business-Id` must be a membership of the session user.
- Input validation at the boundary, RFC 9457 problem responses with generic 500 detail, per-IP/email rate limits, request size limits, CORS allow-list, security headers, CSP.
- Secrets only in server env (`secret: true` in `config/env.manifest.json`); `bun run build` scans client bundles for secret values and `PLACEHOLDER`. Only `PUBLIC_*`, `NEXT_PUBLIC_*`, `EXPO_PUBLIC_*` reach clients. Tokens stay in memory/sessionStorage (web) and secure storage/keychain (mobile/desktop).
- Audit log is append-only and hash-chained per business (`GET /v1/audit/verify`).

## Conventions

- TypeScript strict, no `any`; Rust `#![forbid(unsafe_code)]`, `#![deny(missing_docs)]` in libraries.
- Never floats for money; never trust client prices or credit amounts; server recomputes totals.
- Every bug fix adds a regression test (`cargo test`, Vitest in `packages/*`, `tools/api-smoke.ts`).
- Environment keys live only in `config/env.manifest.json`; run `bun run gen` after changing routes, then `bun run check`.
- Brand tokens and assets come from `packages/brand` and `packages/design-tokens`; no hardcoded hex colours. Arabic is RTL; the arch motif is never mirrored.
- Commits: Conventional Commits. `main` is the only branch; `bun run check` must pass before merge.

## Add a feature end to end

1. **Domain rule:** add pure logic in `crates/domain` (or TypeScript mirror in `packages/domain-ts` with conformance vectors).
2. **Persistence:** add a forward-only migration in `crates/db/migrations/` (RLS policy for new tenant tables), queries in `crates/db/src/*.rs`, tenant transaction, audit + `record_sync_change` where relevant.
3. **API:** handler in `crates/api/src/routes/`, register the route, add `#[utoipa::path]`; run `bun run gen` to refresh OpenAPI and the TS schema.
4. **Sync/offline (if writable offline):** add command handling in `crates/db/src/sync.rs` and the client outbox.
5. **Clients:** screens/components in `apps/web`, `apps/mobile`, or shared `packages/ui-*`, with FR/AR/EN strings in `packages/i18n` and the marketing messages when public.
6. **Tests and checks:** Rust unit/integration tests, Vitest for TS logic, `tools/api-smoke.ts` for API behaviour, `bun run check` and `bun run verify`.
7. **Docs:** update this file or `docs/SHIP-FREE.md` only if behaviour or deployment changes (stay inside the docs budget).
