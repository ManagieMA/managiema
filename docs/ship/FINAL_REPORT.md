# FINAL REPORT — managie.ma ship / deploy / get-paid sprint (2026-12-18)

## 1. What was fixed, added, improved, removed

### Added (billing and money)
- **`managie-billing` crate** (`crates/billing`): TVA-exact HT/TVA/TTC totals
  from TTC in integer centimes, month addition, paid-through extension,
  entitlement evaluation (trial → active → grace → read-only), payment status
  rules, HMAC-SHA256 webhook signing and verification (constant-time, ±300 s),
  `PaymentProvider` trait with `ManualProvider`, `MockGatewayProvider`,
  `HostedGatewayProvider` (Payzone/CMI contract).
- **Billing schema** (`crates/db/migrations/0003_billing.sql`): plans seeded
  from the owner prices (Essentiel 0, Pro 299,00 DH, Business 799,00 DH, 1
  month), subscriptions, gapless invoice and payment counters, invoices with an
  immutability trigger (UPDATE/DELETE refused), audit table, payments, refunds,
  webhook events with provider+event unique key.
- **Billing API**: customer endpoints (`/v1/billing/plans`, `subscription`,
  `checkout`, `invoices`, print FR/AR/EN with seller identity and amount in
  words, `payments`, `refunds`), mock hosted page, signed webhook endpoint,
  admin endpoints (`/v1/admin/billing/overview`, `payments`, confirm, refund,
  subscription adjust, transfers CSV import, accountant CSV export, plan
  update, config) guarded by `PLATFORM_ADMIN_EMAILS`.
- **Entitlement guard middleware**: after expiry, 7-day grace with full access,
  then read-only: mutating `/v1/*` calls return `402 subscription_read_only`;
  GET, exports, billing, admin, auth, account and businesses stay open. Data
  is never deleted and export is never blocked.
- **Web**: `/billing` customer page (plan, status, paid-through, plan picker,
  transfer/cash/card method, bank details, payment reference, invoices with
  print, payments) and `/admin/billing` owner screen (revenue, pending
  transfers to confirm, payments with filters, refunds, monthly revenue,
  reminders with WhatsApp links, CSV statement import, manual adjustment,
  accountant export). Nav, CSS, FR/AR/EN strings.
- **Mobile**: plan status banner on Home (grace warning, read-only message), no
  prices, no purchase buttons, no steering links.
- **Infra**: `infra/Dockerfile.api` (multi-stage, non-root, port 8080),
  `infra/scripts/deploy-cloudrun.sh`, Cloudflare Pages `_headers`/`_redirects`,
  `infra/load/load-probe.ts`, `infra/README.md`, `.dockerignore`,
  `.github/workflows/deploy.yml` (staging on merge, production on tag with
  manual approval environment, smoke tests, missing-secret handling).
- **Store**: listing texts FR/AR/EN, Data safety / review notes / asset
  checklist (`store/`).
- **Docs**: `docs/SHIPPING_GUIDE.md` (14 sections, beginner-proof, dated
  verified facts with UNVERIFIED markers and `👉 YOU DO THIS` steps),
  `LAUNCH_CHECKLIST.md`, `COSTS.md`, `RUNBOOK.md`, `SCALING.md`,
  `docs/ship/MASTER_PROMPT.md`, this report, updated `VERIFICATION_REPORT.md`
  and `DECISIONS.md`.
- **Tests**: `tools/billing-test.ts` (70 checks) and `bun run test:billing`.

### Fixed
- **P1 (billing logic):** a paid period could be masked by a trial end date,
  leaving an expired paid shop in "trialing" (write access) instead of grace /
  read-only. `evaluate` now ignores the trial once `paid_through` exists; rows
  created by admin adjust no longer get a same-day trial end. Regression unit
  test added (`paid_period_supersedes_trial`).
- **P2 (OpenAPI):** `/v1/admin/billing/payments` query parameter was generated
  as a path parameter; fixed with `#[into_params(parameter_in = Query)]` and
  regenerated the client schema.

### Improved
- Error handling: build and checks stay green; web audit grew from 31 to 33
  pages with the new billing page (including 390 px) and 0 errors.
- Load probe measures real API routes including billing subscription.

### Removed
- Nothing was removed. No feature was dropped.

### Swarm status
The parallel sub-agent worktree swarm was not used in this run; the lead agent
did the work directly. Fixed bugs are listed in
`docs/ship/evidence/BUGS_FOUND_AND_FIXED.md`.

## 2. Verified vs not verified

