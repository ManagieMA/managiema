# VERIFICATION REPORT — 2026-12-18

Every line says how it was tested, the result, and the evidence path. No
evidence, not done. Items that could not be run in this environment are listed
as NOT VERIFIED with what the owner must do.

## Quality gates
| Check | Command | Result | Evidence |
| --- | --- | --- | --- |
| Workspace check (15 steps: cargo check, typechecks, OpenAPI freshness) | `bun run check` | PASS 15/15 | `evidence/final-check.log` |
| Rust tests | `cargo test --workspace` | PASS 56 passed, 0 failed (incl. 8 billing unit tests) | `evidence/cargo-test.log` |
| Billing test | `cargo test -p managie-billing` | PASS 8/8 | console 2026-12-18 |
| Production build + PLACEHOLDER and secret scan | `bun run build` | PASS (19 files scanned, 0 leaks, 840 KiB web) | `evidence/final-build.log` |
| OpenAPI generation | `bun run gen` | PASS (76 paths, schema.d.ts, ENV_REFERENCE) | `evidence/gen-billing.log` |

## Billing (API running with `BILLING_PROVIDER=mock`, local database)
| Feature | How tested | Result |
| --- | --- | --- |
| Trial, plans, prices, non-admin 403, admin config | `bun run test:billing` | PASS |
| Card checkout, invoice HT/TVA/TTC, gapless number, idempotency, mock page, FR/AR print, cross-tenant 404 | same | PASS |
| Forged/missing/stale/tampered webhooks (401), wrong amount, unknown reference | same | PASS |
| Payment success, duplicate idempotent, out-of-order and late failed ignored | same | PASS |
| Declined, 3-D Secure failure, abandoned checkout | same | PASS |
| Partial refund webhook, full refund admin, over-refund 400 | same | PASS |
| Bank transfer, CSV import (wrong amount / unknown flagged, exact confirmed), admin confirm idempotent | same | PASS |
| Free plan without payment row | same | PASS |
| Grace writes allowed; read-only 402 on writes; reads and CSV export allowed; renewal restores writes | same | PASS |
| Reminder buckets T−7 / T+1 / T+7; admin overview; accountant CSV; plan update; audit | same | PASS |
| Issued invoice immutable (UPDATE and DELETE refused by trigger) | same (pg, transactions rolled back) | PASS |
| **Total** | **70 checks** | **70 passed, 0 failed** — `evidence/billing-test.log` |

Not verified for billing: real Payzone/CMI sandbox (no credentials); real bank
transfer settlement; real mobile wallet; real CashPlus/Wafacash API. The
`HostedGatewayProvider` contract must be checked against gateway docs/credentials
before enabling cards (guide section 9.2).

## Web app
| Check | How tested | Result |
| --- | --- | --- |
| Page audit + screenshots | `bun tools/e2e-web.ts` (Playwright, API + web running) | 33 pages checked, 0 console/page errors, 0 overflow (`evidence/web-audit.json`, `web-audit.log`, `evidence/screens/`) |
| Billing page visual | Viewed `evidence/screens/fr-light-1280-billing.png` | Correct FR light layout, plans 0 / 299 DH / 799 DH, payment methods, bank block, empty invoices/payments |
| Billing page mobile width | Screenshot `fr-light-390-billing-390.png` captured, 0 overflow | Captured; not visually reviewed in detail |
| Arabic RTL / English / dark | Existing audit routes cover AR/EN home/pos/customers; billing AR/EN not visually reviewed | Partially verified |
| Typecheck | `bun run check` | PASS |

Not verified: Lighthouse score (Lighthouse CLI not run in this environment),
ZAP baseline scan, real 4G LCP measurement.

