# Data inventory

Date: 2026-12-16. Scope: current code on `main` (local-first app, marketing site, notes API scaffold). No analytics SDK, tracker, ad identifier or third-party auth SDK is present.

## Data processed

| Data                                                                                                                                                                                                                                                                      | Where                                | Purpose                                        | Storage / transit                                                                                                                | Retention / deletion                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Business workspace: business name/type, legal identity fields (optional ICE, IF, RC, CNSS, patente, RIB, address), TVA rates/mode, numbering, stock rules, products, stock movements, sales, invoices, customers, suppliers, cash sessions, held tickets, outbox commands | `apps/app` Zustand workspace         | POS, stock, invoicing, credit, cash, reports   | Device-local AsyncStorage/localStorage under `managie.business.v2`; unencrypted; no network sync                                 | Until user deletes local data in Settings or clears app/browser storage. Export JSON/CSV is user-initiated. Outbox not sent anywhere. |
| Demo workspace: seeded products, customers, suppliers, sales, invoices, movements, demo identity                                                                                                                                                                          | `apps/app` demo tenant via `?demo=1` | Sales demo and onboarding preview              | Device-local AsyncStorage/localStorage under `managie.demo.v2`; resets each Africa/Casablanca day                                | Automatic daily reset or local storage clear. Never mixed with business key.                                                          |
| UI preferences: locale, theme                                                                                                                                                                                                                                             | `apps/app` local state/storage       | Localization and appearance                    | Device-local                                                                                                                     | Until storage clear/reset.                                                                                                            |
| Contact request: name, email, message, optional company (honeypot), locale                                                                                                                                                                                                | `apps/marketing` `/api/contact`      | Compose a mailto link for the visitor          | Sent over HTTPS/HTTP to Next route; zod validated; not persisted; returned as `mailto:` payload; user sends from own mail client | Not stored by app; in-memory rate-limit counters only.                                                                                |
| Legacy notes API: id, owner subject, content, timestamps, idempotency key                                                                                                                                                                                                 | `apps/api` Hono Worker + D1          | Preserved legacy contract (unused by shop app) | D1 table `notes` when configured; local-preview/in-memory rates; private no-store JSON                                           | Until deleted via API; scaffold not deployed by this pass.                                                                            |
| API session identity (`sub`, optional name/email)                                                                                                                                                                                                                         | `apps/api` `/api/session`            | Identify notes owner                           | Loopback local-preview or static bearer token (`API_BEARER_TOKEN` env secret); not stored in repo                                | N/A (env/loopback only).                                                                                                              |
| Technical logs/errors                                                                                                                                                                                                                                                     | Local dev/server logs                | Debugging                                      | No PII-aware logging implemented; avoid putting personal data in logs                                                            | Platform defaults; no central retention configured.                                                                                   |

## Data NOT collected

- Passwords or auth credentials (no auth yet).
- Payment card data or bank credentials (no payment integration).
- Precise location, contacts, camera images or microphone (camera scanner not implemented).
- Push notification tokens (expo-notifications is installed/configured, but no registration or sending exists).
- Analytics events, advertising IDs or crash reports.
- Supabase data: app dependency was removed; legacy Supabase schema is not used by current code.

## User controls implemented

- Export workspace as JSON and products as CSV (Settings / Stock).
- Delete local data with confirmation in Settings; clears local business/demo storage.
- Demo tenant isolated and resets daily.
- No cloud account deletion flow exists because there are no cloud accounts yet.

## Owner / legal actions

- Fill company legal identity fields with real data before using invoices.
- Publish approved Privacy Policy, Terms and legal notices after Moroccan counsel review (Law 09-08/CNDP, consumer and invoicing rules).
- Complete Apple privacy nutrition labels and Google Play Data Safety from the final production behavior.
- When a backend is added: document processor/subprocessor locations, encryption, retention, backup, export and deletion SLAs, and update this inventory.
- If push notifications, analytics, payments or camera are added: update this inventory and privacy disclosures first.
