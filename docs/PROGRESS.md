# Progress

Last updated: 2026-12-16.

## Done

- Preserved legacy code in backup bundle `/home/medrinnn/Projects/managiema-backup-20261216.bundle` and tag `legacy-archive`; legacy removed from `main` in `769fc3f`.
- Built strict-TypeScript domain package with integer-centime money, TVA (HT/TTC, configurable rates, non-subject), gapless per-year document numbers, append-only stock ledger with CMUP, FIFO customer credit/payments, amount-in-words, ICE/phone/Moroccan identifiers, permissions matrix, CSV and Casablanca time. 24 domain tests pass.
- Built canonical fixtures package (12 products, 6 low-stock, 4 customers, 4 suppliers, 4 sales, 4 invoices); app and marketing share it.
- Rewrote i18n FR/AR/EN with formatters and new keys; RTL direction set on locale documents.
- Rewrote shared UI primitives and app shell (responsive sidebar, icon menus, command palette, demo banner only in demo mode, real logo assets).
- Rewrote app screens: onboarding, decision home, POS (cart, hold tickets, cash quick amounts, credit, cash session/Z-report, receipt share), stock (products CRUD, CSV import/export, inventory, count, adjustments, categories, suppliers, movements, alerts with WhatsApp order text), sales (journal, receipts, customer credit/payments/statements, invoice list/detail with legal identity and amount in words), reports (period KPIs, 7-day bars, best sellers/categories/cashiers/products, TVA, stock valuation, slow movers, ageing, cash closings, accountant CSV), settings (language/theme, legal identity, TVA, numbering, stock rules, export/delete, outbox notice).
- App now numbers invoices with year reset and gapless local sequence; rows are append-only and there is no invoice edit path.
- Marketing site rewritten with honest content, shared fixtures/domain formatting, no placeholders, dynamic nonce CSP with all scripts nonced, security headers, self-hosted fonts, hidden empty legal/WhatsApp/social values, legal notices page, demo link `/app?demo=1`.
- Removed unused Supabase/TanStack/api-client dependencies from the app; app provider stack is local Zustand + AsyncStorage.
- Added `scripts/check-no-placeholders.mjs`, `scripts/check-secrets.mjs`, updated CI and lefthook (no `|| true` secret scan), added `check:placeholders` and `check:secrets` scripts.
- Verified full `pnpm check`, `pnpm test` (55 tests), `pnpm build`, placeholder scan, secret scan, marketing runtime headers/redirect/contact smoke, Expo Doctor 20/20, and `pnpm audit --audit-level=high` (no high/critical; 5 moderate).

## In progress / next owner steps

- Implement real backend/auth/RLS and sync outbox; see `PRODUCTION_READINESS.md`.
- Add native device tests/EAS builds, camera scanner, PDF output, real payment/WhatsApp providers.
- Fill owner legal/company/tax data and get lawyer/accountant review.
- Configure GitHub protections/secret scanning (`gh` unavailable locally) using commands in `RUNBOOK.md`.

## Decisions

- Local-first app with isolated daily-reset demo tenant (`?demo=1`); no pretend backend.
- Monthly prices only (annual price unknown in legacy).
- Honest drafts instead of `PLACEHOLDER` text; empty facts hidden.
- Marketing pages are dynamically rendered so per-request nonce CSP works; `middleware.ts` migrated to Next 16 `proxy.ts`.
- Legacy notes API kept only as a minimal Worker scaffold; not presented as the shop backend.