| Area | Verified (ran it) | Not verified (owner or CI must run) |
| --- | --- | --- |
| Backend tests | `cargo test --workspace` green; billing 8 unit tests | — |
| Billing matrix | 70/70 checks against local API with mock gateway (`billing-test.log`) | Real Payzone/CMI sandbox, real bank transfer settlement, real card/3DS/refund |
| Web | Build, typecheck, 33-page audit 0 errors, billing screenshot viewed | Lighthouse mobile score, ZAP scan, 4G LCP measure |
| Mobile | Typecheck and Android Hermes export passed after the banner change (`evidence/mobile-export.log`) | Device/emulator run, Maestro flows, release build, EAS login, cold start, iOS |
| Desktop | Earlier sprint tests | Real binary launch/printing in this environment (no display) |
| Infra | Local API boot applies migration `0003`; load probe 1,814 req/0 err | Docker image build, Cloud Run deploy, Cloudflare Pages deploy, CI run, restore drill on real provider |
| Stores | Listing texts and compliance notes written from current guidelines | Actual uploads, review, TestFlight, Play testing tracks |
| Security | Tenant isolation, forged webhook, admin 403, secret scan in build | gitleaks/trivy/npm audit execution, hostile-input retest |

No iOS, real gateway, real bank or real printer was verified.

## 3. Known issues (honest)
- **P1 (product risk):** card gateway adapter is contract-based, not tested
  against a live Payzone or CMI sandbox. Launch with `manual` (transfer/cash);
  do not enable cards until the sandbox matrix passes.
- **P1 (deployment):** CI and deploy workflows have never run on GitHub (no
  `gh`, no token, no cloud credentials). Watch the first run and fix any
  environment issue.
- **P2:** restore drill, Lighthouse, ZAP and dependency/container scans were not
  run here. They are in the launch checklist.
- **P2:** billing AR/EN and dark-mode screens were captured for the existing
  routes but not visually reviewed for the new pages.
- **P2:** load numbers are from one local machine; re-measure on staging.
- **P3:** `tools/api-smoke.ts` creates businesses which now start a trial
  subscription; this passed locally.

## 4. Where everything is deployed / how to deploy
Nothing is deployed to the public internet yet (no cloud accounts or domain
access in this environment). Deployment is one tag away:
- API: Cloud Run via `.github/workflows/deploy.yml` + `infra/scripts/deploy-cloudrun.sh` (staging auto on `main`, production on tag with approval).
- Database: managed Postgres in EU, `DATABASE_URL` secret; migrations at boot.
- Web and marketing: Cloudflare Pages projects with `infra/cloudflare/*` headers.
- Mobile: EAS `production` profile, Play / App Store Connect.
- Billing: `BILLING_PROVIDER=manual` first; card later after sandbox.
All steps are in `docs/SHIPPING_GUIDE.md`.

## 5. Owner's to-do list (ordered by lead time, blocking first)
1. **Now:** choose legal form with accountant; start creation; request bank account checklist. 👉
2. **Now:** buy `managie.ma` at an accredited registrar; documents may be requested. 👉
3. **Week 1:** create accounts (GitHub org, Cloudflare, Google Cloud, database, Sentry, uptime, Expo, Apple, Play) with 2FA. 👉
4. **Week 1–2:** request written gateway quotes (Payzone, CMI via bank, Chari Pay) and sandbox credentials. 👉
5. **Week 2:** set real secrets (`DATABASE_URL`, `SELLER_*`, `BILLING_BANK_*`, `PLATFORM_ADMIN_EMAILS`, webhook secret); deploy staging, run smoke test; deploy production; test rollback and restore. 👉
6. **Week 2:** fill `config/site.json`; lawyer validates CGV/privacy/mentions/refunds; publish legal pages and `security.txt`. 👉
7. **Week 2–3:** build store binaries with EAS; capture screenshots FR/AR/EN; submit Play and App Store with demo access. 👉
8. **Week 3:** real 1-transfer test on production; enable card gateway only after sandbox matrix. 👉
9. **Week 3–4:** pilot 3–5 shops; set up uptime/Sentry/budget alerts; launch. 👉
10. **Monthly:** backup restore check, accountant CSV, TVA, dependency updates.

## 6. Git end-state
- Branch: `main` only; working tree clean after the final docs/evidence commit.
- Commits: `8d6230a` (billing, deploy, docs), `bcca067` (git state), plus a final
  docs/evidence commit with the last gate logs.
- Tag: `v1.0.0-rc1` pushed on `8d6230a` (all code; later commits are docs and
  evidence only).
- Push: `git push origin main` without force; tag pushed.
- Final gates all green on 2026-12-18: `bun run check` 15/15, `bun run build`
  clean, `cargo test --workspace` 56 passed / 0 failed, billing 70/70, API smoke
  54/54, web audit 33 pages / 0 errors, mobile typecheck + Android export.
- CI runs could not be watched (no `gh`/token). The exact commands to enable
  secret scanning and branch protection are in the guide (section 12).
