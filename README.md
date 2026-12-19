# managie.ma

Shop management software for Moroccan shops (épiceries, supérettes, boutiques, quincailleries, grossistes): stock, point of sale, sales documents (devis, BL, facture, avoir), customer credit, cash sessions, reports, TVA and subscription billing. French, Arabic (RTL) and English. Money is integer centimes (`i64` in Rust); dates use `Africa/Casablanca`.

## Quick start

```sh
bun install --frozen-lockfile
bun run doctor      # check tools, .env keys and ports
bun run dev         # embedded PostgreSQL + migrations + API (8080) + web (5173) + marketing (3000)
bun run check       # formatting/lint/typecheck/tests/docs budget/OpenAPI freshness
bun run verify      # check + Rust and JS tests + production build (scans bundles for secrets/PLACEHOLDER)
```

The web login page has a demo button (when `DEMO_MODE=true`). Registration creates a business and starts a 14-day trial. Logs are in `.data/logs/`; `bun run stop` stops everything.

## Repository map

```text
apps/web/         React SPA (Vite, TanStack Router/Query, Tailwind) - also wrapped by desktop
apps/desktop/     Tauri 2 shell: ESC/POS printing, cash drawer, offline outbox, keychain
apps/mobile/      Expo app (native only): dashboard, POS + camera scan, stock, credit, settings
apps/marketing/   Next.js public site (FR/AR/EN, contact form, /app redirect)
crates/api/       axum API, OpenAPI 3.1, auth, sync, billing, reports
crates/db/        sqlx queries, migrations (forced RLS), tenant transactions, outbox sync
crates/domain/    pure rules: money cents, dated TVA, CMUP ledger, credit, numbering, words
crates/{auth,billing,config,documents,jobs,notifications,observability}/
packages/         api-client, config, domain-ts, sync, i18n, brand, design-tokens, ui-web, ui-native
config/           env.manifest.json (single list of env keys), site.json (public identity, prices)
infra/            Dockerfiles, deploy/backup/restore scripts, Cloudflare headers, free-limits.json
tools/            dev, doctor, gen, check, build, verify, usage, changelog, smoke and e2e tests
```

## Commands

| Command | Purpose |
| --- | --- |
| `bun run dev` / `stop` / `reset` | Local stack, clean shutdown, reset local DB |
| `bun run check` / `verify` / `build` | Static gate, full gate, production build + secret scan |
| `bun run test:api` | API smoke checks (needs API on 8080) |
| `bun run test:billing` | Billing matrix with `BILLING_PROVIDER=mock` |
| `bun run test:e2e:web` | Playwright web audit with screenshots |
| `bun run test:desktop` | Rust tests of the desktop shell |
| `bun run usage` | Free-tier consumption vs limits (`infra/free-limits.json`), alerts at 70% |
| `bun run gen` | Regenerate `.env.example`, OpenAPI client, site config, conformance vectors |
| `bun run changelog` | Regenerate `CHANGELOG.md` from git history |
| `bun run doctor --launch` | Setup wizard + checks; lists missing launch keys |

## Scaling summary

The API is stateless (opaque sessions in Postgres, in-process rate limits) and runs as one container on Cloud Run (`0..4` instances, `1 vCPU / 512 MiB`, `concurrency 80`), with pooled sqlx connections (`DEFAULT_MAX_CONNECTIONS=10`) and tenant-scoped indexes. Verified free allowance (2026-12-19): 2M requests, 180k vCPU-seconds, 360k GiB-seconds per month. What breaks first: Neon free compute (100 CU-hours/project/month → a 0.25 CU instance runs ~400 h) or the 1 GB storage cap; then Cloud Run CPU seconds under heavy POS traffic. Knobs, without re-architecture: read-only replicas, cache, partitions on `audit_log`/`sync_changes`/`sales`, larger Neon compute, `CLOUD_RUN_MAX_INSTANCES`. Paid-tier prices at 1k/10k/100k/1M users are UNVERIFIED until a quote is obtained; see `docs/SHIP-FREE.md` and `infra/free-limits.json`.

## Decisions

- **$0 launch stack:** Cloudflare DNS + Pages (web SPA) + R2 (backups/files) · Cloud Run EU (API, later marketing container) · Neon Free Postgres with nightly encrypted `pg_dump` to R2 and a tested restore script · GitHub Actions · mock/manual billing until a gateway quote. No Vercel Hobby, no GitHub Pages for the product, no Render free Postgres.
- **Free paths for paid services:** iOS via PWA until Apple Developer Program ($99/year, verified 2026-12-19); Android via signed APK on a public releases repo until Google Play ($25 one-time, verified 2026-12-19); provider subdomains until the `.ma` domain is bought; bank transfer with app-issued invoice reference until a card gateway is contracted.
- **Paid checkout stays disabled at rc** (`BILLING_PROVIDER=manual`); the bank-transfer flow and admin confirmation are implemented and tested with mocks.
- **Issued invoices are immutable** (credit notes only); no customer data deletion on non-payment (read-only after grace).
- **Docs budget:** only this file, `docs/SHIP-FREE.md`, `docs/ARCHITECTURE.md`, `SECURITY.md`, `CHANGELOG.md`; enforced by `bun run check:docs`.

## Roadmap

1. Custom domain `managie.ma` + business email, then Neon Launch (backups/PITR, no limits).
2. Apple Developer + Google Play accounts; signed mobile/desktop builds.
3. Moroccan card gateway adapter after written quote; paid plans live.
4. Real-device QA: Android emulator + Maestro, iOS on macOS CI, ESP/POS printer hardware.
5. Scale items as usage grows: read replicas, free-tier alert automation, marketing on Cloudflare Workers.

More: `docs/ARCHITECTURE.md` (how it fits), `docs/SHIP-FREE.md` (accounts, deploy, limits, getting paid), `SECURITY.md`.
