# MASTER_PROMPT — ship, deploy, get paid (order of record, 2026-12-18)

This file records the second master prompt for this sprint (lead engineer,
release manager, DevOps engineer and payments integrator). The first ship
sprint prompt and its results are kept in git history and in
`docs/ship/VERIFICATION_REPORT.md`.

## Role and outcomes (all mandatory)
1. **10/10 app:** audited, bug-fixed, native mobile, fast web, branded.
2. **Deployable and deployed-ready:** infra, CI/CD, store metadata,
   environments, backups, monitoring in the repo and tested.
3. **Makes money:** Moroccan billing system + `docs/SHIPPING_GUIDE.md`.

## Rules
- Truthfulness: "works" only after running it; evidence in `docs/ship/evidence/`.
- Every price, limit, deadline, fee, policy or legal fact in the guide carries
  "Verified on 2026-12-18: <URL>" or **UNVERIFIED**.
- Legal, tax and banking points are research, flagged for the owner's
  accountant and lawyer. Never invent packages, APIs, versions, facts.
- Safety: touch only `~/Projects/managiema`; no `sudo` without approval; no
  `curl | sh`; no secrets printed, logged or committed; no real customer data;
  no production payment credentials in tests.
- Git: back up first (`~/Projects/managie.ma-backup-20261218-1918.bundle`),
  merge to `main`, push `main` never force, delete only verified branches.
- Keep `docs/ship/PROGRESS.md` current; mark owner actions `👉 YOU DO THIS`.

## Backend and hosting
- Keep the Rust backend (no rewrite, no new language/framework).
- Easy deploy from GitHub; staging and production; one-command rollback.
- Stateless API; managed Postgres with PITR, pooling, read replicas; object
  storage + CDN; jobs that survive restarts.
- Grow to ~1M users by turning knobs; prove with load test; scale ladder.
- EU regions close to Morocco; flag CNDP / Law 09-08 (form F-118) for the lawyer.
- Recommended stack: `.ma` domain from an ANRT-accredited registrar; Cloudflare
  DNS/CDN/TLS/WAF; static web + marketing on Cloudflare Pages (check
  commercial-use terms, not Vercel Hobby or GitHub Pages); container on EU
  Cloud Run; managed Postgres; R2/S3; authenticated email; Sentry + uptime;
  GitHub Actions staging on merge, production on tag with approval; EAS mobile.
- Cost table at 100 / 1k / 10k / 100k / 1M users.

## Payments (Morocco)
- Research CMI, Payzone, Chari Pay, YouCan Pay, NAPS, cash agencies, Stripe
  availability. Get written quotes; fees are UNVERIFIED without one.
- Billing module: prepaid periods in DH, `PaymentProvider` trait + ManualTransfer,
  mock and hosted-gateway (Payzone/CMI) adapters; Plan, Subscription
  (paid_through, status), gapless immutable BillingInvoice with FR/AR print,
  Payment, Refund, webhooks, reconciliation, entitlements server-side.
- Customer billing page in web app; owner admin screen; grace then read-only
  (never delete data, never block export); reminders T−7, T−1, T+1, T+7; free
  trial and anti-abuse; mobile/desktop do not sell in-app.
- Test matrix: success, declined, 3-D Secure fail, abandoned, duplicate/forged/
  out-of-order webhooks, partial refund, expiry/grace, wrong-amount transfer,
  bank-statement reconciliation — automated with evidence.
- Guide covers entity options, bank account, TVA, invoices, gateway onboarding,
  settlement, refunds/chargebacks, unit economics, and the money path.

## Stores and apps
- Mobile: Expo SDK, New Architecture, Hermes, native only; EAS profiles; release
  builds; Deep links; privacy manifest; store compliance (Apple 3.1.1 / 3.1.3(c),
  Play Payments, Data safety, target API 36, closed testing rule, account
  deletion, demo account); Play internal → closed → production; TestFlight;
  signed APK; desktop MSI/macOS/Linux.
- Web: static on CDN, CSP/headers, caching, PWA, LCP < 2.5 s, staging domain.
- Marketing: static, FR/AR/EN, SEO, Lighthouse ≥ 95, no PLACEHOLDER in output,
  legal scaffolds, real DH pricing, demo link.
- Reviews: native review prompt only after success, no incentive, reply in 48 h.
- Swarm roles: Lead, Mobile, Web, Desktop, Backend/Payments, DevOps/Security,
  QA, Critic, Docs/Guide. This run was done by the lead agent directly (no
  sub-agent worktrees); limits are recorded in `VERIFICATION_REPORT.md`.

## Deliverables
`docs/SHIPPING_GUIDE.md` (14 sections), `docs/LAUNCH_CHECKLIST.md`,
`docs/COSTS.md`, `docs/RUNBOOK.md`, `docs/SCALING.md`, `infra/`,
`.github/workflows/deploy.yml`, `store/`, `docs/ship/VERIFICATION_REPORT.md`,
`docs/ship/FINAL_REPORT.md`, `docs/ship/DECISIONS.md`,
`docs/ship/IMPROVEMENT_BACKLOG.md`, `docs/ship/CRITIC_REVIEW.md`,
`docs/ship/UX_SCORECARD.md`.

## Verification and git end-game
- Clean-clone boot, web/desktop screenshots, mobile emulator/Maestro or honest
  absence, billing matrix, deployment dry-run, day-in-life scenario, load test,
  quality/security gates, CI watched green (or document the missing `gh`/token).
- Everything in `main`; one branch; tag `v1.0.0-rc1` on green `main`; enable
  secret scanning and `main` protection or put the exact commands in the guide.

## Forbidden
Force-push or history rewrite; deleting unverified branches; secrets or `.env`
in git or bundles; floats for money; editing issued invoices; deleting customer
data on expiry; in-app purchase steering; PLACEHOLDER/lorem/sample in
production; modifying the logo; disabling tests/lint/security to go green;
inventing facts; silently dropping features.
