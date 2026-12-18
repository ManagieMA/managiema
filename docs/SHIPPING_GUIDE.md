# managie.ma — Shipping and Getting Paid Guide

This guide is for the owner of managie.ma. It takes you from today to a live
product that earns money in Morocco. You do not need to be a developer. Follow
the steps in order.

**How to read this guide**
- **Why** = what the step gives you.
- **Do** = exact commands or clicks.
- **Verify** = how you know it worked.
- **If it fails** = what to check.
- **`👉 YOU DO THIS`** = only you can do it (sign-up, pay, upload an ID, click in a console). Each one lists the page, the documents and the time it takes.
- Facts that change (prices, limits, fees, laws, store rules) carry **Verified on 2026-12-18: <URL>** or **UNVERIFIED** in bold. Re-check before you pay.
- You are not a lawyer or an accountant. Legal, tax and banking points are research notes. Your **expert-comptable** and your **lawyer** must confirm them.

---

## 1. The big picture

```
   Shops (customers)                    You (managie.ma owner)
   ┌──────────────┐                    ┌──────────────────────┐
   │ Web app      │  app.managie.ma    │ Admin billing screen │
   │ Phone app    │  Play / App Store  │ /admin/billing (web) │
   │ Desktop app  │  Windows/macOS/Linux└──────────┬───────────┘
   └──────┬───────┘                               │
          │ HTTPS /v1 (JSON)                      │
          ▼                                       ▼
   ┌─────────────────────────────────────────────────────────┐
   │ managie-api (Rust, container, Cloud Run, EU region)      │
   │  · auth, sales, stock, documents, reports, billing       │
   │  · entitlement guard: grace period, then read-only       │
   └───────┬───────────────────────┬─────────────────────────┘
           │ TLS                   │ signed webhook
           ▼                       ▼
   ┌──────────────────┐    ┌──────────────────────────────┐
   │ Managed Postgres  │    │ Payment gateway (optional)   │
   │ EU region, PITR,  │    │ card / 3-D Secure / refunds  │
   │ pooler, backups   │    └──────────────┬───────────────┘
   └──────────────────┘                   │ settlement in MAD
                                          ▼
   ┌──────────────────┐             Your company bank account
   │ Static web site  │             (transfer = zero gateway fee)
   │ Cloudflare Pages │
   └──────────────────┘
```

**What is already built in this repository**
- The Rust API (`crates/api`) with sales, stock, documents, reports, auth and tenant isolation.
- A billing module (`crates/billing`, `crates/db/src/billing.rs`, `crates/api/src/routes/billing.rs`):
  prepaid periods in DH, gapless immutable invoices (`MG-YYYY-NNNNNN`), TVA split HT/TVA/TTC, payments, refunds, signed webhooks with replay protection, reconciliation, grace period then read-only, admin overview and accountant export.
- Web app pages `/billing` (customer) and `/admin/billing` (owner). Mobile shows the plan status only (no prices, no purchase buttons, no steering links).
- CI (`.github/workflows/ci.yml`), deploy workflow (`.github/workflows/deploy.yml`), container file (`infra/Dockerfile.api`), Cloudflare headers, load probe, store listing texts (`store/`).
- Verification scripts: `bun tools/api-smoke.ts`, `bun tools/e2e-web.ts`, `bun run test:billing`, `bun infra/load/load-probe.ts`.

**Critical path (start these first — they take the longest)**

| When | What | Who | Blocking? |
| --- | --- | --- | --- |
| Week 1 day 1 | Choose legal form with your accountant; start company creation | 👉 YOU + accountant | Yes, blocks bank + gateway + stores |
| Week 1 day 1 | Buy `managie.ma` (documents may be requested) | 👉 YOU | Yes, blocks everything public |
| Week 1 day 2 | Open Cloudflare, GitHub org, Google Cloud account (free) | 👉 YOU | No |
| Week 1–3 | Bank account (needs RC + ICE) | 👉 YOU | Yes, blocks payments |
| Week 2 | Google Play account (25 USD one time) | 👉 YOU | No, but verification takes days |
| Week 2 | Apple Developer Program (99 USD/year) | 👉 YOU | No, verification can take days |
| Week 2–4 | Payment gateway merchant account (Payzone or CMI via your bank) | 👉 YOU | No — launch with bank transfer on day 1 |
| Week 2 | Deploy API + database + web (this guide sections 4–6) | You + helper | No |
| Week 3 | Store builds via EAS, listings, review | 👉 YOU + helper | No |
| Week 4 | Launch pilot with 3–5 shops | 👉 YOU | — |

**Week-by-week plan**
- Week 1: legal entity, domain, Cloudflare, accounts, business bank file.
- Week 2: deploy staging and production, email, put `SELLER_*` and bank RIB in secrets, test a real 1 DH transfer flow, create store records.
- Week 3: store builds and submissions, legal pages published, pilot shops onboarded by hand.
- Week 4: card gateway sandbox test, flip to production after a written quote, launch.

---

## 2. Money first: how you get paid

### 2.1 Legal form (research — confirm with your accountant)

