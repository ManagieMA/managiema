# Launch checklist — managie.ma

Tick every line. Details are in `docs/SHIPPING_GUIDE.md` (section numbers in brackets).

## 1. Legal, bank, money (start first)
- [ ] Legal form chosen with accountant; company created; RC, ICE, IF, Patente, CNSS obtained [2.1, 2.2] 👉 YOU
- [ ] TVA rate and invoicing mentions confirmed by accountant [2.2] 👉 YOU
- [ ] Business bank account open with RIB [2.4] 👉 YOU
- [ ] `SELLER_*` and `BILLING_BANK_*` secrets set with real values [9.1] 👉 YOU
- [ ] Card gateway quote requested (Payzone/CMI); sandbox credentials requested [2.3] 👉 YOU
- [ ] Legal pages (CGV, privacy, mentions légales, refunds) validated by lawyer [6.2] 👉 YOU

## 2. Domain and email
- [ ] `managie.ma` registered via accredited registrar [3.1] 👉 YOU
- [ ] Cloudflare DNS active; records for web, app, api, staging, email, status [3.2, 3.3] 👉 YOU
- [ ] Business mailbox working [3.4] 👉 YOU
- [ ] SPF, DKIM, DMARC pass on a test email [3.4]
- [ ] `security.txt` published [3.5]

## 3. Accounts
- [ ] GitHub org, Cloudflare, Google Cloud, database, Sentry, uptime, Expo/EAS, Apple, Google Play created [4] 👉 YOU
- [ ] 2FA enabled everywhere; recovery codes stored offline [4] 👉 YOU

## 4. Backend and database
- [ ] Managed Postgres in EU region; PITR and backups on [5.1] 👉 YOU
- [ ] API container deployed to staging and production; `/healthz` 200 [5.2]
- [ ] Migrations applied via API boot [5.3]
- [ ] Rollback procedure written down and tested once [5.3]
- [ ] Restore drill completed and dated in `docs/ship/PROGRESS.md` [5.4]
- [ ] Smoke test green on staging and production: `PUBLIC_API_URL=... bun tools/api-smoke.ts` [10]

## 5. Web and marketing
- [ ] `apps/web` on Cloudflare Pages with headers/CSP and `app.managie.ma` [6.1] 👉 YOU
- [ ] `apps/marketing` on Cloudflare Pages with `managie.ma`; no PLACEHOLDER in build [6.2]
- [ ] `config/site.json` filled: legal name, phone, WhatsApp, social links [6.2] 👉 YOU
- [ ] `staging.app.managie.ma` and `staging.api.managie.ma` working [6.1]

## 6. Mobile and stores
- [ ] Android production build via EAS; AAB uploaded with Play App Signing [7.1, 7.2] 👉 YOU
- [ ] Data safety, content rating, target API 36, account deletion URL, demo access [7.3] 👉 YOU
- [ ] Store listing FR/AR/EN from `store/`; real screenshots [7.3] 👉 YOU
- [ ] iOS build via EAS; TestFlight; App Store Connect record; privacy labels [8.2] 👉 YOU
- [ ] iOS app has no prices, no buy buttons, no steering links [8.3]
- [ ] Signed APK ready for direct install [3.4 of the master prompt]
- [ ] Closed testing done if required by account type [7.1] 👉 YOU

## 7. Billing
- [ ] `BILLING_PROVIDER=manual` in production; real transfer test done end to end [9.4] 👉 YOU
- [ ] `PLATFORM_ADMIN_EMAILS` set; admin screen checked [9.4] 👉 YOU
- [ ] Invoices print FR/AR with real seller data [9.4] 👉 YOU
- [ ] Reminder routine: weekly check of `/admin/billing` [9.4] 👉 YOU
- [ ] Card gateway sandbox matrix passed before enabling cards [9.2, 9.4]
- [ ] Monthly accountant CSV export tested [9.4] 👉 YOU

## 8. Launch day
- [ ] Go/no-go checklist in guide section 10 all ticked
- [ ] Production smoke test green
- [ ] Monitoring: uptime monitor, Sentry, Google Cloud budget alert [12] 👉 YOU
- [ ] Support WhatsApp rota ready [10] 👉 YOU
- [ ] Rollback command tested [5.3]

## 9. First month
- [ ] 3–5 pilot shops onboarded [11] 👉 YOU
- [ ] Weekly metrics reviewed (activation, paid conversion, churn) [11] 👉 YOU
- [ ] Reviews answered within 48 h [11] 👉 YOU
- [ ] Backups restore verified monthly [12]
- [ ] Dependency updates run monthly [12]
