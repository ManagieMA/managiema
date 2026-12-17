# managie.ma

managie.ma is shop management software for Moroccan shops (épiceries, supérettes, boutiques, quincailleries, grossistes).
It covers stock, point of sale (POS), sales documents (devis, BL, facture, avoir), customer credit, cash sessions, reports and TVA.
The app speaks French, Arabic (RTL) and English. Money is stored as integer centimes (1 DH = 100 centimes) and shown in MAD.

This is the monorepo: one Rust backend API and four apps that use it.

## Repository layout

```text
apps/
  web/        React single-page app (Vite + TanStack Router/Query, Tailwind)
  desktop/    Tauri 2 shell that wraps the web build; Rust side prints ESC/POS and keeps an offline outbox
  mobile/     Expo app. Not built yet: only package.json exists.
  marketing/  Next.js 16 public site (FR / AR / EN) with contact form and /app redirect
crates/
  api/            axum HTTP API (binary managie-api), OpenAPI 3.1, migrations command
  domain/         pure business rules: money, TVA, ledger/CMUP, credit, numbering, identifiers, words, CSV, Casablanca time
  db/             sqlx models, queries, migrations (crates/db/migrations)
  auth/           password hashing (argon2id), opaque session/refresh tokens
  documents/      invoice/document PDF and numbering support
  jobs/           background job helpers
  notifications/  notification helpers
  config/         typed environment settings, fail-fast validation
  observability/  logging and metrics helpers
  test-support/   helpers for tests
packages/
  api-client/  generated OpenAPI document (openapi.json) + TypeScript types (src/schema.d.ts) + fetch wrapper
  config/      env and site config (config/site.json -> site.generated.ts)
  domain-ts/   TypeScript copy of money/TVA rules, checked against Rust-generated conformance vectors
  sync/        client outbox/sync helpers
  i18n/        FR/AR/EN messages and formatters
  brand/       logo/icon assets and design tokens
  design-tokens/  design tokens
  fixtures/    shared demo dataset
  ui-web/      React UI components
  ui-native/   React Native UI components
config/
  env.manifest.json  single list of all environment keys (name, format, required, secret, public)
  site.json          public name, email, social links, legal identity, plan prices
tools/        Bun scripts: dev, doctor, setup, gen, check, build, verify, reset, stop
docs/         progress, architecture, runbook, env reference, master prompt, launch plan
```

Workspaces: Bun workspaces for JavaScript/TypeScript, a Cargo workspace for Rust.
The web app and desktop app share the same web build. There is no separate desktop frontend.

## Requirements

- Bun 1.4.5 (root `package.json` pins it).
- Rust toolchain with edition 2024 support (`cargo`, `rustc`; tested with 1.100).
- Linux: `setsid` (util-linux) for clean dev shutdown. Tauri build needs `webkit2gtk-4.1`, `base-devel`, `openssl`, `librsvg`, `libayatana-appindicator3` or `libappindicator-gtk3`.
- No Docker and no system PostgreSQL are needed for local development. `bun run dev` starts an embedded PostgreSQL in `.data/postgres` on port 54329.
- Optional: Android SDK + emulator for mobile, Xcode + macOS for iOS.

## Quick start

```sh
bun install          # install JS dependencies (bun.lock)
bun run doctor       # check tools, .env keys, ports (run this when something is wrong)
bun run gen          # create .env with local secrets, regenerate OpenAPI client, site config, vectors, env docs
bun run dev          # start Postgres, run migrations, start API + web + marketing
```

`bun run dev` prints a URL table when services are healthy:

| Service | URL | Notes |
|---|---|---|
| Web app | http://127.0.0.1:5173 | open this in a browser |
| API | http://127.0.0.1:8080 | `/healthz`, `/readyz`, `/v1/meta`, `/v1/openapi.json` |
| Marketing site | http://127.0.0.1:3000 | `/app` redirects to the web app |
| PostgreSQL | 127.0.0.1:54329 | embedded, data in `.data/postgres` |
| Expo (mobile) | not started | skipped until `apps/mobile` has dependencies |

On the web login page, click the demo button to call `POST /v1/auth/demo` and load the demo shop.
You can also register a new account; registration goes to `/onboarding` to create a business.

Dev flags:

```sh
bun run dev --only api,web          # start only selected services (api, web, marketing, desktop, mobile)
bun run dev --no-desktop --no-mobile
bun run dev --only api,web --android
```

