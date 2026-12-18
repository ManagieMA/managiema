# PROGRESS — ship / deploy / get-paid sprint

Last update: 2026-12-18 (evening, Africa/Casablanca).

## Done
- Backup bundle created and verified: `~/Projects/managie.ma-backup-20261218-1918.bundle`.
- Baseline `bun run check` green (see `evidence/baseline2-check.log`).
- Web research via 6 parallel research agents: payment gateways, legal/tax,
  hosting, stores, domain/messaging, EAS/store assets (facts used in
  `docs/SHIPPING_GUIDE.md` with dates and URLs, UNVERIFIED where needed).
- Billing backend:
  - `crates/billing` (pure logic, HMAC webhooks, providers, 8 unit tests).
  - `crates/db/migrations/0003_billing.sql` (plans seeded essentiel 0 / pro 29900 /
    business 79900; subscriptions, gapless counters, immutable invoices with
    trigger, audit, payments, refunds, webhook events).
  - `crates/db/src/billing.rs` (all SQL functions; static queries for sqlx 0.9).
  - `crates/api/src/routes/billing.rs` + routes in `main.rs` + `entitlement_guard`
    middleware (grace, then read-only `402 subscription_read_only`; reads and
    exports stay allowed).
  - Config + env manifest (54 keys) + `bun run gen` (76 paths, OpenAPI fresh).
  - Bug fixed during testing: a paid period now supersedes the trial in
    `evaluate`; rows created by admin adjust get no trial. Test math corrected
    for prepaid stacking from an active period.
- Billing test matrix: `bun run test:billing` → **70/70 checks pass**
  (`evidence/billing-test.log`).
- Web: `/billing` (customer) and `/admin/billing` (owner) pages, nav link,
  FR/AR/EN strings, CSS; typecheck passes. Web audit: 33 pages, 0 console/page
  errors, screenshots include billing at 1280 and 390 (`evidence/web-audit.*`).
  Screenshot `fr-light-1280-billing.png` was viewed and is correct.
- Mobile: plan status banner on Home (`grace` warning, `read_only` danger) with
  no prices/purchase/links; typecheck passes.
- Infra: `infra/Dockerfile.api`, `infra/scripts/deploy-cloudrun.sh`,
  Cloudflare `_headers`/`_redirects`, `infra/load/load-probe.ts`,
  `infra/README.md`, `.dockerignore`, `.github/workflows/deploy.yml`.
- Load probe: 1,814 requests / 12 s, 0 errors, p95 sale 143 ms, p95 report
  28 ms (`evidence/load-test.json`, `load-test.log`).
- Store: `store/listing-fr.md`, `listing-ar.md`, `listing-en.md`,
  `data-safety.md`.
- Docs: `docs/SHIPPING_GUIDE.md` (14 sections), `docs/LAUNCH_CHECKLIST.md`,
  `docs/COSTS.md`, `docs/RUNBOOK.md`, `docs/SCALING.md`,
  `docs/ship/MASTER_PROMPT.md`, `VERIFICATION_REPORT.md`, `FINAL_REPORT.md`,
  `DECISIONS.md` update.
- Gates (final re-run after the mobile banner): `bun run check` 15/15
  (`evidence/final-check.log`), `bun run build` passed with 0 PLACEHOLDER and 0
  secret leak (`evidence/final-build.log`), `cargo test --workspace` 56 passed /
  0 failed (`evidence/cargo-test.log`), `bun run test:billing` 70/70
  (`evidence/billing-test.log`), `bun tools/api-smoke.ts` 54/54
  (`evidence/api-smoke.log`), `bun tools/e2e-web.ts` 33 pages / 0 errors
  (`evidence/web-audit.log`), mobile typecheck + Android Hermes export passed
  (`evidence/mobile-export.log`).

## Git end-game — done
- Commits on `main` (pushed, no force): `8d6230a` code + docs, `bcca067` git
  state, plus a final docs/evidence commit.
- Tag `v1.0.0-rc1` pushed on `8d6230a` (the code commit); docs/evidence commits
  after the tag add no code changes.
- Only branch: `main`; working tree clean after the final commit.
- CI runs on GitHub Actions could not be watched here (no `gh`, no token).

## Docs cleanup — 2026-12-18
- Deleted stale docs from the old TS/Supabase era and interim sprint notes: old
  `docs/{FINAL_REPORT,LAUNCH_PLAN,MASTER_PROMPT,PRODUCTION_READINESS,PROGRESS,STATE_OF_THE_REPO}.md`,
  `docs/ship/{BASELINE,CLIENT_HANDOVER,CRITIC_REVIEW,HANDOFFS,IMPROVEMENT_BACKLOG,IMPROVEMENT_LOG,LAUNCH_CHECKLIST,UX_SCORECARD}.md`,
  `docs/ship/findings-*.md`.
- Renamed `docs/LEGACY_RULES.md` to `docs/DOMAIN_RULES.md` and updated its
  header to describe current rules (billing included).
- Rewrote `README.md`, `CONTRIBUTING.md`, `SECURITY.md`,
  `docs/{ARCHITECTURE,DATA_INVENTORY,UX_PRINCIPLES}.md` to match the current
  Rust API, billing, mobile and desktop state.

## Next
- Owner steps (guide section 13). Watch the first GitHub Actions run.
- Owner actions remain (see guide section 13): legal entity, bank, gateway quote,
  domain, accounts, real secrets, store accounts, restore drill on the provider.

## Blockers (environment limits, documented honestly)
- No Docker installed: `infra/Dockerfile.api` not built locally (first CI run).
- No `gh` / GitHub token / credentials: CI runs and deploys cannot be watched;
  deploy workflow dry-ran only up to the credential check.
- No real payment gateway sandbox credentials (Payzone/CMI): adapters use the
  documented contract + mock; live sandbox test is an owner step.
- No Android SDK/emulator/Maestro, no macOS/Xcode, no Windows runner.
- No real bank, printer, or production data.

## How to resume
1. Read this file and `docs/ship/MASTER_PROMPT.md`.
2. Start API (repo root, reads `.env`): `./target/debug/managie-api` (needs
   `BILLING_PROVIDER=mock` locally) and web `bun run dev` if needed.
3. Run: `bun run check`, `cargo test --workspace`, `bun run test:billing`,
   `bun tools/api-smoke.ts`, `bun tools/e2e-web.ts`, `bun run build`.
4. Next: push `main`, watch CI on GitHub, then follow the owner checklist.
