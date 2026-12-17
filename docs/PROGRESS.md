# Progress

Last updated: 2026-12-17.

## Current state

The rebuild is in progress on `main`. The Rust API, PostgreSQL schema, auth, billing-side domain rules, web SPA, marketing app, Tauri desktop shell and Expo mobile app exist. The desktop shell builds and launches on Wayland; the mobile app is verified via typecheck and web export preview (no Android/iOS native build toolchain on this machine).

## Verified on 2026-12-17 (Linux, this machine)

- `bun install` succeeds; `bun.lock` is present.
- `bun run gen` succeeds and writes `.env` (local secrets, mode 600, not committed), `.env.example`, `docs/ENV_REFERENCE.md`, `packages/config/src/site.generated.ts`, `packages/api-client/openapi.json` (57 paths, OpenAPI 3.1.0), `packages/api-client/src/schema.d.ts`, `packages/domain-ts/test/conformance-vectors.json`.
- `bun run doctor` passes with 1 warning (embedded PostgreSQL not running yet).
- `bun run check` passes: `cargo check --workspace`, TypeScript typecheck for 12 packages/apps, OpenAPI freshness diff.
- `bun run verify` passes: check + `cargo test --workspace` + Vitest in `packages/domain-ts`, `packages/brand`, `packages/i18n` + build + output scan.
- `bun run build` passes: cargo build, web build (2573 modules, `apps/web/dist` ~766 KiB), marketing Next build, scan of 19 client files for `PLACEHOLDER` and 4 secret values from `.env`.
- `bun run dev --only api,web --no-desktop --no-mobile` starts embedded PostgreSQL (127.0.0.1:54329, data `.data/postgres`), applies migrations, starts the API (8080) and web (5173), waits for health, and stops cleanly with `bun run stop`.
- API smoke test via curl: `/healthz`, `/readyz`, `/v1/meta`, `POST /v1/auth/demo` (demo business `00000000-0000-7000-8000-000000000001`, demo user `...0002`, 12 products, 2 sales), and 26 authenticated GET endpoints returned 200. No `ERROR` lines in `.data/logs/api.log`.
- Fixed during verification: `crates/config` test expected the wrong error key for production defaults (`CORS_ORIGINS` is checked before `PUBLIC_API_URL`); test now covers both and a valid production config.
- Marketing `/app` redirect default changed from `http://localhost:8081` to `NEXT_PUBLIC_APP_URL` -> `PUBLIC_WEB_URL` -> `http://127.0.0.1:5173`.
- Removed the broken `e2e` root script: `tools/e2e.ts` does not exist and no E2E runner is set up.
- Web SPA verified in the browser across 14 routes with Light/Dark/System modes, FR/AR/EN locales, RTL and zero console errors.
- `apps/mobile`: Expo Router app wired to `@managie/*` packages; typecheck passes and `expo export --platform web` builds. Verified in-browser on the exported mobile shell (460 px phone frame): all routes, login/register/demo, Light/Dark/System and FR/AR/EN RTL, native bottom-sheet dialogs/selects with swipe-down dismiss, fixed app bars, safe areas, keyboard-aware scrolling, tab-bar icon pills, and native stack transitions. Only Light/Dark/System appearance modes exist.
- `apps/desktop/src-tauri`: icons generated, updater/CSP config fixed, `cargo check` passes and the debug binary launches on Wayland (`/tmp/desk-wayland2.png` captured via `spectacle`).
- Branding: web shell/auth/loading and mobile login/register/splash render the official `managie.ma` logo files copied from `packages/brand/assets` (horizontal light/dark SVG/PNG, app icon) instead of hand-drawn SVG marks, text tiles or CSS brand badges; verified in light and dark themes.

## Earlier in this rebuild (2026-12-16/17)

