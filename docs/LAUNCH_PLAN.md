# Launch plan

## Recommendation

**Not ready for a paid multi-tenant cloud launch.** The local-first app is a solid single-device beta for Moroccan shops once device QA and legal review are done. Cloud sync, authentication, roles, real invoices/PDF, payments and store releases must be finished before charging for Pro/Business as a connected service.

## Phase 0 — owner decisions (blocking)

| Decision                                                                                    | Owner      | Needed for                                |
| ------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------- |
| Legal company identity: legal name, form, capital, ICE, IF, RC, CNSS, patente, RIB, address | Owner      | Settings defaults, invoice legal mentions |
| Real annual prices (or keep monthly-only)                                                   | Owner      | Pricing page                              |
| WhatsApp number, social URLs, public support hours                                          | Owner      | Footer/contact/alerts                     |
| Privacy/Terms/legal notices approved by Moroccan counsel (Law 09-08/CNDP, consumer law)     | Lawyer     | Public marketing + app store              |
| Accountant confirmation of TVA rates/mode and invoice/credit-note sequence                  | Accountant | Invoicing compliance                      |
| Backend provider and auth approach (e.g. managed Postgres with RLS + OIDC)                  | Owner      | Cloud launch                              |
| Payment provider and merchant account                                                       | Owner      | Subscription billing                      |
| Store accounts, bundle id, domain, support email owner                                      | Owner      | iOS/Android/web release                   |

## Phase 1 — launchable local beta (2–3 weeks)

1. Run the app on real Android and iOS devices and fix layout/RTL/offline issues.
2. Visually review every screen in the browser (FR/AR/EN, light/dark) — not yet done.
3. Add native camera barcode scanning, PDF generation/share and printer path; test on hardware.
4. Add automated tests for POS/cart, invoice numbering, stock ledger UI and settings persistence.
5. Fill owner legal identity in onboarding/settings defaults; replace draft legal pages after counsel review.
6. Publish marketing to production with `NEXT_PUBLIC_APP_URL` and verify headers/redirect on the real domain.
7. Back up/export instructions for users; verify data export/delete flows.
8. Run `gitleaks`, `semgrep`, `osv-scanner`, `pnpm audit` and fix findings in CI.

## Phase 2 — cloud beta (6–10 weeks)

1. Build a real business API (products, movements, sales, invoices, customers, cash sessions) with server-side idempotency and transactional gapless invoice counters per business/year.
2. Add authentication (OIDC/PKCE on native, httpOnly session on web) and owner-scoped Postgres RLS; migrate from local-only store; implement outbox replay with conflict handling.
3. Enforce roles/permissions (owner, manager, cashier, accountant) and audit log.
4. Secure storage/encryption decisions, account deletion/export, observability with PII scrubbing.
5. Subscription billing and real WhatsApp/email delivery if offered.
6. Load/security testing and a restore drill.

## Phase 3 — store release

1. EAS production builds, icons/splash check, privacy nutrition labels and Data Safety forms.
2. Associated domains / App Links verification; deep-link tests.
3. Submit to App Store and Google Play with demo account/license notes.
4. Monitor crashes, support inbox and rollback plan.

## Go/no-go checklist

- [x] Typecheck, lint, format, 55 unit tests, builds, placeholder and secret scans pass locally.
- [x] Marketing nonce CSP/headers, demo redirect and contact endpoint smoke-tested at runtime.
- [ ] Real device QA on Android and iOS.
- [ ] Visual/browser QA of app and marketing across locales and themes.
- [ ] Backend/auth/RLS/sync implemented and verified.
- [ ] Legal pages and company identity approved and filled.
- [ ] PDF/camera/printer/payment/WhatsApp integrations verified.
- [ ] GitHub protections and full security tooling enabled.
