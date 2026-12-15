# Data inventory (rewrite)

Date: 2026-12-15. Scope: code in `rewrite/universal` plus legacy Supabase contract. No new analytics/trackers added.

## Data processed

| Data                                                                                                    | Where                                                             | Purpose                                            | Storage / transit                                                                                                                                       | Retention / notes                                                               |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| User identity (`sub`, optional name/email)                                                              | `apps/api` auth/session                                           | Authenticate owner, scope notes                    | Local-preview identity on loopback or optional static bearer token (`API_BEARER_TOKEN`); session JSON returned with `Cache-Control: private, no-store`. | No app-side user table added. Do not log tokens/cookies.                        |
| Notes (`id`, `owner_sub`, `content`, timestamps, idempotency key)                                       | `apps/api` + D1                                                   | Demo/protected CRUD contract preserved from legacy | D1 table `notes`; owner-scoped queries; no-store responses.                                                                                             | Until deleted by owner.                                                         |
| Business workspace data (products, movements, sales, invoices, clients, suppliers, top sales, settings) | `packages/api-client` schemas, `apps/app` demo/Supabase read path | Dashboard features                                 | Legacy Supabase tables (external). Read-only client path; settings write disabled.                                                                      | Controlled by Supabase owner. Must be protected by owner RLS before production. |
| Contact form fields (name, email, message, optional company honeypot, locale)                           | `apps/marketing` `/api/contact`                                   | Compose mailto link                                | Validated server-side with zod; not persisted; no email provider configured. Rate-limited in-memory.                                                    | Not stored by app. User sends email via their own mail client.                  |
| Local UI preferences (locale/theme/selected tab etc. as implemented)                                    | `apps/app` local state/storage as used by app                     | UX convenience                                     | Device-local only. No secrets/tokens stored in AsyncStorage by rewrite code.                                                                            | User/device controlled.                                                         |
| Technical logs/errors                                                                                   | Local dev/hosting platform                                        | Debugging/ops                                      | Should be structured and PII-free. No secret logging added.                                                                                             | Platform default unless configured.                                             |

## Data NOT collected by rewrite

- No passwords stored by this repo.
- No payment card data.
- No third-party analytics SDK.
- No advertising identifiers.
- No precise location/camera/mic/contacts access.
- No Supabase service-role key in client.

## Required privacy/compliance actions (owner/legal)

- Publish real Privacy/Terms legal text (current pages contain placeholders).
- Complete CNDP/Law 09-08 review before production if personal data is processed.
- Complete Apple privacy nutrition label / Google Play Data Safety from real production behavior.
- If adding analytics/crash reporting, update this inventory and consent/ disclosures.
- Configure data retention/deletion/export procedures for production backend.