- Legacy and pre-rebuild snapshot preserved: tags `legacy-archive`, `rewrite-universal-archive`, `pre-rust-rewrite`; backup bundles in `/home/medrinnn/Projects/`.
- `crates/domain`: integer-centime money, TVA, ledger/CMUP, credit allocation, gapless numbering, identifiers (ICE 15 digits), amount-in-words, CSV guards, Casablanca time, modules, permissions. Property tests in `crates/domain/tests/props.rs`.
- `crates/db`: PostgreSQL migrations (`0001_init.sql`), models, auth, catalog, sales, cash, documents, reports, sync, demo tenant.
- `crates/api`: axum 0.8 API with 57 OpenAPI paths: auth (+ demo, PIN, account deletion), businesses, tax rates, catalog, stock/movements/counts, sales/payments/cash sessions/Z report, documents (+ credit note, PDF, export), reports (+ CSV/JSON export), sync push/pull, audit log, health/readiness/metrics, problem+json errors.
- `packages/web`: React 19 + Vite 8 + TanStack Router/Query SPA with pages for login/register, onboarding, home, POS, products, stock, movements, alerts, sales, documents, reports, settings, audit, categories, suppliers, customers; FR/AR/EN; offline outbox helper; desktop bridge.
- `apps/marketing`: Next.js 16 FR/AR/EN site with nonce CSP in `proxy.ts`, pages, contact API, sitemap, robots.
- `apps/desktop`: Tauri 2 config and Rust commands for ESC/POS printing, cash drawer, runtime config and offline outbox (SQLite via rusqlite). Not compiled yet.
- `config/env.manifest.json` and `config/site.json` created; `tools/{dev,doctor,setup,gen,check,build,verify,reset,stop,lib}.ts` written.
- TypeScript fixes: router generic page helper, `Input` forwardRef, query params without unsupported `limit`, product import response type, POS receipt null check, Vite 8 config without manualChunks, removed desktop typecheck script (no TS sources), added vitest devDependency to test packages.
- DB fix: `businesses.modules` changed from `jsonb` to `text[]` because sqlx decodes `Vec<String>` as TEXT[].
- API fix: utoipa 6 does not infer `Path<T>` parameters; `routes::openapi_doc()` injects missing path parameters from the path template.

## Not verified / not done

- Marketing runtime not re-tested after the rebuild (dev server, `/app` redirect, `/api/contact`, headers).
- Desktop GUI automation is limited (no xdotool/wtype/ydotool); Wayland screenshots work, but native click/type flows and ESC/POS tests still need a manual/virtual-printer check.
- Mobile native Android/iOS binaries not built (no Android SDK/emulator or Xcode toolchain here); web export and typecheck are green, but `expo run:android`/`expo run:ios` and device testing remain.
- Desktop installer/build not produced (`bun run tauri build`); no printer test yet.
- No Rust API integration tests against Postgres yet (unit tests only; API smoke was manual curl).
- No Docker/compose, Dockerfiles, IaC, CI workflows or `.github` directory.
- Playwright E2E runner not implemented.
- Real printers, payment gateways, WhatsApp/SMS/SMTP providers and device push/native share not verified.
- Docs cleanup pending: `ARCHITECTURE.md`, `FINAL_REPORT.md`, `SECURITY_REPORT.md`, `CONTRIBUTING.md` still mention the old pnpm/Expo app and removed Hono Worker.
- Git: rebuild changes not yet committed; `main` not pushed (remote untouched this session).

## Next owner steps

1. Open http://127.0.0.1:5173 after `bun run dev` and exercise every page in FR/AR/EN.
2. Start marketing with `bun run dev --only api,marketing` and check `/fr`, `/ar`, `/en`, `/app` redirect, `/api/contact`.
3. Run `bun run --cwd apps/mobile start` and open the web preview; build Android/iOS with EAS or a local toolchain and test on devices.
4. Run `cargo test` in `apps/desktop/src-tauri`, test ESC/POS with a virtual printer, then `bun run tauri build`.
5. Add API integration tests, infra (Dockerfiles, compose), CI workflows, E2E tests, and the remaining docs.
6. Commit on `main`, push, tag when green.