Options in Morocco:
1. **Auto-entrepreneur** — simplest and cheapest. Ceiling for services: **200,000 MAD per year** (Verified on 2026-12-18: https://www.tax.gov.ma — Code Général des Impôts 2026, arts. 42 ter and 73-III). If turnover passes the ceiling you move to a company. A special rule applies when one client pays more than 80,000 MAD (Verified on 2026-12-18: https://www.tax.gov.ma). Whether SaaS falls in the service category and whether the 1 % rate applies to collected turnover: **UNVERIFIED — ask your accountant**.
2. **SARL / SARL AU** — a company with a bank account, RC, ICE, IF, Patente, CNSS. Capital is free (no minimum), creation via OMPIC / DirectEntreprise (Verified on 2026-12-18: https://www.ompic.ma and https://www.directentreprise.gov.ma). "Certificat négatif" (name reservation): 175 MAD + VAT, valid 90 days (Verified on 2026-12-18: https://www.ompic.ma). Fee for the blocking deposit above 100,000 MAD is capped at 100,000 MAD (Verified on 2026-12-18: https://www.directentreprise.gov.ma — verify the current fee table). Total cost and time: **UNVERIFIED — ask your accountant**.
3. **Foreign entity (e.g. Stripe Atlas)** — adds tax, currency and Office des Changes questions. **Do not use it for the Moroccan market.** Stripe is not listed for Morocco on stripe.com/global (Verified on 2026-12-18: https://stripe.com/global). It is a later option only for international customers, after advice from your accountant.

**Recommendation:** SARL AU if you plan to hire, get a gateway, or pass 200,000 MAD/year. Auto-entrepreneur only for a quick pilot if your accountant confirms SaaS fits and that a payment gateway accepts auto-entrepreneurs (**UNVERIFIED — ask the gateway and your bank**).

### 2.2 Invoicing and TVA (research — confirm with your accountant)
- Normal TVA rate: 20 % (Verified on 2026-12-18: https://www.tax.gov.ma). Reduced 10 % categories: **check the current list on tax.gov.ma**.
- TVA filing is monthly above 1,000,000 MAD turnover, otherwise quarterly (Verified on 2026-12-18: https://www.tax.gov.ma). General VAT registration threshold: **UNVERIFIED — ask your accountant**.
- Invoice mentions (CGI art. 145): sequential gapless number, seller identity, IF (identifiant fiscal), professional-tax (Patente) article, date, customer identity and address, customer ICE, description and quantity and price, TVA shown separately (Verified on 2026-12-18: https://www.tax.gov.ma). If you are not subject to TVA, do not write TVA on invoices (Verified on 2026-12-18: https://www.tax.gov.ma). Whether RC must appear on every invoice: **UNVERIFIED — ask your accountant**.
- Declaration of existence within 30 days; company tax (IS) return within 3 months of year-end (Verified on 2026-12-18: https://www.tax.gov.ma).
- managie.ma invoices for subscriptions are issued by the app: gapless number `MG-YYYY-NNNNNN`, immutable once issued, FR/AR print with seller identity and totals, amount in words. The seller fields come from `SELLER_LEGAL_NAME`, `SELLER_ICE`, `SELLER_IF`, `SELLER_RC`, `SELLER_PATENTE`, `SELLER_CNSS`, `SELLER_ADDRESS`, `SELLER_PHONE`, `SELLER_EMAIL`, `SELLER_RIB` in the environment. TVA rate is `BILLING_TVA_BP` (default 2000 = 20 %). **Your accountant must confirm these.**

### 2.3 Payment gateway comparison (fees and onboarding need written quotes)

| Provider | How it works | Fees | Settlement | Status |
| --- | --- | --- | --- | --- |
| **Bank transfer (built in)** | App gives a unique reference (`MG-YYYY-NNNNNN`); customer transfers to your RIB; you confirm or import a CSV statement | 0 MAD gateway fee | Your bank's delay | **Ready on day 1** — tested (70 checks) |
| **Cash agency (manual)** | Customer pays at an agency with the reference; you confirm in admin | Agency fee: **UNVERIFIED** | Agency schedule | Manual flow ready; programme API **UNVERIFIED** |
| **Payzone** | Hosted payment page, 3-D Secure, payment links, recurring (per payzone.ma/saas) | **UNVERIFIED — get a written quote** (third-party blogs mention ~1.5–2.5 % + setup) | **UNVERIFIED** | Adapter for documented contract (`HostedGatewayProvider`), NOT tested against live sandbox |
| **CMI (via your bank)** | National card switch; merchant account through a Moroccan bank | Not published; negotiated (**UNVERIFIED**) | CMI documents "next working day" (**verify with your bank**) | Adapter for documented contract, NOT tested against live sandbox |
| **Chari Pay** | Hosted checkout, signed webhooks, subscriptions via new link per due date | Research on 2026-12-18: 1.5 % local cards / 3.5 % international incl. tax; 5,000 MAD advance with 5,000–15,000 MAD fraud guarantee (source: Chari Pay website — **UNVERIFIED until written quote**) | Instant account, nightly or on-demand transfer (source: Chari Pay site — **UNVERIFIED**) | Not built as an adapter; can be added |
| **YouCan Pay** | Payment links | Research on 2026-12-18: 3.9 % + 2 MAD local, 4.9 % + 2 MAD international; 30 % reserved 30 days (source: YouCan Pay site — **UNVERIFIED**) | To bank or CashPlus | Not built |
| **NAPS ePay** | Card gateway | Research on 2026-12-18: activation 6,900 MAD + 2,900 MAD/year (or Premium 29,900 + 5,900), 1.65 % local / 3.2 % international; card-on-file 6,000 MAD; recurring 20,000 MAD (source: NAPS page — **UNVERIFIED**) | J+2 documented (source: NAPS page — **verify**) | Not built |
| **Stripe** | — | — | — | Not available to Moroccan-registered businesses (Verified on 2026-12-18: https://stripe.com/global) |

**Launch order:** bank transfer on day 1. Add the card gateway only after you have a written quote, sandbox credentials, and the owner's bank account is live. Many Moroccan shops prefer transfer or cash; do not wait for a gateway to launch.

### 2.4 Opening the business bank account (research — confirm with your bank)
Typical file: RC (modèle J), ICE, certified statuts, CIN or residence card of the manager, proof of address, company stamp, and a live website with legal pages, CGV, privacy policy, refund policy and contact details (Verified for the general list on 2026-12-18 with the bank page you apply to — **UNVERIFIED bank by bank**; ask for the exact checklist). Many banks publish a "compte professionnel" checklist; make an appointment and ask for the list in writing.

### 2.5 Gateway merchant account file (typical, per provider)
RC, ICE, IF, statuts, CIN, RIB, company bank statement, live HTTPS website, CGV, privacy policy, refund policy, contact page, and a description of what you sell (SaaS subscription for shops). **Exact list: UNVERIFIED — ask the provider.**

### 2.6 Unit economics (estimate — verify with your accountant)
Assumption: 100 DH paid by a customer for one month of "Pro", with card gateway fee 2 % (assumed; replace with your quote), TVA 20 %.

| Line | Amount (DH) | Notes |
| --- | --- | --- |
| Customer pays (TTC) | 100.00 | 299.00 DH for Pro, 799.00 DH for Business |
| TVA collected (20 % of HT) | 16.67 | HT = 83.33; must be declared and paid |
| Gateway fee (assumed 2 % of TTC) | 2.00 | 0.00 for bank transfer |
| Revenue HT after gateway fee | 81.33 | approximate |
| Company tax / income tax | depends on legal form | **UNVERIFIED — accountant** |
| Net before tax | about 81.33 (transfer: 83.33) | This is before hosting, salaries and tax |

With bank transfer: no gateway fee, so the full 83.33 DH HT stays with the company (minus tax).

### 2.7 Refunds, chargebacks, fraud basics
- Refunds: admin screen `/admin/billing` or API `POST /v1/admin/billing/payments/{id}/refund`. Partial and full refunds are recorded; over-refund is refused (tested). Card refunds must also be done in the gateway console if the gateway requires it — **check your gateway contract**.
- Chargebacks: answer within the deadline given by the gateway; keep proof of delivery of the service (login logs, invoices, messages).
- Fraud basics: the app requires a unique business/email per trial (rate-limited); card payments happen on the gateway's hosted 3-D Secure page, never in managie.ma servers; webhooks are signed (HMAC-SHA256) and replay-protected.

### 2.8 Paying yourself from the company
Salary (with CNSS) or dividends/withdrawal depend on your legal form and tax. **Ask your accountant.** Keep company money separate from personal money from day 1.

---

## 3. Domain, DNS, email

### 3.1 Buy `managie.ma` — 👉 YOU DO THIS
- Where: an ANRT-accredited registrar (list: https://registre.ma/prestataire/prestataires, Verified on 2026-12-18). ANRT does not sell domains directly. Example retail prices: Clouder 119 MAD/year, Vala 89 MAD registration / 129 MAD renewal (third-party, **UNVERIFIED — check the registrar checkout**).
- Documents: registrant identity or company papers (RC/ICE for a company) — **UNVERIFIED — ask the registrar**. Registrant change uses an ANRT form (Decision ANRT 02/2024, Verified on 2026-12-18: https://www.anrt.ma).
- Renewal in 1–5 year blocks; 30-day grace after expiry (registrar-dependent — confirm).
- Verify: the domain resolves and shows in the registrar console. Time: 30–60 minutes, plus document review.

### 3.2 Move DNS to Cloudflare — 👉 YOU DO THIS
- Where: https://dash.cloudflare.com (free plan).
- Why: free DNS, CDN, DDoS protection and TLS. Cloudflare's free plan is usable for a commercial site (Verified on 2026-12-18: https://www.cloudflare.com/plans/ ; Cloudflare staff confirmed commercial use on the community forum — keep a screenshot). No SLA on the free plan.
- Do: add `managie.ma`, copy the two nameservers into your registrar console, wait for "Active".
- Verify: Cloudflare shows "Active".

### 3.3 DNS records to create

| Name | Type | Value | Purpose |
| --- | --- | --- | --- |
| `managie.ma` | A/CNAME via Pages | Cloudflare Pages project `managie-marketing` | Marketing site |
| `www` | CNAME | `managie.ma` | Redirect |
| `app` | A/CNAME via Pages | Cloudflare Pages project `managie-web` | Web app |
| `staging.app` | A/CNAME via Pages | Pages branch `staging` | Staging web |
| `api` | CNAME | Cloud Run URL (custom domain mapping) | API |
| `staging.api` | CNAME | Cloud Run staging URL | Staging API |
| `status` | CNAME | uptime monitor status page | Public status |
| `_dmarc` | TXT | `v=DMARC1; p=quarantine; rua=mailto:dmarc@managie.ma` | DMARC |
| SPF / DKIM | TXT / CNAME | values from your email provider | Email authentication |

### 3.4 Business mailbox and transactional email
- Business mailbox: pick a provider that lets you use your domain. **Prices: UNVERIFIED — check at purchase.**
- Transactional email from `noreply@managie.ma`: Resend free 3,000 emails/month (max 100/day), Pro 20 USD/month 50,000 (Verified on 2026-12-18: https://resend.com/pricing); Brevo 300/day free (https://www.brevo.com/pricing/); Mailgun 100/day free, Basic 15 USD/month 10,000 (https://www.mailgun.com/pricing/); Postmark 100/month free, Basic 15 USD/month 10,000 (https://postmarkapp.com/pricing).
- Add SPF, DKIM, DMARC in Cloudflare DNS. Verify with a mail-tester style check before launch.

### 3.5 `security.txt`
Publish `https://managie.ma/.well-known/security.txt` with a contact email (`SECURITY_CONTACT_EMAIL` in the manifest).

---

## 4. Accounts checklist (👉 YOU DO THIS for each)

Create every account with your company email, put the password in a password manager (Bitwarden or 1Password), and turn on **2FA** immediately. Save recovery codes offline.

| Account | URL | Cost | Owner | 2FA |
| --- | --- | --- | --- | --- |
| GitHub organisation | https://github.com | Free | Owner | Hardware key or app |
| Cloudflare | https://dash.cloudflare.com | Free plan | Owner | App + recovery codes |
| Google Cloud (Cloud Run + Cloud SQL or Neon) | https://console.cloud.google.com | Pay as you go; Cloud Run free tier 180,000 vCPU-s + 360,000 GiB-s + 2M requests/month (Verified on 2026-12-18: https://cloud.google.com/run/pricing) | Owner | Hardware key |
| Neon or Supabase (database) | https://neon.com/pricing , https://supabase.com/pricing | Neon free 100 CU-h/month (https://neon.com/pricing); Supabase Pro 25 USD/month | Owner | App |
| Sentry | https://sentry.io/pricing/ | Free Developer plan exists; quotas **UNVERIFIED** | Owner | App |
| Uptime monitor | provider of your choice | **UNVERIFIED** | Owner | App |
| Expo / EAS | https://expo.dev/pricing | Free 15 Android + 15 iOS builds/month, Starter 19 USD/month (Verified on 2026-12-18: https://expo.dev/pricing) | Owner | App |
| Apple Developer Program | https://developer.apple.com/programs/enroll/ | 99 USD/year (Verified on 2026-12-18: https://developer.apple.com/support/compare-memberships/) | Owner | Hardware key |
| Google Play Console | https://play.google.com/console | 25 USD one time (Verified on 2026-12-18: https://support.google.com/googleplay/android-developer/answer/6112435) | Owner | Hardware key |
| Password manager | https://bitwarden.com | Free/paid **UNVERIFIED** | Owner | 2FA |
| Domain registrar (.ma) | https://registre.ma/prestataire/prestataires | 89–129 MAD/year examples | Owner | App |

**Password procedure:** one vault, one folder per service, recovery codes printed and kept in a safe. Never put passwords in the repository or WhatsApp.

---

## 5. Backend and database deployment

### 5.1 Create the database — 👉 YOU DO THIS
1. Choose a managed Postgres in an EU region (Paris, Frankfurt, Belgium, Netherlands).
2. Recommended simple path: **Neon** (pooling included; free 100 CU-h/month; Launch/Scale usage-based 0.106/0.222 USD per CU-hour, storage 0.35 USD/GB-month — Verified on 2026-12-18: https://neon.com/pricing) or **Supabase Pro** 25 USD/month with 8 GB database, 250 GB egress, 7-day daily backups; point-in-time recovery add-on around 100 USD/month for 7 days (**Verified on 2026-12-18: https://supabase.com/pricing — confirm add-on price in checkout**).
3. Google Cloud SQL Postgres: 0.0413 USD per vCPU-hour + 0.007 USD per GiB-hour; PITR available in Enterprise/Enterprise Plus (Verified on 2026-12-18: https://cloud.google.com/sql/pricing).
4. Enable **point-in-time recovery** and automatic backups. Write down the retention days.
5. Copy the connection string into your password manager; it goes into `DATABASE_URL`.

**Verify:** connect with `psql "$DATABASE_URL" -c 'select 1'`.

### 5.2 Create the API service
```bash
# Local container build (needs Docker; not installed in the build environment)
docker build -f infra/Dockerfile.api -t managie-api:local .
```
- Deploy with `infra/scripts/deploy-cloudrun.sh staging ghcr.io/<org>/managie-api:<tag>` or let `.github/workflows/deploy.yml` do it.
- Region: `europe-west1` (Belgium) or `europe-west9` (Paris) (Cloud Run regions: Verified on 2026-12-18: https://cloud.google.com/run/docs/locations).
- Env and secrets: copy `config/env.manifest.json` keys into Cloud Run secrets. Minimum for production: `DATABASE_URL`, `BILLING_PROVIDER` (`manual` or `payzone`/`cmi`; `mock` is refused in production), `BILLING_WEBHOOK_SECRET`, `BILLING_SECRET_KEY`, `PLATFORM_ADMIN_EMAILS`, `SELLER_*`, `BILLING_BANK_*`, email/Sentry keys if used. **Never commit them.**
- Health check: `/healthz`. API binds `API_BIND=0.0.0.0:8080` in the container.
- Autoscaling knobs: Cloud Run `--min-instances` / `--max-instances`, concurrency (80), CPU/memory; database pool size.

**Verify:** `curl https://api.managie.ma/healthz` returns 200.

### 5.3 Migrations
The API runs `sqlx::migrate!` at boot, before listening. Migrations are in `crates/db/migrations` (`0001`, `0002`, `0003_billing.sql`). Never edit an applied file; add a new one.

**Rollback:** `gcloud run services update-traffic managie-api-production --region <region> --to-revisions=<PREVIOUS>=100`. Migrations are additive; keep the previous revision runnable.

### 5.4 Restore drill (do this once before launch and monthly)
1. Create a new database (or branch, on Neon).
2. Restore the latest backup or PITR snapshot into it.
3. Point a staging API at the restored database with `DATABASE_URL`.
4. Run `bun tools/api-smoke.ts` against staging and check `/healthz`.
5. Write the date, duration and result in `docs/ship/PROGRESS.md`.

Exact backup/restore commands depend on the provider console; **UNVERIFIED provider by provider — follow the provider's "Restore" page.**

### 5.5 Scale ladder and costs
See `docs/SCALING.md` and `docs/COSTS.md` for the 100 → 1,000,000 user ladder, assumptions and measured numbers (`docs/ship/evidence/load-test.json`: 8 workers, 12 s, 1,814 requests, 0 errors, p95 sale 143 ms, p95 report summary 28 ms on one local API + embedded Postgres). This is one machine; use it as a baseline, not as a promise at 1M users.

---

## 6. Web app, marketing site and desktop

### 6.1 Web app on Cloudflare Pages + 👉 YOU DO THIS
- Build command: `bun run build`, output `apps/web/dist`.
- Set `PUBLIC_API_URL=https://api.managie.ma` in the Pages project. (Check the exact env var name in `.env.example`.)
- Copy `infra/cloudflare/web/_headers` and `_redirects` into the output (or set them in Pages). They set CSP, HSTS, cache headers and SPA fallback.
- Domains: `app.managie.ma` (production), `staging.app.managie.ma` (staging branch).
- Verify: open `https://app.managie.ma`, check the security headers with any header checker, run a Lighthouse check on 4G.

### 6.2 Marketing site + 👉 YOU DO THIS
- Fully static build (`bun run build`, output `apps/marketing/dist`), Pages project `managie-marketing`, headers from `infra/cloudflare/marketing/_headers`.
- Domain `managie.ma`. Sitemap, hreflang FR/AR/EN, structured data, legal pages (CGV, privacy, mentions légales, refunds) — these are scaffolds: **your lawyer must validate them**, and `config/site.json` must be filled (legal name, phone, WhatsApp, social links).
- The build fails if the word PLACEHOLDER is in the output (tested: `bun run build` scans output).
- Verify: open `https://managie.ma`, test French, Arabic and English, submit the contact form.

### 6.3 Desktop (Tauri 2)
- Same web build inside the Tauri shell (`apps/desktop`). Build Windows (MSI/NSIS), macOS (signed + notarised), Linux (AppImage/deb).
- Windows code signing costs money and SmartScreen reputation builds over time — **prices UNVERIFIED — check a certificate vendor**. macOS signing needs an Apple Developer account.
- Updates: host signed update artifacts on Cloudflare R2 (egress free; storage 0.015 USD/GB-month, rising to 0.0185 for new pay-as-you-go accounts on 2027-01-01 — Verified on 2026-12-18: https://developers.cloudflare.com/r2/pricing/), not in the private repository.
- **Not verified in this environment:** no macOS/Xcode, no Windows runner, no Xvfb. Build these on CI (`.github/workflows/ci.yml` desktop job) and test the installers yourself.

---

## 7. Mobile: Google Play

### 7.1 Account — 👉 YOU DO THIS
- Create a Google Play Console account at https://play.google.com/console: 25 USD one time (Verified on 2026-12-18: https://support.google.com/googleplay/android-developer/answer/6112435).
- Organisation accounts do not have the closed-testing rule; personal accounts created after 13 November 2023 must run a closed test with 12 testers for 14 continuous days before production (Verified on 2026-12-18: https://support.google.com/googleplay/android-developer/answer/14151465 — confirm in your console).
- App package: `ma.managie.app` (already set). Use AAB + Play App Signing.

### 7.2 Build with EAS
- `apps/mobile/eas.json` has `development`, `preview`, `production` profiles. Log in with `bunx eas-cli login` (👉 YOU) and run `bunx eas-cli build --platform android --profile production`.
- Upload the AAB to a testing track, then production with staged rollout.
- Versioning: bump `version` and `android.versionCode` / iOS `buildNumber` for each store submission. OTA updates: use channels with the same runtime version only.
- **Not verified in this environment:** no Android SDK, no emulator, no device, no EAS login. The Android export build was verified earlier; a real signed AAB and Maestro flows on an emulator must be run by you or on CI.

### 7.3 Store listing
- Use `store/listing-fr.md`, `store/listing-ar.md`, `store/listing-en.md`.
- Graphics: `store/data-safety.md` lists sizes and rules (icon 512×512 PNG ≤ 1 MB; phone screenshots 2–8, 320–3840 px; feature graphic 1024×500). Build them from the demo business; never show real customer data.
- Complete **Data safety** (draft in `store/data-safety.md`), content rating, target API level (Android 16 / API 36 required for new apps and updates from 31 August 2026 — Verified on 2026-12-18: https://support.google.com/googleplay/android-developer/answer/11926878), account deletion URL, app access (demo account or "Ouvrir la démo").

### 7.4 Store payments policy
Google Play does not have a general B2B exemption. A login-only, consumption-only app may access a subscription bought elsewhere, with no steering to outside payment (Verified on 2026-12-18: https://support.google.com/googleplay/android-developer/answer/10281818). Our app follows the safe default: **no prices, no buy buttons, no "pay on our website" wording** in mobile. It only shows plan status.

### 7.5 Common rejections and fixes
- Missing privacy policy URL → publish `https://managie.ma/privacy` (lawyer-validated).
- No demo account → put credentials in App access and test them before submitting.
- Missing Data safety → fill it completely.
- Misleading screenshots → use real screens with real demo data.
- Crashes on a low-end device → test a release build.

---

## 8. Mobile: Apple App Store

### 8.1 Enrolment — 👉 YOU DO THIS
- Apple Developer Program at https://developer.apple.com/programs/enroll/: 99 USD/year (Verified on 2026-12-18: https://developer.apple.com/support/compare-memberships/). Organisation enrolment needs a D-U-N-S number; individual is simpler (Verified on 2026-12-18: https://developer.apple.com/programs/enroll/).
- Turn on 2FA on the Apple ID.
- Create the app record in App Store Connect with bundle ID `ma.managie.app`.

### 8.2 Builds and submission
- EAS builds iOS on Expo's macOS workers; submit with `bunx eas-cli submit`.
- Privacy labels, privacy manifest (required; third-party SDK privacy manifests required for listed SDKs — Verified on 2026-12-18: https://developer.apple.com/documentation/bundleresources/privacy-manifest-files), screenshots at required sizes (iPhone with Dynamic Island size; 13" iPad only if iPad is supported — Verified on 2026-12-18: https://developer.apple.com/help/app-store-connect/reference/screenshot-specifications/), age rating, encryption answers.
- **In-app account deletion is required** for apps that create accounts (Verified on 2026-12-18: https://developer.apple.com/app-store/review/guidelines/ guideline 5.1.1(v)) — Settings → delete account is implemented; test it.
- TestFlight for internal and external testers, then submit for review.

### 8.3 Payments guideline strategy (important)
- Guideline 3.1.1: selling digital services inside the app generally requires Apple in-app purchase; 3.1.3(c) allows enterprise services sold directly to organisations for employees/students, and consumer/family use must use IAP (Verified on 2026-12-18: https://developer.apple.com/app-store/review/guidelines/). There is a separate multiplatform-services clause — read it and contact App Review if unsure.
- **Safe default used here:** iOS app is login-only for existing subscribers. No prices, no purchase buttons, no "pay on our website" wording, no link to billing. Plan status is shown read-only. If Apple asks questions, explain that the subscription is sold on the web as a multi-platform B2B service, and keep the web-only sale.

### 8.4 Common rejections and fixes
- Guideline 3.1.1 (steering) → remove any price/purchase wording from iOS.
- Missing demo account → provide one in review notes.
- Missing account deletion → already in app; verify.
- Crash on launch → test a release build and TestFlight build.

---

## 9. Billing go-live

### 9.1 Configure (already built)
Environment variables (names only — values are secrets):
- `BILLING_PROVIDER` = `manual` (transfer + cash, launch), `payzone` or `cmi` (hosted card page) or `mock` (local tests only; refused in production).
- `BILLING_WEBHOOK_SECRET` — long random secret shared with the gateway.
- `BILLING_SECRET_KEY` — random key for mock/checkout references.
- `BILLING_TVA_BP` (default 2000), `BILLING_GRACE_DAYS` (7), `BILLING_TRIAL_DAYS` (14).
- `BILLING_CHECKOUT_URL` — base URL of the hosted payment page (gateway).
- `BILLING_BANK_NAME`, `BILLING_BANK_BENEFICIARY`, `BILLING_BANK_RIB` — shown on the customer billing page.
- `PLATFORM_ADMIN_EMAILS` — your owner email(s), comma separated; only these accounts open `/admin/billing`.
- `SELLER_*` — legal identity printed on invoices.
- Webhook URL to give the gateway: `https://api.managie.ma/v1/billing/webhooks/<provider>`.
- Webhook signature header: `X-Managie-Signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "{t}.{body}")>`, tolerance ±300 s, constant-time compare.

### 9.2 Card gateway adapter status (read this honestly)
`payzone` and `cmi` use a generic hosted-gateway adapter (`HostedGatewayProvider`). The contract (redirect URL with reference, signed webhook with reference/amount/occurred_at) was designed from public documentation. It was **not tested against a live Payzone or CMI sandbox** (no credentials in this environment). Before going live:
1. Get sandbox credentials from Payzone/CMI (👉 YOU).
2. Compare their real redirect/return fields and webhook signature format with `crates/billing/src/lib.rs` (`HostedGatewayProvider`, `verify_webhook_signature`).
3. Adjust the adapter mapping if needed and test in sandbox: success, declined, 3-D Secure fail, abandoned, duplicate/forged/out-of-order webhook, partial refund.
4. Flip `BILLING_PROVIDER` from `manual` to the gateway in production secrets at the end of section 9.4.

### 9.3 Local/sandbox test matrix (tested with the mock gateway — 70/70 checks)
Run: `bun run test:billing` (needs API on `http://127.0.0.1:8080` with `BILLING_PROVIDER=mock`).
Evidence: `docs/ship/evidence/billing-test.log`. Covered:
- trial, plan prices (Pro 299.00 DH, Business 799.00 DH), non-admin 403;
- card checkout, invoice HT/TVA/TTC split, gapless numbers, idempotency key, mock hosted page, FR/AR invoice print, cross-tenant 404;
- forged, missing, stale and tampered webhooks rejected (401); wrong amount (`amount_mismatch`); unknown reference (`unknown_reference`);
- valid payment applies, duplicate is idempotent, out-of-order and late failed events never downgrade;
- declined card, 3-D Secure failure and abandoned checkout recorded;
- partial refund via webhook, full refund via admin, over-refund refused (400);
- bank transfer checkout, CSV statement import (wrong amount flagged, unknown flagged, exact amounts confirmed), admin confirm idempotent;
- free plan activation without a payment row;
- grace (writes allowed), read-only after grace (`402 subscription_read_only`), data readable and CSV export allowed in read-only;
- renewal re-enables writes; reminder buckets T−7 / T+1 / T+7;
- admin overview, accountant CSV export, plan update, audit trail;
- database triggers refuse editing or deleting an issued invoice.

### 9.4 Go-live checklist (👉 YOU)
1. Production secrets set (`BILLING_PROVIDER=manual` first): run a real 1 DH or Pro transfer from your own phone:
   - Create checkout on `/billing`, get reference `MG-YYYY-NNNNNN`, make the transfer to your company RIB, confirm in `/admin/billing`. Verify `paid_through` moved by one month and the invoice is paid.
2. Put your owner email in `PLATFORM_ADMIN_EMAILS`; verify a non-admin account gets "admin access required".
3. Fill `SELLER_*` and `BILLING_BANK_*` with your real legal data (confirmed by your accountant).
4. Enable the gateway only after the written quote and sandbox test; set `BILLING_PROVIDER=payzone` (or `cmi`), the real `BILLING_CHECKOUT_URL` and webhook secret; run one real card payment with a small plan, then refund it in sandbox/admin.
5. Reminder routine: every Monday open `/admin/billing` → reminders table shows expiring (`t-7`, `t-1`, `t+1`, `t+7`) businesses with a WhatsApp link; send the reminder.
6. Monthly accounting routine: `/admin/billing` → "Exporter pour le comptable (CSV)" and send it with your bank statement; pay TVA.

### 9.5 Monitoring billing
- Check `billing_webhook_events` for rejected signatures (forged attempts) and `billing_audit` for manual actions.
- Alert on webhook failures (gateway retries) and on a sudden drop in payments.

---

## 10. Launch day

**Go / no-go checklist** (all must be ticked):
- [ ] `bun run check`, `bun run build`, `cargo test --workspace` green on `main` (last run: see `docs/ship/evidence/final-check.log` and `final-build.log`).
- [ ] Staging API healthy; smoke test green: `PUBLIC_API_URL=https://staging.api.managie.ma bun tools/api-smoke.ts`.
- [ ] Production API healthy; `bun tools/api-smoke.ts` on production passes.
- [ ] Web app, marketing site, legal pages live; headers checked; email SPF/DKIM/DMARC pass.
- [ ] Database backups and PITR on; restore drill done once.
- [ ] Billing: real transfer tested; `PLATFORM_ADMIN_EMAILS` set; `SELLER_*` real.
- [ ] Stores: Play/Apple builds approved or in review; a signed APK ready for direct install.
- [ ] Support WhatsApp number ready, with a person on call.

**Launch-day smoke tests:** run `bun tools/api-smoke.ts` against production; create a test business on production; sell one item; issue a facture; export CSV; open `/billing`; pay by transfer and confirm; log in on the mobile app with the demo account.

**Monitoring dashboards:** uptime monitor on `/healthz` and `app.managie.ma`; Sentry for errors; admin billing overview.

**Support rota:** one WhatsApp number, reply within a few hours on launch week.

**Incident playbook:**
- API down → check Cloud Run logs, check database status, roll back traffic to the previous revision (`gcloud run services update-traffic ...`), post on status page.
- Bad deploy → rollback traffic first, investigate after.
- Data problem → stop, take a backup/snapshot, restore to a staging copy, investigate, never edit production data by hand.
- Payment webhook failing → check secret and signature, replay from gateway console, confirm manually in `/admin/billing` if needed (audited).

**Rollback triggers:** error rate above 5 %, health check failing, wrong invoice totals, login broken.

---

## 11. Getting customers and 5-star reviews

**Pilot:** start with 3–5 shops near you. Onboard each one by phone/WhatsApp in 15 minutes:
1. Create the business, import their products from Excel.
2. Do one real sale together.
3. Show today's total and the low-stock alert.
4. Show how to chase a credit customer on WhatsApp.
5. Explain the free trial and how to pay (transfer).

**Onboarding call script (FR/Darija-friendly):**
- "Bonjour, je vais vous montrer en 10 minutes comment vendre et voir votre caisse du jour."
- "Vous avez internet ? Si ça coupe, vous pouvez continuer à vendre, tout revient quand ça revient."
- "Voici votre total du jour et les produits qui manquent."
- "Pour le crédit client, appuyez ici : le message WhatsApp est prêt."
- "L'abonnement est un virement simple, vous recevez une facture."

**Reviews:** ask for a store rating only after a success moment (5th completed sale or cash register closed), never after an error, using the native in-app review API, at most a few times a year, with no incentive and no gating. Verify current store rules before shipping any prompt (Apple 5.1.1 / Play ratings policy — **UNVERIFIED exact wording today: read the guideline pages**).

**Reply to every review within 48 hours.** Templates:
- FR (positive): "Merci beaucoup ! Si vous avez une idée pour améliorer managie.ma, écrivez-nous sur WhatsApp."
- FR (negative): "Désolé pour ce problème. Contactez-nous sur WhatsApp au [numéro] pour qu'on le règle rapidement."
- AR (positive): "شكرا جزيلا! إذا كانت لديكم أي فكرة لتحسين managie.ma راسلونا على واتساب."
- AR (negative): "نعتذر عن هذا المشكل. تواصلوا معنا على واتساب [الرقم] لحله بسرعة."

**Content ideas:** short TikTok/Instagram videos in Darija — "كم ربح اليوم؟" (today's profit), "كيف تطارد الكريدي" (chase credit), "جرد بالتيليفون" (stock count by phone). Facebook groups of Moroccan shopkeepers. YouTube demo in FR/AR.

**Metrics that matter:** activations (first sale after signup), weekly active shops, paid conversion after trial, churn, support messages.

---

## 12. Operating the business

- **Backups:** verify monthly. Restore a backup to a fresh database and run the smoke test. Record the date in `docs/ship/PROGRESS.md`.
- **Dependency updates:** monthly. Run `bun update --interactive`, `cargo update`, then `bun run check`, `cargo test --workspace`, `bun run build`. Do not merge updates that break tests.
- **Security updates:** enable Dependabot alerts on GitHub; apply critical updates within days.
- **Cost watch:** set a billing budget alert in Google Cloud (e.g. 20 / 50 / 100 USD). Check the dashboard monthly.
- **On-call:** you, with a WhatsApp alert on your phone. Uptime monitor sends email/SMS.
- **Renewals:** domain (yearly), Apple (yearly), store accounts, TLS certificates (automatic on Cloudflare/Cloud Run), gateway contract.
- **Support SLA:** reply within 24 hours on weekdays, faster on launch week.
- **Roadmap:** keep a short idea list in `docs/ship/PROGRESS.md`; pick by impact.
- **Security on GitHub:** enable secret scanning, push protection and branch protection on `main` (Settings → Code security; or `gh api` commands — if `gh` is not installed: `sudo pacman -S github-cli` after your approval, then `gh auth login`, then `gh api -X PUT repos/<org>/<repo>/branches/main/protection ...`).

---

## 13. Everything the owner must provide or decide (fill-in list)

`bun run doctor --launch` (in the repo root) reports which key is still missing. Values go into `.env` locally and into Cloud Run/GitHub secrets for production. **Never commit them.**

| Item | Where it goes | Where to get it | Cost | Status |
| --- | --- | --- | --- | --- |
| Raison sociale, forme juridique, capital | `config/site.json` and `SELLER_LEGAL_NAME` | OMPIC / accountant | depends | 👉 YOU |
| ICE (15 digits) | `SELLER_ICE`, `config/site.json` | RC / DGI | — | 👉 YOU |
| IF | `SELLER_IF` | DGI | — | 👉 YOU |
| RC | `SELLER_RC` | Tribunal / OMPIC | — | 👉 YOU |
| Patente | `SELLER_PATENTE` | Commune | — | 👉 YOU |
| CNSS | `SELLER_CNSS` | CNSS | — | 👉 YOU |
| Adresse, téléphone, e-mail | `SELLER_ADDRESS`, `SELLER_PHONE`, `SELLER_EMAIL` | you | — | 👉 YOU |
| RIB (company bank) | `SELLER_RIB`, `BILLING_BANK_RIB`, `BILLING_BANK_BENEFICIARY`, `BILLING_BANK_NAME` | bank | — | 👉 YOU |
| Prices and plans in DH | already seeded: Essentiel 0, Pro 299, Business 799; change in `/admin/billing` (audited) or `config/site.json` | you | — | ✅ seeded, confirm prices |
| Social links and handles (X, Instagram, Facebook, LinkedIn, TikTok, YouTube) | `config/site.json` | your accounts | — | 👉 YOU |
| WhatsApp support number | `config/site.json` | your SIM/business | — | 👉 YOU |
| Domain `managie.ma` DNS access | Cloudflare | registrar | 89–129 MAD/yr | 👉 YOU |
| Database URL | `DATABASE_URL` | Neon/Supabase/Cloud SQL | free–25+ USD/mo | 👉 YOU |
| Billing provider choice, webhook secret, checkout URL | `BILLING_PROVIDER`, `BILLING_WEBHOOK_SECRET`, `BILLING_CHECKOUT_URL` | you + gateway | — | 👉 YOU |
| `PLATFORM_ADMIN_EMAILS` | env | your owner email | — | 👉 YOU |
| TVA rate | `BILLING_TVA_BP` | accountant | — | confirm with accountant |
| Email provider key, SPF/DKIM/DMARC | `RESEND_API_KEY` (or other), DNS | provider | free–20 USD/mo | 👉 YOU |
| Sentry DSN | `SENTRY_DSN` (if present in manifest) | Sentry | free tier | 👉 YOU |
| Expo account, Apple Developer, Google Play | secrets/console | Apple/Google | 99 USD/yr, 25 USD once | 👉 YOU |
| Google Cloud project + service account JSON | GitHub secrets `GCP_*` | Google Cloud | pay as you go | 👉 YOU |

---

## 14. Troubleshooting and glossary

### Troubleshooting
| Symptom | Cause | Fix |
| --- | --- | --- |
| API fails to start, "BILLING_PROVIDER mock in production" | mock refused in production (by design) | set `manual`, `payzone` or `cmi` |
| `402 subscription_read_only` on save | subscription expired after grace | renew in `/billing`; data stays readable/exportable |
| Webhook returns 401 | wrong secret, body changed in transit, clock drift > 300 s | check `BILLING_WEBHOOK_SECRET`, send the raw body, sync server time |
| Webhook returns `amount_mismatch` | transfer/card amount differs from invoice TTC | check the statement; confirm manually in `/admin/billing` if partial/negotiated |
| Customer cannot pay / plans empty | API not reachable or not logged in | check `/healthz`, log in as the business owner |
| Admin screen says access required | email not in `PLATFORM_ADMIN_EMAILS` | add email in env, redeploy/restart |
| `cannot bind 127.0.0.1:8080` | local port in use, or container without `API_BIND=0.0.0.0:8080` | stop the old process; set `API_BIND` |
| Invoice print shows missing seller info | `SELLER_*` empty | fill the env values and restart |
| Build fails on "PLACEHOLDER" | placeholder text in output | replace it before shipping |
| `bun run check` fails on OpenAPI | route changed without regenerating | run `bun run gen` |
| EAS build fails | not logged in or missing credentials | `bunx eas-cli login`, `bunx eas-cli credentials` |
| Store rejects app for payments | iOS/Android steering wording | no prices/purchase/links on mobile; it is login-only |

### Glossary (FR / EN / AR)
| FR | EN | AR |
| --- | --- | --- |
| Virement bancaire | Bank transfer | تحويل بنكي |
| Carte bancaire | Bank card | بطاقة بنكية |
| Facture | Invoice | فاتورة |
| Avoir | Credit note | إشعار دائن |
| TVA | VAT | الضريبة على القيمة المضافة |
| HT / TTC | Excl. tax / incl. tax | قبل الضريبة / شامل الضريبة |
| Crédit client | Customer credit | ائتمان العميل |
| Fond de caisse | Opening float | رصيد الصندوق |
| Écart de caisse | Cash difference | فارق الصندوق |
| Stock | Stock | المخزون |
| Abonnement | Subscription | اشتراك |
| Période de grâce | Grace period | فترة السماح |
| Lecture seule | Read-only | للقراءة فقط |
| RIB | Bank account number (RIB) | RIB |
| ICE | Company identifier | ICE |
| RC | Commercial register | السجل التجاري |
| Patente | Professional tax | الضريبة المهنية |
| CNSS | Social security | CNSS |
| Auto-entrepreneur | Self-employed status | المقاول الذاتي |
| Délai de paiement | Settlement delay | أجل التسوية |
| Remboursement | Refund | استرجاع |
| Relevé bancaire | Bank statement | كشف بنكي |
| Relance | Reminder | تذكير |
| Demande de mise en production | Go-live | الإطلاق |