Logs are in `.data/logs/{api,web,marketing,desktop,postgres}.log`.
Press Ctrl+C to stop everything. If a process is left behind, run `bun run stop`.

## Commands

| Command | What it does |
|---|---|
| `bun run dev` | Full local stack. Installs dependencies if missing, creates `.env`, starts embedded PostgreSQL, runs migrations, starts API, web, marketing (desktop/mobile when available), waits for health, prints URLs. |
| `bun run doctor` | Checks toolchain, `.env` against `config/env.manifest.json`, generated files, ports and database reachability. Exit code 1 on failure. `bun run doctor --launch` runs the setup wizard first. |
| `bun run setup` | Interactive wizard for `.env` and `config/site.json` (identity, social links, legal fields, secrets). `--yes` accepts defaults. |
| `bun run gen` | Regenerates `.env` (missing keys only; never overwrites existing secrets), `.env.example`, `docs/ENV_REFERENCE.md`, `packages/config/src/site.generated.ts`, `packages/api-client/openapi.json` + `src/schema.d.ts`, `packages/domain-ts/test/conformance-vectors.json`. |
| `bun run check` | `cargo check --workspace`, TypeScript typecheck for all packages/apps, and a diff that fails if generated OpenAPI is stale. |
| `bun run verify` | `check` + `cargo test --workspace` + Vitest tests where a `test/` folder exists + `build`. `--fast` skips tests, `--no-build` skips build. |
| `bun run build` | `cargo build --workspace`, web production build (`apps/web/dist`), marketing production build (`apps/marketing/.next`). Scans client output for the text `PLACEHOLDER` and for secret values from `.env`. |
| `bun run reset` | Drops the local database schema and reruns migrations. Only works on localhost databases. |
| `bun run stop` | Stops API, Vite, Next, Expo, Tauri dev and the embedded PostgreSQL. |

There is no end-to-end browser test runner yet (no `e2e` script, no Playwright tests).

## Environment and configuration

- `config/env.manifest.json` is the single source of truth for every environment key: format, required per environment (dev/staging/prod), secret flag, public flag, consumers. Do not add keys elsewhere.
- `bun run gen` writes `.env` (mode 600, local secrets generated once, never committed), `.env.example`, and `docs/ENV_REFERENCE.md`.
- Only `PUBLIC_*` keys (plus `NEXT_PUBLIC_APP_URL`, `EXPO_PUBLIC_API_URL`) may reach client bundles. `bun run build` fails if a secret value from `.env` appears in client output.
- `config/site.json` holds public identity, social links (empty means hidden), legal identity, and plan prices. Edit it with `bun run setup` or by hand, then run `bun run gen`.
- Default local ports: API 8080, web 5173, marketing 3000, PostgreSQL 54329. Change `API_BIND`, `PUBLIC_API_URL`, `PUBLIC_WEB_URL`, `PUBLIC_MARKETING_URL` in `.env`; embedded PostgreSQL port can be changed with `MANAGIE_PG_PORT`.

## Build and run each app

Web (production files):

```sh
cd apps/web && bun run build      # outputs apps/web/dist
cd apps/web && bun run preview    # serves dist on http://127.0.0.1:4173
```

Marketing (Next.js):

```sh
cd apps/marketing && bun run build
cd apps/marketing && bun run start -- --port 3000 --hostname 127.0.0.1
```

The marketing `/app` route redirects to `NEXT_PUBLIC_APP_URL` (fallback `PUBLIC_WEB_URL`, fallback `http://127.0.0.1:5173`) with `?demo=1`.
The contact form calls `/api/contact`. It validates input and returns a mailto payload; no mail provider is connected.

Desktop (Tauri 2):

```sh
cd apps/web && bun run build
cd apps/desktop && bun run tauri build      # or: bun run tauri dev
```

Tauri loads `apps/web/dist` and proxies dev to `http://127.0.0.1:5173`. Rust commands in `apps/desktop/src-tauri`: `runtime_config`, `print_escpos`, `open_cash_drawer`, `outbox_add`, `outbox_list`, `outbox_remove`.
Status: the desktop app has not been built or launched in this environment. The Tauri icon files referenced in `tauri.conf.json` (`icons/32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png`) are not present yet; generate them with `bun --cwd apps/desktop run tauri icon <path-to-png>` before building a bundle.

Mobile (Expo):

```sh
cd apps/mobile && bun run start     # after adding Expo dependencies
```

