# Final report

Date: 2026-12-16. Branch: `main`. Delivery scope: local-first shop app, marketing site, shared domain, quality gates and handover docs.

## What changed

- Added `@managie/domain` (integer-centime money, TVA HT/TTC and configurable rates, append-only stock ledger with CMUP, FIFO credit, gapless per-year invoice numbers, identifiers, amount-in-words, CSV, Casablanca time, permissions) with 24 tests.
- Added `@managie/fixtures` with one canonical demo dataset (12 products, 6 low-stock, 4 customers, 4 suppliers, 4 sales, 4 invoices) shared by app and marketing.
- Rewrote the Expo app as a local-first workspace: onboarding, decision home, POS (cart, held tickets, credit, cash quick amounts, cash session/Z-report, receipt share), stock (product CRUD, CSV import/export, inventory, counts, adjustments, movements, alerts), sales/credit/invoices, reports, settings, isolated daily-reset demo tenant (`?demo=1`).
- Fixed local invoice numbering to use a per-year gapless sequence (`PREFIX-YYYY-NNNN`) with year reset; issued invoice rows have no edit path.
- Rewrote the marketing site to use shared fixtures/domain formatting, honest copy, no placeholder facts, hidden empty fields, self-hosted fonts, `/app` demo redirect, legal notices page, and dynamic nonce CSP via Next 16 `proxy.ts`. Runtime verified: nonce matches 15 script tags, HSTS/nosniff/DENY/referrer/permissions/COOP/CORP, 200 `/fr`, 307 `/app`, 200 same-origin contact, 403 cross-origin contact.
- Removed unused Supabase/TanStack/api-client dependencies from the app; added Android `allowBackup: false`, cleartext off, release minify/shrink; aligned Expo SDK 58 patch versions.
- Added placeholder/secret scans, CI and lefthook updates, and all requested delivery docs.

## Verified locally

| Check                                                                                                         | Result                                                                                           |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `pnpm check` (Prettier, type-aware ESLint, strict `tsc --noEmit` in 11 packages, brand CSS sync, API dry-run) | PASS                                                                                             |
| `pnpm test`                                                                                                   | PASS: 5 files, 55 tests                                                                          |
| `pnpm build` (Next 41 routes + Expo web export + API dry-run)                                                 | PASS                                                                                             |
| `pnpm check:placeholders`                                                                                     | PASS                                                                                             |
| `pnpm check:secrets`                                                                                          | PASS (lightweight pattern scan)                                                                  |
| `expo-doctor` on app                                                                                          | PASS: 20/20                                                                                      |
| `pnpm audit --audit-level=high`                                                                               | No high/critical; 5 moderate advisories remain                                                   |
| Marketing runtime smoke (`next start` on 127.0.0.1)                                                           | PASS for headers, nonce script tags, `/app` redirect, contact same/cross-origin                  |
| Legacy backup bundle and tag                                                                                  | Present; bundle lists `main`, `main-clean`, `rewrite/universal`, `ship/main` and old remote refs |

## Not verified / not built

- No browser visual review, click-through, screen-reader or real-device QA of the app screens; UI is not claimed to look or behave correctly beyond typecheck/build.
- No iOS/Android native build or device run; no EAS project, store metadata, privacy manifest or App Links/asset links.
- No real backend, authentication, multi-tenancy, Postgres RLS, cloud sync or outbox replay. Outbox entries are local records only.
- `apps/api` is still the legacy notes/session/health Worker scaffold with a placeholder D1 id and static-bearer/local-preview identity; not the shop API.
- No PDF invoice generation, printer integration, camera barcode scanner, push notification sender, online payments/subscriptions, or WhatsApp Business API (only OS share/click-to-chat text).
- No `gh` locally, so GitHub secret scanning/push protection, branch protection and remote CI run status were not verified/enabled. Commands are in `docs/RUNBOOK.md`. `gitleaks`, `semgrep`, `osv-scanner` were not installed locally.
- No Lighthouse/Playwright performance or end-to-end runs; no production observability/crash reporting.

## Residual risks and blockers

See `docs/PRODUCTION_READINESS.md` and `docs/SECURITY_REPORT.md`. Highest priorities:

1. **Cloud readiness:** auth, owner-scoped backend/RLS, transactional numbering, idempotent outbox replay, backup/restore. App data is currently unencrypted single-device storage.
2. **Device/store readiness:** native builds, device QA, iOS privacy manifest, deep links, PDF/printing, camera/payment/notification scope.
3. **Security operations:** enable GitHub protections and full scanners; triage 5 moderate advisories; tighten `style-src` CSP; add headers/CSP for the app web host.
4. **Legal/compliance:** approved legal pages and real company identity; CNDP/Law 09-08 and consumer review; store privacy declarations.

## Owner / accountant / lawyer items

- **Owner:** legal identity (legal name/form/capital/ICE/IF/RC/CNSS/patente/RIB/address), annual pricing decision, WhatsApp number, social URLs, support hours, backend/auth provider, payment provider, store accounts and domain/email ownership.
- **Accountant:** confirm TVA rates/mode and invoice/credit-note numbering compliance, invoice legal mentions and retention rules.
- **Lawyer:** approve Privacy Policy, Terms, legal notices and consent/retention wording under Moroccan law; review B2B claims and cancellation terms.
- **Engineering/QA next:** implement Phase 2 in `docs/LAUNCH_PLAN.md`, run Android/iOS QA, full scanner suite in CI, and visual/RTL/accessibility review.

## Git end-state proof

Verified on 2026-12-16 after push and branch cleanup:

- `git ls-remote --heads origin` printed only: `3dde53a5ca2796f2f9edc5aa3975b4008e576ba5 refs/heads/main`.
- `git ls-remote --tags origin` printed only `legacy-archive` (annotated tag object `0552696f…` pointing to `2b9296f`).
- `git branch -a` shows only local `main` plus `remotes/origin/HEAD -> origin/main` and `remotes/origin/main`.
- `git status --short --branch` shows `## main...origin/main` (clean, not ahead/behind) before this report commit.
- Code commit: `8f35fc4` (`feat: unify app and marketing on shared domain and harden release checks`). Branch-history integration tip: `3dde53a`.
- Verified ancestors of `main`: `main-clean` (`274f256`), `ship/main` (`cb1d30e`), and all 9 Dependabot branch commits (`4b949f8`, `61fcd3f`, `1c26c14`, `8910be7`, `4fb7658`, `9670bba`, `e79b0dd`, `edd7eb8`, `4155746`) integrated through merge commits so no commit was lost when their branches were deleted.
- Exception: local branch `rewrite/universal` (`03ad7f2`) is **not** an ancestor of `main`. Its history contains a 159 MB `node_modules/@cloudflare/workerd-linux-64/bin/workerd` blob added in `f8e4528`; merging it would make the push exceed GitHub's 100 MB file limit. Its unique changes were reviewed and superseded by the current `main` rewrite. The commits are preserved in the backup bundle (`git bundle list-heads` lists `03ad7f2 refs/heads/rewrite/universal`) and in the local annotated tag `rewrite-universal-archive`. The branch itself was deleted; the tag was not pushed because it references the oversized blob. No history was rewritten; no force-push was used.
- Backup bundle: `/home/medrinnn/Projects/managiema-backup-20261216.bundle`.
- Not tagged `v0.1.0`: the repository checks are green, but production readiness is not green (cloud backend/auth/device QA/legal blockers), so a release tag would overstate readiness. A local archive tag `rewrite-universal-archive` exists; remote tags contain only `legacy-archive`.