## Mobile
| Check | How tested | Result |
| --- | --- | --- |
| Typecheck | `bun run typecheck` (apps/mobile) | PASS (2026-12-18, after banner change) |
| Android Hermes export | `bunx expo export --platform android --output-dir dist` | PASS, exported (2026-12-18, after banner change; `evidence/mobile-export.log`) |
| Plan status banner | Code review + typecheck + export | Added (grace warning, read-only danger); NOT run on a device/emulator because no Android SDK/emulator/device exists here |
| Store builds, Maestro, release build, cold start | — | NOT VERIFIED: no EAS login, no emulator, no device, no macOS/Xcode |

## Desktop
| Check | Result |
| --- | --- |
| Tauri unit tests (26) | PASS in earlier sprint; not re-run after this sprint (no desktop files changed) |
| Real binary / printing / network kill | NOT VERIFIED in this environment (no Xvfb/display; documented) |

## Infrastructure and deployment dry-run
| Check | Result |
| --- | --- |
| `.github/workflows/deploy.yml` logic | Dry-run review: staging skips cleanly without secrets; production fails loudly without secrets; image build needs Docker on the runner only. NOT executed in GitHub Actions (no `gh`, no token, no remote credentials). |
| `infra/Dockerfile.api` build | NOT VERIFIED: Docker not installed in this environment. |
| Cloudflare `_headers` / `_redirects` | Files written; NOT deployed (no Cloudflare account). |
| Cloud Run deploy script | Syntax reviewed; NOT executed (no GCP project). |
| Migration boot | Verified locally: `0003_billing.sql` applied by the API on start; local API healthy. |
| Rollback / restore drill | Documented in guide/RUNBOOK; NOT executed on a real managed database. |

## Load test
`bun infra/load/load-probe.ts` (Bun workers; k6 is not installed): 8 workers,
12 s, 1,814 requests, 0 errors, p50/p95/p99: sales 112.7/142.9/204.4 ms,
report summary 17.0/27.9/36.5 ms, products 8.2/12.0/16.6 ms, billing
subscription 8.7/12.4/16.6 ms. `evidence/load-test.json`.
Limits: local single machine, embedded Postgres, synthetic businesses. k6
realistic scenario still to run on staging.

## API smoke
`bun tools/api-smoke.ts` (API running locally): **54 checks passed, 0 failed**
(2026-12-18, `evidence/api-smoke.log`). Covers register, legal identity,
products, customers, cash session, sale with change, credit sale, credit note,
ageing, permissions and tenant isolation.

## Day-in-the-life scenario
The API smoke (54 checks) and the billing test (70 checks) cover the backend
flows separately; a single automated cross-app scenario (mobile offline sale →
web facture → desktop print → accountant export totals identical) was NOT run
because mobile/desktop devices are unavailable here. A single automated cross-app scenario (mobile offline
sale → web facture → desktop print → accountant export totals identical) was
NOT run because mobile/desktop devices are unavailable here.

## Security
| Item | Result |
| --- | --- |
| Tenant isolation | Tested in smoke + billing test (cross-tenant invoice 404, product/customer isolation) |
| Forged webhook rejected | PASS (see billing matrix) |
| Admin endpoints require `PLATFORM_ADMIN_EMAILS` | PASS (403 for customer, tested) |
| Secret scan of build output | PASS (`bun run build`, 5 secret values checked) |
| Dependency/container scans (gitleaks, trivy, npm audit) | NOT VERIFIED here (tools/network access not run); CI runs the existing checks |
| Hostile-input pass | Existing sprint baseline; not repeated exhaustively |

## Clean-clone boot
The repo was built and tested in place, not from a fresh clone in this sprint.
Frozen-lockfile install and one-command dev start were verified in the previous
ship sprint. Re-run `bun install --frozen-lockfile && bun run dev` on a fresh
clone before launch.

## Environment limitations (honest list)
No Docker, no Android SDK/emulator/adb/Maestro, no macOS/Xcode/Apple account,
no Windows runner, no Xvfb, no `gh`/GitHub token, no real gateway credentials,
no real bank, no real printer, no k6, no Lighthouse/ZAP/gitleaks verification.
Each item has an owner step in `docs/SHIPPING_GUIDE.md`.
