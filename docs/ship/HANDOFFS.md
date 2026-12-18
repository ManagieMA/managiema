# Handoffs (sequential roles)

Sub-agents are unavailable in this environment, so each role ran in sequence in this session. Each handoff lists what the next role must know.

## Lead → Mobile
- Reports now accept date-only `YYYY-MM-DD` bounds. Use `todayIsoDate()`/`startOfDayIso()` from `apps/mobile/src/lib/format.ts`.
- Demo tenant login only works when the API has `DEMO_MODE=true`.
- Make mobile native-only; do not rely on web paths.

## Mobile → Web
- Native app now has camera barcode scan, favourites across app restarts, haptic feedback on add/sale/scan.
- New locale keys added: `pos.scan`, `pos.scanHint`, `pos.scanNotFound`, `pos.scanPermission`, `pos.favorites` (FR/AR/EN).
- Mobile could not be run on a device or emulator here; only typecheck and Hermes bundle export were verified.

## Web → Desktop/Backend
- Web audit: 31 pages, 0 console errors, 0 overflows, flows green. Screenshots in `evidence/screens/`.
- Desktop shell (`crates` + `apps/desktop/src-tauri`) tests pass (26), including ESC/POS TCP send test with a local socket. Window and bundled installer were not launched here.

## Backend/Security → QA
- Logo endpoints and date contract covered by `tools/api-smoke.ts` (54 checks).
- `bun run build` scans client output for `PLACEHOLDER` and secret values from `.env`.
- No secrets found in tracked source scan; `.env` remains untracked.

## QA → Release
- All local gates green; evidence filenames listed in `VERIFICATION_REPORT.md`.
- CI workflow is new and unexecuted; watch the first run before tagging a final release.
