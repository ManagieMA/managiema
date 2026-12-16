# managie.ma

Monorepo for managie.ma: a local-first shop app for Moroccan shops, a multilingual marketing site, and a small legacy-compatible API scaffold. Strict TypeScript, integer-centime money, shared domain and fixtures.

## Status

- Branch: `main` (single long-lived branch).
- Verified on 2026-12-16: `pnpm check`, `pnpm test` (55 tests), `pnpm build`, `pnpm check:placeholders`, `pnpm check:secrets`, marketing runtime smoke (nonce CSP/headers, `/app` redirect, contact API).
- Not ready for paid cloud launch: no backend/auth/sync, no device builds, no PDF/printing, camera, payments or verified store releases. See `docs/PRODUCTION_READINESS.md` and `docs/FINAL_REPORT.md`.
- Legacy code is removed from `main` and preserved at tag `legacy-archive` (`2b9296f`) and in the backup bundle outside the repo.

## Stack

- Node 26.14.0, pnpm 10.15.1 (exact pins, frozen lockfile).
- App: Expo SDK 58.1.4 / React Native 0.88.2 / React 19.3.0 / Expo Router 58.1.1 / NativeWind 4.2.7 / Tailwind 3.4.19 / Zustand 5.
- Marketing: Next.js 16.5.1, next-intl, Next dynamic nonce CSP via `proxy.ts`.
- API scaffold: Hono 5.0.3, Cloudflare Workers, D1.
- Tests: Vitest 5.1.2, strict TypeScript 6.0.3, ESLint type-aware, Prettier.

## Layout

```text
apps/
  app/          Expo universal app (web/iOS/Android targets), local-first workspace
  marketing/    Next.js FR/AR/EN marketing site
  api/          Hono notes/session/health Worker scaffold
packages/
  domain/       money, TVA, ledger/CMUP, credit, invoices, words, CAS time, CSV
  fixtures/     canonical demo data in centimes
  i18n/         FR/AR/EN dictionaries and formatters
  ui/           shared NativeWind components
  brand/        unmodified logo assets, design tokens, Tailwind preset
  api-client/   legacy notes/Supabase schemas (not used by app)
  config/       env parsing
  testing/      helpers
docs/           readiness, security, data, runbook, launch plan, ADRs, history in docs/rewrite
```

## Setup and commands

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm check                 # prettier check + type-aware eslint + tsc + brand sync + api dry-run
pnpm test                  # vitest
pnpm build                 # next build + expo web export + api dry-run
pnpm check:placeholders    # fail on placeholder text in build output
pnpm check:secrets         # lightweight secret pattern scan
pnpm --filter @managie/marketing dev
pnpm --filter @managie/app start
```

If pnpm is not installed, this machine has a local copy: `export PATH="$PWD/.tools/pnpm10/bin:$PATH"`.

Demo app route: `/home?demo=1` (marketing `/app` redirects there). `NEXT_PUBLIC_APP_URL` sets the public app origin.

## Documentation

- `docs/STATE_OF_THE_REPO.md` — current facts, verified vs not.
- `docs/PRODUCTION_READINESS.md` — traffic-light matrix, blockers, owners.
- `docs/FINAL_REPORT.md` — final verification and git proof.
- `docs/SECURITY_REPORT.md`, `docs/DATA_INVENTORY.md`, `docs/ARCHITECTURE.md`, `docs/UX_PRINCIPLES.md`.
- `docs/RUNBOOK.md`, `docs/LAUNCH_PLAN.md`, `docs/LEGACY_RULES.md`, `docs/PROGRESS.md`, `docs/MASTER_PROMPT.md`.
- Historical rewrite audit: `docs/rewrite/`.
