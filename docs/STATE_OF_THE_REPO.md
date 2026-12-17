# State of the repository

Date: 2026-12-17. Branch: `main`. Snapshot commit: `090a3ed` (tag `pre-rust-rewrite`).

## What existed before this rebuild

```text
apps/
  app/          Expo SDK 58 universal local-first shop app (web/iOS/Android targets), pnpm/turbo
  marketing/    Next.js 16 FR/AR/EN marketing site with nonce CSP
  api/          Hono Cloudflare Worker scaffold (legacy notes contract only)
packages/
  domain/       Pure strict-TS rules: money, TVA, ledger/CMUP, credit, invoices, words, CSV, Casablanca time, permissions
  fixtures/     Demo dataset (12 products, 6 low-stock, 4 customers, 4 suppliers, 4 sales, 4 invoices)
  i18n/         FR/AR/EN dictionaries + Intl formatters
  ui/           NativeWind components
  brand/        Unmodified logo/icon assets, tokens, Tailwind preset, CSS variables
  api-client/   Legacy notes/Supabase schemas (unused)
  config/       Shared env parsing
  testing/      Helpers
```

- Package manager was pnpm 10.15.1 with turbo; Node 26. No Bun workspaces, no Cargo workspace.
- No real backend: no auth, multi-tenancy, Postgres, RLS or working sync. App data was local AsyncStorage/Zustand; the outbox was recorded but never replayed.
- `apps/api` was a notes demo Worker with a placeholder D1 id.
- Legacy `legacy/` was already removed in `769fc3f`; preserved at tag `legacy-archive` and in the backup bundle.
- `.env.example` existed; no `config/env.manifest.json` or `config/site.json`.

## Backup and tags (before this rebuild)

- Bundle: `/home/medrinnn/Projects/managiema-backup-20261217-1252.bundle` (`git bundle verify` OK, 6 refs, complete history).
- Pre-existing bundle: `/home/medrinnn/Projects/managiema-backup-20261216.bundle`.
- New annotated tag: `pre-rust-rewrite` at `090a3ed`.
- Existing tags: `legacy-archive`, `rewrite-universal-archive`.

## What this rebuild removes from `main`

- `apps/app` (universal Expo incl. web target), `apps/api` (TS Worker), `packages/api-client`, `packages/ui`, `packages/config`, `packages/testing`, `packages/fixtures` — replaced by the new layout (`apps/web`, `apps/mobile`, `apps/desktop`, `apps/marketing`, `crates/`, new `packages/`). `packages/domain` rules are ported to Rust `crates/domain` and kept as `packages/domain-ts` (conformance-verified). `packages/brand` and the marketing site are kept and adapted to Bun.

## What this rebuild adds

See `docs/PROGRESS.md` for the live status and `docs/ARCHITECTURE.md` for the target shape.
