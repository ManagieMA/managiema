# Decisions

| # | Decision | Reason | Date |
|---|----------|--------|------|
| 1 | Sub-agents run sequentially as lead (only the web researcher sub-agent exists in this environment). | Coding sub-agents are unavailable; the master prompt allows sequential roles. | 2026-12-18 |
| 2 | Report `from`/`to` accept RFC 3339 or date-only `YYYY-MM-DD`; date-only maps to 00:00 Casablanca via `managie_domain::time::start_of_casablanca_date`; both bounds are inclusive start-of-day, so `to` is exclusive. | Chromium here reports Africa/Casablanca offset as 0 (wrong), and millisecond bounds caused a refetch loop. Server-side calendar mapping is deterministic. | 2026-12-18 |
| 3 | POS sends date-only bounds computed from `todayIsoDate()` (Casablanca calendar date) on web and mobile. | Keeps client simple and avoids trusting device timezone offset. | 2026-12-18 |
| 4 | Logo upload validates PNG/JPEG magic bytes, base64 input capped at 1 MiB, requires `Permission::SettingsManage`; GET returns 204 when no logo exists. | Avoids 404 noise in Settings and rejects non-image payloads. | 2026-12-18 |
| 5 | Mobile app is native-only (`platforms: ['ios','android']`); web scripts, `react-native-web` and `@expo/metro-runtime` removed. | Master prompt requires native-only mobile. Web app covers browser use. | 2026-12-18 |
| 6 | Camera scan uses `expo-camera` (`CameraView` + `useCameraPermissions`), matches exact barcode or SKU, runs on device only; scan lock prevents duplicate reads for 1.2 s after a miss. | In-scope POS requirement with least new surface. | 2026-12-18 |
| 7 | Favourites are stored per business in AsyncStorage (`managie.mobile.favorites.<businessId>`). | Works offline, namespaced per tenant, cleaned with business switch. | 2026-12-18 |
| 8 | iOS/TestFlight and signed Android builds are documented as CI/EAS jobs, not run here. | No macOS, Apple account, Android SDK or Expo token on this machine. | 2026-12-18 |
| 9 | No force-push; tag only on green `main` after checks. | Safety rules. | 2026-12-18 |

## Sprint 2026-12-18 — hosting, payments, shipping (second master prompt)

- **Keep the Rust API.** No rewrite, no new language. It is stateless (opaque bearer tokens + Postgres); scales by running more Cloud Run instances and resizing Postgres.
- **Hosting choice:** Cloud Run (EU: Paris/Belgium) for the API container; managed Postgres in EU with PITR + pooler (Neon or Supabase Pro or Cloud SQL — pick at signup by cost, all support PITR/pooling; prices verified 2026-12-18 in docs/COSTS.md); Cloudflare Pages + Cloudflare DNS/CDN/TLS for web and marketing (free plan permits commercial use, verified 2026-12-18: https://www.cloudflare.com/plans/); Cloudflare R2 for files/updates (egress free); Resend or Brevo for email; Sentry + uptime monitor. Vercel Hobby excluded (non-commercial) and GitHub Pages excluded (not for commercial SaaS).
- **Billing design:** prepaid periods in DH (already owner-priced: Essentiel 0, Pro 299,00 DH, Business 799,00 DH seeded from config/site.json; 1 month). Subscription = paid_through date + status; renewal = new payment that extends from max(today, paid_through). Provider-agnostic: `PaymentProvider` trait with ManualTransfer (bank transfer + cash agency) and hosted-gateway adapters for Payzone and CMI (documented contract, NOT verified against live sandbox) plus a mock provider refused in production.
- **Launch with bank transfer on day 1** (zero gateway fee, no approval wait). Cards only after written quote + sandbox matrix pass.
- **Invoices:** managie's own sales invoices, gapless `MG-YYYY-NNNNNN`, immutable via Postgres trigger, FR/AR/EN print, TTC split into HT + TVA with `totals_from_ttc` (integer half-up). `BILLING_TVA_BP` default 2000 (20 %) — accountant must confirm.
- **Webhook security:** `X-Managie-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "{t}.{body}")>`, ±300 s tolerance, constant-time compare, unique (provider, event_id), amount/reference guards, no downgrade of paid payments.
- **Entitlements:** trial 14 days (one per business), grace 7 days, then read-only. A paid period supersedes the trial (bug fixed this sprint). Read-only blocks mutating `/v1/*` with 402; GET, exports, billing, admin, auth, account and businesses stay open. Never delete data or block export.
- **Admin access:** email allowlist in `PLATFORM_ADMIN_EMAILS`; all manual actions audited (billing_audit).
- **Stores:** safe default — mobile shows plan status only (no prices, no purchase buttons, no steering links). This follows Apple 3.1.1/3.1.3(c) and Play Payments policy as read on 2026-12-18.
- **Deploy workflow:** staging on merge to `main`; production on `v*` tag behind manual approval environment; migrations run at API boot; rollback by Cloud Run traffic shift; missing cloud secrets produce a clear notice (staging) or error (production).
- **Legal/tax/bank research** (auto-entrepreneur ceiling 200,000 MAD, TVA 20 %, CGI art 145 invoice mentions, CNDP Law 09-08 form F-118 for hosting personal data abroad, gateway fees, bank files) is recorded with dated URLs in `docs/SHIPPING_GUIDE.md` and must be confirmed by the owner's accountant and lawyer. Fees not published by providers are marked UNVERIFIED; get written quotes.
- **Load testing:** k6 not installed; `infra/load/load-probe.ts` (Bun workers) used instead; baseline recorded and limits stated in `docs/SCALING.md`.
