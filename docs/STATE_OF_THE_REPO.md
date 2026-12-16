# State of the repository

Date: 2026-12-16. Branch: `main`.

## What exists now

```text
apps/
  app/          Expo SDK 58 universal local-first shop app (web/iOS/Android targets)
  marketing/    Next.js 16 FR/AR/EN marketing site
  api/          Hono Cloudflare Worker scaffold (legacy notes contract only)
packages/
  domain/       Pure strict-TS business rules: money, TVA, ledger/CMUP, credit, invoices, words, CSV, Casablanca time, permissions
  fixtures/     Canonical demo data in integer centimes + demo summary
  i18n/         FR/AR/EN dictionaries and Intl formatters
  ui/           Shared NativeWind UI components
  brand/        Unmodified logo/icon assets, design tokens, Tailwind preset, CSS variables
  api-client/   Legacy notes/Supabase schemas (unused by the app)
  config/       Shared env parsing
  testing/      Test helpers
docs/           Delivery docs at root of docs/; historical rewrite audit in docs/rewrite/
```

## Verified on 2026-12-16

- `pnpm check`: Prettier, type-aware ESLint, strict `tsc --noEmit` in all 11 packages, brand CSS sync, API Wrangler dry-run. Pass.
- `pnpm test`: Vitest 5 files, 55 tests (domain, fixtures, i18n, brand contrast, API notes). Pass.
- `pnpm build`: Next marketing build (41 localized routes, dynamic nonce CSP), Expo web export, API Worker dry-run. Pass.
- `pnpm check:placeholders`: build output contains no `PLACEHOLDER` or "Données d’exemple factices". Pass.
- `pnpm check:secrets`: lightweight staged/tracked scan finds no secret patterns. Pass.
- `expo-doctor` on the app: 20/20 checks passed after aligning Expo patch versions (`expo` 58.1.4, `expo-notifications` 58.1.12, `expo-router` 58.1.1, `react-native-worklets` 0.13.3).
- `pnpm audit --audit-level=high`: no high/critical advisories; 5 moderate transitive advisories remain.
- Runtime smoke of `next start` on 127.0.0.1: `/fr` 200 with nonce CSP (`script-src 'self' 'nonce-…' 'strict-dynamic'`), all script tags carry the nonce, HSTS/nosniff/DENY/referrer/permissions headers present; `/app` 307 to `http://localhost:8081/home?demo=1`; same-origin `POST /api/contact` returns 200 with a `mailto:` payload; cross-origin POST returns 403.

## Not verified or not yet built

- No real authentication, multi-tenant backend, Postgres RLS or cloud sync. The app is local-first (AsyncStorage) and the outbox only records queued commands locally; it does not replay or sync them.
- No native iOS/Android build, device run, printer integration, barcode camera, payment gateway, real WhatsApp sending or store submission. Android tooling is absent locally; iOS cannot build on Linux.
- No real PDF generation or file upload; receipts/invoices are shared as text/CSV via the OS share sheet or WhatsApp deep link.
- `apps/api` is still the notes demo Worker with a placeholder D1 database id; it is not the shop business API.
- The root `legacy-archive` tag and backup bundle keep all legacy history, including the pre-rewrite Supabase schema and demo data.
- Legal/accounting review is pending; legal pages and company identity fields are honest drafts or empty until the owner supplies values.
- `gh` is not installed locally, so GitHub branch protection and secret scanning cannot be configured from this machine.

## Git hygiene

- `legacy/` was removed from `main` after the backup bundle and `legacy-archive` tag were created.
- `main` is the only branch locally and on `origin` after final cleanup. `legacy-archive` is pushed; remote tags contain only that tag.
- Backup bundle: `/home/medrinnn/Projects/managiema-backup-20261216.bundle`.
- `rewrite/universal` is preserved in the backup bundle and local tag `rewrite-universal-archive`; it is not merged into `main` because its history contains a 159 MB `node_modules` blob above GitHub's 100 MB file limit. See `docs/FINAL_REPORT.md`.
