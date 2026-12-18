# Final Report

Date: 2026-12-18. Scope: ship sprint on the existing managie.ma monorepo.

## What changed
- **P0 fixes:** report date contract and request loop; customer/payment query columns; tender/change/credit accounting; credit notes in debt, ageing and TVA; demo-mode gate.
- **P1 fixes:** business logo API; overdue-first customers with WhatsApp reminder; close-register expected/difference and Z report; home KPIs and copy; web layout/sticky POS fixes; mobile native-only pass with camera scan, favourites and haptics.
- **Tests/tooling:** `tools/api-smoke.ts` (54 checks), `tools/e2e-web.ts` (31-page Playwright audit + screenshots), `.github/workflows/ci.yml`, new `test:api`, `test:e2e:web`, `test:desktop` scripts.
- **Docs:** full `docs/ship/` pack.

## Verification (run in this sprint)
| Gate | Result |
|------|--------|
| `bun run check` | Passed, 15/15 steps |
| `cargo test --workspace` | Exit 0 |
| Desktop tests | 26/26 passed |
| `bun run build` | Passed; 0 placeholders, 0 secret leaks |
| API smoke | 54/54 passed |
| Web audit | 31 pages, 0 console errors, 0 overflows, 31 screenshots |
| Marketing routes | FR/AR/EN 200; `/app` redirect; contact 400 on invalid; no PLACEHOLDER |
| Mobile | Typecheck exit 0; Android Hermes bundle exported |
| Doctor | Passed |

## Verified vs not verified
| Item | Verified? |
|------|-----------|
| Web UI, flows and reports (FR/AR/EN, light/dark, 390/1280 px) | Yes, by Playwright + screenshot review |
| API business flows and logo upload | Yes, by integration smoke |
| Mobile native build and behaviour on device | No — only typecheck and bundle export |
| iOS build/TestFlight | No — needs macOS + Apple credentials; CI job added |
| Desktop window and installers | No — shell tests only |
| CI execution | No — workflow added, no `gh`/token |
| CSV/JSON export UI, 768/1920 px screens | No |
| Real printer, gateway, WhatsApp API, email, push | No |

## Improvement metrics
See `IMPROVEMENT_LOG.md`. Measured after-fix: exact-cash sale 2 taps / 474 ms to receipt; reminder 2 taps with valid `wa.me` link; close register expected 246,00 / écart 0,00; Home 5 KPIs, 2 summary requests in 2 s, no loop; API 54/54; web audit 0 errors. Pre-fix values were observed, not timed.

## Remaining issues
- P2: POS sticky pay bar overlaps invoice row until scroll; hardcoded French dialog close aria-label; subtle table scroll on narrow widths.
- Open verification: mobile device run, desktop launch/installers, CI first run, export UI checks, 768/1920 captures.
- Roadmap (Tier C): offline PDF on mobile, gateway/e-invoicing, push/email/WhatsApp API delivery, desktop auto-update signing, full screen-reader audit.

## Build locations
- API binary: `target/debug/managie-api` (or `cargo run -p managie-api`).
- Web static build: `apps/web/dist`.
- Marketing build: `apps/marketing/.next`.
- Mobile bundle: `apps/mobile/dist` (`expo export --platform android`).
- Desktop binary (debug): `apps/desktop/src-tauri/target/debug/managie-desktop`.

## How to run
```
bun install --frozen-lockfile
bun run doctor --launch
bun run dev --only api,web        # API :8080, web :5173
bun run test:api                  # with API running
bun run test:e2e:web              # with API and web running
bun run test:desktop
bun run build
```

## What you must provide or decide
- Production `.env` values and an Expo token; Apple Developer and Google Play accounts; signing certificates for desktop.
- Decision on production `DEMO_MODE` (must be `false` for public launch).
- A machine or CI runner with GitHub auth to execute and watch CI, and with Android SDK/emulator for device tests.
- Legal/accounting validation of invoice fields and TVA defaults.

## Git end state
See `docs/ship/GIT_END_STATE.md` (written after commit, push and tag).
