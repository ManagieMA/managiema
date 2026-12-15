# managie.ma (rewrite/universal)

Private monorepo rewrite of managie.ma: Expo (iOS/Android/Web) + Next.js marketing + Hono API, strict TypeScript.

## Status

- Branch: `rewrite/universal` (no push/PR made by agent).
- Legacy code remains in git history and existing source files; audit docs are in `docs/rewrite/`.
- Verified locally on 2026-12-15: `pnpm typecheck`, `pnpm lint`, `pnpm test` (27), `pnpm check`, `pnpm build`, Expo web export, Next smoke.
- Not verified locally: Android emulator/device, iOS build (Linux), gitleaks/semgrep/osv-scanner/npm audit.

## Stack (pinned/verified)

- Node 26.x (tested with v26.14.0), pnpm 10.15.1 (local JS entry used).
- Expo SDK 57 / React Native 0.86.3 / React 19.2.3 / Expo Router 7.
- NativeWind 4.2.7 + Tailwind 3.4.19.
- Next 16.5.1 (marketing, App Router, next-intl).
- Hono 5.0.3 + Cloudflare Workers/D1 (API).
- Zod 4, TanStack Query 5, Zustand 5, Vitest 5.

## Workspace layout

```text
apps/
  app/        Expo Router universal app (iOS/Android/Web)
  marketing/  Next.js marketing site
  api/        Hono Worker API (D1 notes)
packages/
  brand/      brand assets, tokens, CSS vars, Tailwind preset
  ui/         shared RN/Web UI primitives
  api-client/ typed schemas/client (notes + Supabase read models)
  i18n/       typed fr/ar/en messages
  config/     public env parsing
  testing/    test helpers
docs/rewrite/ audit, parity, security, progress, reports
```

## Setup

```sh
cd ~/Projects/managiema
# Preferred if pnpm is installed:
pnpm install --frozen-lockfile --ignore-scripts
# Local fallback used in this environment:
export PATH="$PWD/.tools/pnpm10/bin:$PATH"
node .tools/pnpm10/bin/pnpm.cjs install --frozen-lockfile --ignore-scripts --prefer-offline --store-dir .pnpm-store
```

Create local env files from `.env.example` as needed. Never commit secrets.

## Commands

```sh
pnpm dev          # turbo dev (parallel)
pnpm typecheck
pnpm lint
pnpm test
pnpm check        # typecheck/lint/test + prettier check + api wrangler dry-run
pnpm build        # marketing build + api dry-run + expo web export
pnpm --filter @managie/app build:web
```

## App env

- `EXPO_PUBLIC_API_URL` (default `http://localhost:8787`)
- `EXPO_PUBLIC_SUPABASE_URL` (optional, read-only demo workspace)
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` (optional; public anon key only)

## API env (Cloudflare Worker)

- `APP_ORIGIN` for browser CORS/origin checks.
- Optional `API_BEARER_TOKEN` (+ `AUTH_USER_SUB`) for non-browser API auth.
- `DB` D1 binding (`wrangler.toml` has placeholder id; replace before deploy).

## Security notes

- Do not use legacy Supabase public RLS policies with real data. Apply owner-scoped SQL from `docs/rewrite/SECURITY_AUDIT.md`.
- `saveSettings` is intentionally disabled until owner-scoped Supabase settings table/RLS exists.
- Contact endpoint validates/rate-limits and returns a `mailto:` link; no mail provider configured.
- See `SECURITY.md`, `docs/rewrite/SECURITY_REPORT.md`, `docs/rewrite/DATA_INVENTORY.md`.

## Known limitations

- iOS not buildable locally on Linux (use EAS). Android not verified locally (no SDK/adb).
- Native end-to-end auth flow for notes API is not implemented.
- Rate limiting is in-memory only.
- Legal/privacy/terms content contains placeholders.
