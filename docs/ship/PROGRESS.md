# Ship Progress

Updated: 2026-12-18 (end of sprint run).

## Done
- Baseline committed as `571b177` on `main`; backup bundle verified before changes.
- P0/P1 fixes on API, DB, web, mobile, shared packages (see `evidence/BUGS_FOUND_AND_FIXED.md`).
- Reports date contract: date-only `YYYY-MM-DD` bounds mapped to Casablanca midnight on the server; fixes broken dashboard/report ranges and the React Query refetch loop.
- Business logo API: GET 204/200, PUT validates PNG/JPEG magic bytes and 1 MiB limit, DELETE 204.
- Web visual/copy fixes: 5-column KPI grid, sticky POS pay bar, mobile 2-column KPI grid, table wrapping, restock copy, "Mixte" payment label in FR/AR/EN.
- Playwright audit `tools/e2e-web.ts`: 31 pages, 0 console errors, 0 overflows, 31 screenshots, functional flows (sale, reminder, close register, KPIs).
- API smoke `tools/api-smoke.ts`: 54 checks passed.
- Mobile native-only: removed web platform/scripts/deps, removed web code paths; added camera barcode scan (`expo-camera`), favourites, haptic feedback (`expo-haptics`); Android Hermes export passes.
- CI workflow `.github/workflows/ci.yml` created: check/tests/build, API smoke, web e2e, desktop matrix (Linux/macOS/Windows), Android bundle, iOS simulator job.
- Marketing routes verified against a production build: `/fr`, `/ar`, `/en` 200, `/app` 307, contact GET 200, contact POST 400 on invalid input, no `PLACEHOLDER`.
- Gates green: `bun run check` 15/15, `cargo test --workspace`, desktop tests 26/26, `bun run build` with placeholder/secret scan, `bun run doctor`.
- Ship docs written in `docs/ship/`.

## In progress
- Nothing mid-flight at the end of this run.

## Next
- Run the new GitHub Actions workflow on a machine with GitHub auth and confirm green.
- Build/sign mobile apps with `eas build` (needs Expo token, Apple and Google accounts).
- Run `bunx tauri build` (bundled installers) on each OS and test the desktop window with a real display and printer.

## Blockers
- iOS build/TestFlight cannot run on Linux. Use the macOS CI job and `eas build`.
- No Android SDK/emulator, `adb` or Maestro on this machine: no APK/AAB or emulator UI test was run.
- No `gh` CLI or GitHub token: pushing `main` cannot be followed by watching CI status.
- No real thermal printer, payment gateway, WhatsApp Business API, email or push provider: those paths are covered by unit tests/mocks only.

## Resume
- Start stack: `bun run dev --only api,web`.
- Run gates: `bun run check`, `cargo test --workspace`, `bun run test:desktop`, `bun run build`, `bun run test:api`, `bun run test:e2e:web`, `bun run doctor`.
- Evidence: `docs/ship/evidence/`.
