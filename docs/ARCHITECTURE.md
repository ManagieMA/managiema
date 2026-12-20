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

## Ticket, printing and pay-by-QR

- **Shared receipt IR:** `packages/receipt` (`@managie/receipt`) maps sale/business data to a layout IR (`from-sale.ts`, `primitives.ts`) and renders HTML/CSS (`html.ts`), plain text (`text.ts`) and a 1-bit raster (`raster.ts`, Canvas 2D, `GS v 0` bands). Templates: *Classique* 80 mm, *Compact* 58 mm, *Détaillé* A5/A4; languages FR/AR/bilingual; no business logic in renderers. QR (EC M, ≥4 dots/module) via `qrcode-generator`; Code128B written in-package. Golden/QR/Code128 checks: `bun tools/receipt-golden.ts` (evidence in `.ai/evidence/receipts/`).
- **Desktop print:** web layer renders the raster in a canvas, `print_raster` (Tauri/Rust, `apps/desktop/src-tauri/src/escpos.rs`) sends init + 64-row raster bands + feed + cut + drawer kick + copies over TCP 9100 / USB / serial. Text ESC/POS stays for legacy (`print_escpos`). Browser/PWA and mobile print via the OS dialog/share sheet. Bluetooth thermal printing is **not implemented** (needs a native ESC/POS module).
- **Settings → Impression:** printer profiles (connection, paper width, dots, mode, cut, drawer pin, copies), device default (localStorage), business fallback (`businesses.print_settings` JSON), template per document type, language, font size, visibility toggles, auto-print/auto-drawer, live preview and test print (`apps/web/src/components/PrintSettingsPanel.tsx`). Printer failures never block a sale; the ticket stays available as PDF/WhatsApp text.
- **Ticket numbers:** ticket = sale ref `V-YYYY-NNNN` (year-based, existing scheme; kept instead of `<register>-<counter>`); legal invoice numbers remain server-assigned gapless per business/type/year. Reprints print `DUPLICATA` and POST `/v1/sales/{id}/reprint` writes a `ticket.reprinted` audit entry.
- **Pay links:** migration `0006_ticket_pay.sql`. `pay_link_tokens` stores only SHA-256 hashes of 22-char base62 tokens (≥128 bits) for global lookup; `ticket_pay_links` holds per-ticket state (`active`/`revoked`). POS/mobile generate the token offline on credit sales (`pay_token` on `POST /v1/sales`); the QR is `<PUBLIC_PAY_URL>/p/<token>`. Revoked tokens resolve to a "cancelled" page (no payment accepted) and in-flight signed payments become `refund_due` tasks.
- **Payments ledger:** `ticket_payments` (append-only trigger) records online/owner-confirmed payments with `source='online'`, `method`, `confirmed_by` (`owner`/`gateway`), provider ref; `payment_attempts` tracks declared/pending/paid/rejected/refund_due with idempotency keys. Due = `sales.total - sales.paid - SUM(ticket_payments)`. `sale_payments` is untouched, so online money never enters drawer cash or the Z report; owner listing is `GET /v1/ticket-payments?source=online`. No settlement/fee reconciliation yet.
- **Providers:** per-business `pay_provider` = `manual` (ships: RIB + unique reference + "J'ai payé" declaration with re-encoded proof; owner confirms → `confirmed_by=owner`, never "Payé" before) or `mock` (dev/test only: hosted mock page posts a server-signed webhook through the real HMAC verification path). Webhook: `x-managie-signature: t=…,v1=…` HMAC-SHA256, 300 s tolerance, uniform 404 for unknown tokens, per-IP/per-token rate limits, idempotent settlement, amount must equal the attempt. Real gateway adapters are not implemented yet.
- **Realtime:** `notifications` rows + in-process broadcast on `GET /v1/events` (SSE, bearer auth); web shell shows a bell badge, toasts and invalidates sales/cash/customer queries. No Web Push/mobile push yet.
- **Public pay page:** `apps/pay` (vanilla TS, `tools/build-pay.ts`) bundles one HTML + JS + CSS (~34 KB), reads tokens from `/p/<token>`, calls `/v1/pay/*` + `/v1/pay-config`, FR/AR/EN with RTL, provider-aware, language from phone with switcher, no cookies/analytics, strict CSP `_headers`, SPA `_redirects`. Hosted as static files on the same free host; API origin from `PUBLIC_PAY_URL`/`PUBLIC_API_URL` build config. Logo/name/ICE/date/amount are shown for QR-swap checks; only ticket-scoped fields are returned.

