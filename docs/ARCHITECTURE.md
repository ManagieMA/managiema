# Architecture

## Shape

Strict-TypeScript pnpm monorepo:

```text
apps/app        Expo Router (SDK 58) universal app; local-first shop workspace
apps/marketing  Next.js 16 App Router FR/AR/EN marketing site
apps/api        Hono Cloudflare Worker scaffold (notes contract, D1 binding)
packages/domain Pure business rules and calculations
packages/fixtures Canonical demo dataset in centimes
packages/i18n   FR/AR/EN dictionaries and Intl formatters
packages/ui     NativeWind shared components
packages/brand  Unmodified logo assets, tokens, Tailwind preset, CSS variables
packages/api-client / config / testing  Legacy schemas, env parsing, helpers
```

## App data flow (current)

- `apps/app/src/state/workspace.ts` is a Zustand store persisted to AsyncStorage under `managie.business.v2` (real workspace) and `managie.demo.v2` (demo workspace).
- `?demo=1` at `/home` opens an isolated demo tenant that resets each Africa/Casablanca day. The demo is never mixed with real workspace keys.
- Products, movements, sales, invoices, customers, cash sessions and held tickets live in one versioned workspace document. Stock is derived from the append-only movement ledger using `applyLedger` (CMUP); product stock fields are not trusted.
- Sales create signed movement rows, update cash sessions, and auto-create invoices for credit sales or when requested. Invoice numbers use `PREFIX-YYYY-NNNN` with a per-year reset and gapless local sequence; rows have no UI edit path.
- Customer payments allocate oldest invoices first (`allocatePayment`).
- Every mutation also appends a queued command to a local `outbox`. **The outbox is a record only; no sync worker exists yet.**
- UI screens are file-routed under `apps/app/app/`; shared primitives come from `packages/ui`.

## Marketing data flow

- `apps/marketing/content.ts` derives sample data and formatting from `@managie/fixtures`, `@managie/domain` and `@managie/i18n`, so numbers cannot drift from the app domain.
- Locale routes are `/[locale]/...` (`fr` default, `ar` RTL, `en`).
- `apps/marketing/proxy.ts` (Next 16 proxy convention, formerly middleware) generates a per-request nonce, sets strict CSP and security headers, and adds the nonce to request headers.
- The locale layout awaits `headers()` so every page is dynamically rendered and Next injects the request nonce into its script tags. `JsonLd` also receives the nonce.
- `/app` redirects to the app demo URL (`NEXT_PUBLIC_APP_URL`, default `http://localhost:8081`) with `?demo=1`.
- `/api/contact` validates with zod, enforces same-origin by comparing the `Origin` host to the request `Host`, rate-limits in memory and returns a `mailto:` payload. No mail provider is configured.

## API

- `apps/api` is a hardened Hono Worker for the legacy notes/session/health contract, with D1 binding, body limits, origin checks and in-memory rate limits.
- It is **not** a shop business API: no multi-tenant business tables, no real auth provider and the D1 database id is still a placeholder in `wrangler.toml`.

## Security boundaries

- No secrets in repo; only env names in examples and docs. Lightweight local secret scan + planned CI secret tooling.
- Marketing: nonce CSP, HSTS, nosniff, DENY frame, strict referrer, permissions policy, COOP/CORP, no-store on contact API.
- Native: cleartext traffic disabled, Android `allowBackup: false`, release minify/shrink enabled, iOS static frameworks. Tokens/encryption do not apply yet because there is no auth.
- App local data is unencrypted AsyncStorage; anyone with device access (or web localStorage) can read it. No sensitive credentials are stored there.

## Known architectural gaps

1. Backend, authentication, multi-device sync and Postgres/RLS are not implemented.
2. Outbox never replays; offline-first only means local persistence on one device.
3. No PDF engine, camera barcode scanner, printer, payment gateway or message provider.
4. No observability/error reporting; no crash pipeline.
5. Permissions matrix exists in `@managie/domain` but is not enforced because there are no users/roles.

## ADRs

- Historical: `docs/rewrite/adr/001-008` (monorepo, Expo/NativeWind, API, Supabase, marketing, i18n, auth, brand/security).
- Current: `docs/adr/009-local-first-workspace.md`, `010-shared-domain-fixtures.md`, `011-next-proxy-nonce-csp.md`, `012-local-gapless-numbering.md`.
