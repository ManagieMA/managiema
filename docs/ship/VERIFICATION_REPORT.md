# Verification Report

Date: 2026-12-18. Host: Linux (Wayland). Bun 1.4.5, Cargo 1.100.0.

## Gate results
| Check | Result | Evidence |
|-------|--------|----------|
| `bun run check` (15 steps: cargo check, typechecks, OpenAPI freshness) | Passed, 15 steps | `evidence/final-check-tests.log` |
| `cargo test --workspace` | Passed (exit 0) | `evidence/final-check-tests.log` |
| Desktop `cargo test` | 26 passed, 0 failed | `evidence/final-check-tests.log` |
| `bun run build` (Rust workspace, web, marketing, PLACEHOLDER + secret scan) | Passed; 19 files scanned; 0 placeholders; 0 secret leaks | `evidence/final-build.log` |
| `bun tools/api-smoke.ts` | 54 passed, 0 failed | `evidence/final-smoke-e2e-doctor.log` |
| `bun tools/e2e-web.ts` | 31 pages, 0 console errors, 0 overflow, 0 flow errors | `evidence/web-audit.json`, `evidence/web-audit.log`, `evidence/screens/` |
| `bun run doctor` | All checks passed (3 warnings: ports in use by dev stack) | `evidence/final-smoke-e2e-doctor.log` |
| Mobile `bun run typecheck` | Exit 0 | `evidence/mobile-export.log` (typecheck run separately, exit 0) |
| Mobile `expo export --platform android` | Exit 0, Hermes bundle 7.4 MB | `evidence/mobile-export.log` |
| Marketing production build routes | `/fr`, `/ar`, `/en` 200; `/app` 307 → web `/home?demo=1`; contact GET 200; invalid POST 400; no PLACEHOLDER | `evidence/marketing-check.log` |
| Logo API flow | 204/200/400/204 as designed | `evidence/logo-api-test.log` |
| `bun tools/gen.ts` (OpenAPI + schema) | Generated, 58 paths, check confirms freshness | `evidence/gen-after-date.log` |

## Screenshots
35 PNGs in `evidence/screens/` (31 audited pages plus flow shots): FR light 1280 px across routes, 390 px mobile web, AR home/POS/customers, EN home/POS, dark home/POS/customers/reports, login, 404, flow states.

## Clean-clone boot
- Baseline frozen install and boot were verified before the sprint (`docs/ship/BASELINE.md`). A fresh clone boot of the final commit was not repeated in this run because the only working copy holds the dev stack; CI job `check-test-build` and `api-integration` cover frozen install, migrate and boot on a clean runner. Treat that CI run as the clean-clone proof.

## Not verified (must not be claimed)
- Android APK/AAB, emulator or device run, Maestro tests.
- iOS simulator/TestFlight build.
- Desktop window launch, bundled installers, real ESC/POS printer.
- GitHub Actions execution (no `gh`/token).
- Live payment gateway, WhatsApp Business API, email or push delivery.
- CSV/JSON exports via browser UI, logo upload via browser UI.
- 768 px and 1920 px screenshots.