Status: not implemented. `apps/mobile` only has a `package.json`; there are no screens, no Expo dependencies and no `app.json`. `bun run dev` skips it.

API (Rust):

```sh
cargo run -p managie-api                 # start API (needs .env / DATABASE_URL)
cargo run -p managie-api -- migrate      # apply database migrations
cargo run -p managie-api -- openapi      # print OpenAPI 3.1 JSON to stdout
```

Migrations run automatically when `bun run dev` starts the API.

## Tests

```sh
cargo test --workspace        # Rust unit tests and domain property tests
bun run verify                # everything: check + Rust tests + JS tests + build
```

Vitest suites exist in `packages/domain-ts`, `packages/brand` and `packages/i18n` (via `bunx vitest run` in each package).
Rust tests live in `crates/domain` (unit + `tests/props.rs`), `crates/config`, `crates/auth`, `crates/documents` and `apps/desktop/src-tauri` (ESC/POS encoders; excluded from the root Cargo workspace).

## Verified and not verified

Observed working on 2026-12-17 (Linux, this machine):

- `bun install`, `bun run gen`, `bun run doctor`, `bun run check`, `bun run verify` (check, all Rust tests, package Vitest suites, build and output scan).
- `bun run dev --only api,web`: embedded PostgreSQL, migrations, API health, web server.
- API smoke via curl: `/healthz`, `/readyz`, `/v1/meta`, demo login, and authenticated GET endpoints for products, stock, sales, documents, reports, audit (26 endpoints returned 200).
- Marketing production build (`next build`).

Not verified or not done:

- Web UI was not opened in a browser or driven by browser automation. Layout, forms and flows need a manual check.
- Marketing site was not opened in a browser; `/app` redirect and `/api/contact` were not re-tested after the rebuild.
- Desktop app has not been compiled or launched; no icons, no installer, no printer test.
- Mobile app does not exist yet.
- Staging/production deploy, Docker, CI workflows and infra files are not in the repo yet.
- Real printers, payment gateways, WhatsApp API, SMS, email sending and iOS/Android builds cannot be tested here.

## Rules for contributors

- "Done" means you ran it and saw it work. Say clearly what you did not run.
- Work on `main` with small Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`). Never force-push. Never rewrite pushed history.
- Never commit `.env`, secrets, tokens or private keys. Never print secret values.
- Money is integer centimes (`i64` in Rust, `@managie/domain` in TypeScript). Never use floating point for money. Quantities use milli-units (3 decimals).
- Do not invent business facts, legal claims, customers or statistics. Empty facts stay hidden.
- No `PLACEHOLDER`, lorem ipsum or sample data in production output. `bun run build` fails on `PLACEHOLDER` in client bundles.
- Issued invoices are immutable; corrections use a credit note (avoir). Document numbers are gapless per business/type/year from a locked counter row, not Postgres sequences.
- Server is authoritative. Validate all input at boundaries. Keep strict TypeScript (no `any`) and `#![forbid(unsafe_code)]` in Rust crates.
- Need a new environment key? Add it to `config/env.manifest.json`, then run `bun run gen` and `bun run doctor`.
- Changed an API route? Run `bun run gen` to refresh OpenAPI and the TypeScript client, then `bun run check`.
- After a change, run `bun run check` (fast) or `bun run verify` (full). Update `docs/PROGRESS.md` when status changes.
- Brand logo assets are not modified. Blue is the only action color. Arabic is RTL.
- Full mission brief and forbidden list: `docs/MASTER_PROMPT.md`.

## Documentation

- `docs/PROGRESS.md` — current status, done and pending work.
- `docs/MASTER_PROMPT.md` — full rebuild brief, scope, rules, forbidden actions.
- `docs/ENV_REFERENCE.md` — every environment key (generated).
- `docs/ARCHITECTURE.md` — architecture notes.
- `docs/STATE_OF_THE_REPO.md` — what existed before the rebuild and what changed.
- `docs/RUNBOOK.md`, `docs/LAUNCH_PLAN.md`, `docs/PRODUCTION_READINESS.md`, `docs/SECURITY_REPORT.md`, `docs/DATA_INVENTORY.md`.
- Some older docs (`docs/ARCHITECTURE.md`, `docs/FINAL_REPORT.md`, `docs/SECURITY_REPORT.md`, `CONTRIBUTING.md`) still describe the previous pnpm/Expo universal app and the removed Hono Worker. Trust this README, `docs/PROGRESS.md` and the code where they disagree.
