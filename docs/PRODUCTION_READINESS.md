# Production readiness

Date: 2026-12-16. Legend: GREEN = verified now; YELLOW = partially ready / needs verification; RED = missing or blocking.

## Verdict

**Not production-ready for a paid multi-tenant cloud launch.** The local-first app is a credible single-device beta candidate after device/visual QA and legal review. Do not market cloud sync, users/roles, PDF/printing, camera scanning, payments or store availability as working.

## Readiness matrix

| Area                                                                                | Status | Evidence / gap                                                                                                                                         | Owner               |
| ----------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Domain logic: centimes, TVA, ledger/CMUP, FIFO credit, identifiers, words, CAS time | GREEN  | 24 domain tests pass; property checks on money/ledger                                                                                                  | Engineer            |
| Canonical fixtures and FR/AR/EN dictionaries                                        | GREEN  | 8 fixture/i18n tests; marketing and app consume same fixtures                                                                                          | Engineer            |
| App typecheck and web export                                                        | GREEN  | `pnpm check`, `pnpm build` pass                                                                                                                        | Engineer            |
| App runtime / visual QA / accessibility                                             | YELLOW | Web export builds; interactive screens not visually tested in a browser or on devices                                                                  | Engineer / QA       |
| Local persistence, export, delete                                                   | YELLOW | AsyncStorage store, export CSV/JSON and delete confirmation implemented; no restore/import and not device-tested                                       | Engineer            |
| Offline sync / outbox                                                               | RED    | Outbox only records queued commands locally; no replay, conflict handling or server                                                                    | Backend             |
| Auth, multi-tenancy, RLS, roles                                                     | RED    | No auth or backend; permissions matrix exists but is unused; local data is single-device                                                               | Backend / Owner     |
| Invoice numbering                                                                   | YELLOW | Local gapless per-year counter with synchronous write and year reset; not concurrency-safe or server-enforced                                          | Backend             |
| Invoice immutability                                                                | YELLOW | No edit path in app/workspace; not enforced by a server or database                                                                                    | Backend             |
| PDF invoices / printing                                                             | RED    | Receipts/invoices shared as text via share sheet/WhatsApp deep link; no PDF or printer driver                                                          | Engineer            |
| Barcode camera scan                                                                 | RED    | POS search is text/barcode typed input; no camera scanner                                                                                              | Engineer            |
| Payments / subscriptions                                                            | RED    | Payment methods recorded manually only; no online gateway or billing                                                                                   | Owner / Backend     |
| WhatsApp / notifications                                                            | YELLOW | WhatsApp click-to-chat/share links produce text; no WhatsApp Business API; expo-notifications is installed but no push registration/sender             | Owner / Backend     |
| Marketing site build and content                                                    | GREEN  | 41 routes built; placeholder scan clean; shared data/formatting                                                                                        | Engineer            |
| Marketing CSP/security headers/runtime                                              | GREEN  | Runtime smoke: nonce CSP matches script tags, HSTS/nosniff/DENY/referrer/permissions/COOP/CORP, 200 `/fr`, 307 `/app`, 200 contact, 403 cross-origin   | Engineer            |
| Marketing style CSP                                                                 | YELLOW | `style-src 'self' 'unsafe-inline'` retained; documented residual risk in ADR 011                                                                       | Engineer            |
| Marketing contact delivery                                                          | YELLOW | Validated, rate-limited in memory, returns `mailto:` — no mail provider, so no message is sent server-side                                             | Owner               |
| Native builds (Android/iOS)                                                         | RED    | No local Android SDK/device or iOS build host; no EAS project/credentials; no store submission                                                         | Mobile / Owner      |
| Expo configuration                                                                  | YELLOW | `expo-doctor` 20/20 passed; Android cleartext off, allowBackup false, minify/shrink on; iOS privacy manifest and deep-link files still missing         | Mobile              |
| Legal / privacy / terms / company identity                                          | RED    | Honest drafts and hidden empty fields; need owner data and Moroccan lawyer review (Law 09-08/CNDP, consumer, invoicing)                                | Owner / Lawyer      |
| Store privacy labels / Data Safety                                                  | RED    | Must derive from real production behavior before submission                                                                                            | Owner               |
| Dependency/security scans                                                           | YELLOW | `pnpm audit --audit-level=high` has no high/critical (5 moderate); lightweight secret scan passes; gitleaks/semgrep/osv-scanner not installed locally  | Engineer / Security |
| CI                                                                                  | YELLOW | Workflow has pinned actions, check/test/build/placeholders/secrets/audit; remote run not verified yet; full SAST/DAST/Lighthouse/Playwright not active | Engineer            |
| GitHub protections                                                                  | RED    | `gh` unavailable locally; commands documented in RUNBOOK                                                                                               | Owner               |
| Observability / crash reporting                                                     | RED    | No Sentry or structured production logging/alerts                                                                                                      | Engineer            |
| Backup of legacy                                                                    | GREEN  | Bundle `/home/medrinnn/Projects/managiema-backup-20261216.bundle` and tag `legacy-archive` verified                                                    | Engineer            |

## Blockers before a paid/cloud launch

1. Real backend with authentication, tenant isolation/RLS, transactional numbering, outbox replay and backup/restore. Owner must choose the provider and auth approach.
2. Real device QA on Android and iOS plus visual QA of app/marketing across FR/AR/EN and light/dark.
3. PDF invoice output and printing path; decide whether barcode camera and payments are in scope for v1.
4. Legal pages, legal identity defaults and tax/invoice rules approved by lawyer and accountant.
5. Observability, full security scanners in CI, GitHub secret scanning/push protection and `main` protection.

## Safe next step

Run a free local web/desktop beta with explicit single-device storage warning, data export reminder, demo tenant for marketing, and no claims of cloud features. Keep Pro/Business billing off until Phase 2 in `LAUNCH_PLAN.md` is complete.
