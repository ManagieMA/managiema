# Data inventory

Date: 2026-12-18. Scope: current code on `main` (Rust API + Postgres, web, desktop, mobile, marketing, billing).

## Data processed

| Data | Where | Purpose | Storage / transit | Retention / deletion |
| --- | --- | --- | --- | --- |
| Account: email, name, password hash (argon2id), session and refresh tokens | API + Postgres (`users`, sessions) | Login, session | Postgres (EU region in production), HTTPS | Until account deletion; tokens expire (30 min access, 30 days refresh) |
| Business data: business profile, legal identity fields (ICE, IF, RC, CNSS, patente, RIB, address, logo), TVA rates, products, stock movements, sales, documents (devis, BL, facture, avoir), customers, suppliers, cash sessions, audit log | API + Postgres, tenant tables under RLS | POS, stock, invoicing, credit, cash, reports | Postgres, HTTPS; backups/PITR on managed Postgres in production | Kept while the business exists. Issued invoices are immutable (corrections use credit notes). Not deleted on non-payment (grace then read-only). |
| Billing data: plans, subscription (status, paid_through, trial), billing invoices, payments, refunds, webhook events, billing audit, CSV import rows | API + Postgres (platform tables) | managie.ma subscription billing | Postgres; invoices also printed/shared by the owner | Invoices kept for accounting/legal retention (confirm with accountant). Immutable by trigger. |
| Demo workspace | API demo tenant via `POST /v1/auth/demo` when `DEMO_MODE=true` | Sales demo and onboarding preview | Postgres demo tenant | Resets daily; never mixed with a real business |
| Mobile local data: favourites, prefs, offline outbox/sync helpers | Device AsyncStorage / SQLite (desktop outbox) | Offline use, favourites | Device-local | Until app data is cleared; outbox rows removed after sync |
| Contact request: name, email, message, optional company, locale | `apps/marketing` `/api/contact` | Compose a mailto link for the visitor | Sent over HTTPS/HTTP; zod validated; not persisted | Not stored by the app; in-memory rate-limit counters only |
| Logs and errors: request logs, error traces | API stdout/Cloud Run logs, Sentry (if DSN set) | Debugging, alerting | Provider logging in production | Per provider retention; do not put secrets or passwords in logs |
| Load probe data: synthetic businesses, users, sales | Local database only (`infra/load/load-probe.ts`) | Measure API speed | Local embedded Postgres | Local only |

## Data NOT collected

- Payment card data: cards are handled on the payment gateway's hosted page, never on managie.ma (with the `manual` provider, no card data is collected at all).
- Precise location, contacts, microphone, photos.
- Analytics events, advertising IDs or third-party trackers.
- Push notification tokens (not implemented).
- Bank credentials.

## User controls implemented

- Export reports and data as CSV/JSON; export all via the API.
- Download/print billing invoices (FR/AR/EN).
- Mobile/desktop keep working offline where implemented; desktop outbox queues and syncs.
- Demo tenant isolated and reset daily.
- Admin billing: renew, confirm transfer, refund, adjust (all audited).
- Account deletion endpoint exists in the API; store account-deletion URL must be published by the owner before launch.

## Owner / legal actions

- Fill company legal identity fields with real data before using invoices.
- Publish approved Privacy Policy, Terms and legal notices after Moroccan counsel review (Law 08-09/CNDP, consumer and invoicing rules). Confirm CNDP formalities for hosting data in the EU (form F-118).
- Complete Apple privacy labels and Google Play Data Safety from the final production behaviour.
- Document processor/subprocessor locations (Cloud Run EU, managed Postgres EU, Cloudflare, email provider, Sentry) and update this inventory when you add providers.
- If push notifications, analytics, payments or camera are added: update this inventory and privacy disclosures first.
