# Ship managie.ma for $0 (and pay later when it earns)

Purpose: everything the owner needs to put managie.ma online at $0, collect money by bank transfer, and know when to pay for an upgrade. Facts marked `verified 2026-12-19` were read on official pages that day; everything else is **UNVERIFIED** and needs a quote or a check. Sections say **tested** (ran locally) or **not tested** (why).

## 1. The system

```text
 Shops ──HTTPS──> Cloudflare DNS/CDN/WAF ──> Cloudflare Pages (web SPA, static)
                        │                        └─ _headers/_redirects from infra/cloudflare/web
                        ├──> Cloud Run EU: managie-api (Rust container, 0..4 instances)
                        │         ├──> Neon Free Postgres (EU, TLS, scale-to-zero)
                        │         └──> Secret Manager (DATABASE_URL, webhook secret, seller data)
                        ├──> Cloud Run EU: managie-marketing (Next.js standalone, optional container)
                        └──> Cloudflare R2 (nightly encrypted pg_dump, files/APKs)
 GitHub Actions: CI (check/test/build) · Deploy (main=staging, tag v*=production) · Nightly backup
```

Every app calls the same stateless Rust API. Postgres enforces tenant isolation with forced RLS. The database is domain-agnostic: changing to `managie.ma` later is only an env + DNS change (`PUBLIC_*` values and `config/site.json`). **Tested:** local API + embedded Postgres + web + marketing run together; production deploy and R2 restore are **not tested** (no cloud accounts, no Docker in this environment).

## 2. Accounts to create (by lead time)

| Lead | Account | Cost | Documents | `👉 YOU DO THIS` |
| --- | --- | --- | --- | --- |
| Day 1 | GitHub org + private repo `ManagieMA/managiema` | $0 | GitHub account | Create org, push repo, enable 2FA |
| Day 1 | Cloudflare (DNS, Pages, R2) | $0 | email | dash.cloudflare.com → sign up → add your zone (later) |
| Day 1 | Neon Postgres (EU region) | $0 | email | console.neon.tech → New Project → region `eu-central-1` (Frankfurt) → copy pooled + direct connection strings |
| Day 1 | Google Cloud (Cloud Run, Secret Manager, Artifact Registry) | $0 within free tier, **card required** | card, billing address | console.cloud.google.com → create billing account → set a **budget alert at 1 EUR** → enable Cloud Run, Secret Manager, Artifact Registry |
| Day 1 | Sentry (free) | $0 | email | sentry.io → create project (browser + Rust) → copy DSN into `SENTRY_DSN_API` / `PUBLIC_SENTRY_DSN_*` |
| Day 1–3 | Legal form + bank account (Morocco) | varies | CIN, RC, ICE, IF, statuts | With your accountant: SARL AU if you plan to hire/pass 200 000 MAD/year, else auto-entrepreneur (ceiling 200 000 MAD services, verified 2026-12-18 on tax.gov.ma — **confirm with your accountant**). Bank file needs a live HTTPS site with legal pages |
| Week 1–2 | Domain `managie.ma` (optional now) | registry price | ID/business docs | Use provider subdomains first (`*.pages.dev`, `*.run.app`); buy `.ma` when revenue starts |
| Week 2 | Apple Developer Program (later) | **99 USD/year** (verified 2026-12-19, developer.apple.com/programs/enroll) | Apple ID + 2FA, D-U-N-S for orgs | developer.apple.com/programs/enroll. Free path now: iOS via PWA |
| Week 2 | Google Play Console (later) | **25 USD one-time** (verified 2026-12-19, support.google.com/googleplay/android-developer/answer/6112435) | ID verification, org docs | play.google.com/console → sign up. Free path now: signed APK on a public releases repo |
| Week 2 | Expo (push, optional EAS builds) | $0 tier | email | expo.dev → create project → `EXPO_PUBLIC_API_URL`, push token if used |
| Later | Card gateway (Payzone / CMI via bank) | quote only | RC, ICE, RIB, live site | **UNVERIFIED** — get written quotes and setup fees before paying |

## 3. Deploy commands

### 3.1 Secrets (public vs secret)

- **Public (GitHub → Settings → Variables):** `STAGING_API_URL`, `STAGING_WEB_URL`, `STAGING_MARKETING_URL`, `PRODUCTION_API_URL`, `PRODUCTION_WEB_URL`, `PRODUCTION_MARKETING_URL`, `CORS_ORIGINS`, `GCP_REGION` (`europe-west1`).
- **Secret (GitHub → Settings → Secrets):** `GCP_CREDENTIALS_STAGING`, `GCP_PROJECT_STAGING`, `GCP_CREDENTIALS_PRODUCTION`, `GCP_PROJECT_PRODUCTION`, `CLOUD_RUN_DB_INSTANCE_STAGING`/`_PRODUCTION` (if Cloud SQL; leave empty for Neon), `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `BACKUP_DATABASE_URL`, `BACKUP_PASSPHRASE`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
- **Cloud Run Secret Manager:** `<ENV>_DATABASE_URL` (Neon pooled URL with `?sslmode=require`), `<ENV>_BILLING_WEBHOOK_SECRET`; optional `<ENV>_BILLING_SECRET_KEY`, `<ENV>_S3_ACCESS_KEY`, `<ENV>_S3_SECRET_KEY`, `<ENV>_SENTRY_DSN_API`, `<ENV>_REDIS_URL`, `<ENV>_SMTP_URL`, `<ENV>_METRICS_TOKEN` (protects `GET /metrics`; hidden in production when unset).
- **Local `.env`:** single key list in `config/env.manifest.json`; `bun run doctor --launch` writes missing local keys and lists what is still empty. Public client keys are only `PUBLIC_*`, `NEXT_PUBLIC_APP_URL`, `EXPO_PUBLIC_API_URL`.
- The deploy script refuses to start without `PUBLIC_API_URL`, `PUBLIC_WEB_URL`, `PUBLIC_MARKETING_URL` and `CORS_ORIGINS`; production config rejects localhost CORS and non-HTTPS API URLs.

### 3.2 Database (Neon) — not tested (no account)

1. `👉 YOU DO THIS`: Neon console → New Project → copy the **pooled** connection string → replace `DATABASE_URL`.
2. In Neon → Roles, the app role must not need `BYPASSRLS`; migrations run at API boot and onboarding now sets `app.tenant_id` so seeding works under RLS.
3. `DATABASE_URL='postgres://...neon.tech/managie?sslmode=require' cargo run -p managie-api -- migrate`
4. `gcloud secrets create STAGING_DATABASE_URL --data-file=-` (paste URL), then `gcloud secrets add-iam-policy-binding STAGING_DATABASE_URL --member=serviceAccount:<run-sa> --role=roles/secretmanager.secretAccessor`.

### 3.3 API (Cloud Run, tested locally with the script dry-run; real deploy not tested)

```sh
bun run verify
# from GitHub Actions on main (staging) or on tag v* (production); locally:
PUBLIC_API_URL=... PUBLIC_WEB_URL=... PUBLIC_MARKETING_URL=... CORS_ORIGINS=... \
GCP_PROJECT=... GCP_REGION=europe-west1 \
  bash infra/scripts/deploy-cloudrun.sh staging ghcr.io/managie-ma/managie-api:<sha>
```

- `infra/scripts/deploy-cloudrun.sh` sets `APP_ENV`, `API_BIND`, `PUBLIC_*`, `CORS_ORIGINS`, `TRUST_PROXY_HOPS=1` (one trusted Cloud Run hop so `X-Forwarded-For` rate-limit keys cannot be spoofed), passes optional business/billing/seller env, mounts secrets, caps `CLOUD_RUN_MAX_INSTANCES=4` (override to keep cost low), and prints the rollback command.
- Service account roles needed: Cloud Run Developer, Artifact Registry Reader, Secret Manager Secret Accessor. **UNVERIFIED** exact IAM list until first deploy.

### 3.4 Web (Cloudflare Pages, static; build tested, upload not tested)

```sh
cd apps/web && PUBLIC_API_URL=https://api-staging.example bun run build
cp ../../infra/cloudflare/web/_headers ../../infra/cloudflare/web/_redirects dist/
bunx wrangler@4 pages deploy dist --project-name managie-web-staging
```

- Update `infra/cloudflare/web/_headers`: the CSP `connect-src` must include your API URL (replace or add `https://*.run.app`).
- Cloudflare Pages free plan: 500 builds/month, 20 000 files, 25 MiB/file (verified 2026-12-19, developers.cloudflare.com/pages/platform/limits). Cloudflare's free-plan commercial-use terms are **UNVERIFIED** for a commercial SaaS — read the Self-Serve Agreement; if in doubt, serve the same static `dist/` from Cloud Run or R2 + CDN. Do **not** use Vercel Hobby (non-commercial) or GitHub Pages (no commercial SaaS).

### 3.5 Marketing (Next.js; container build not tested)

```sh
docker build -f infra/Dockerfile.marketing -t managie-marketing:local .
docker run -p 3000:3000 -e PUBLIC_API_URL=https://... managie-marketing:local
```

Then deploy the image to Cloud Run with `min-instances 0`, `max-instances 1`, `memory 512Mi`. `config/site.json` holds identity, socials and prices; `bun run gen` regenerates `packages/config` before building. Demo CTA uses the `/app` redirect to `NEXT_PUBLIC_APP_URL/home?demo=1`.

### 3.6 Desktop and APK releases (build locally; not tested on device)

```sh
cd apps/web && PUBLIC_API_URL=https://api.managie.ma bun run build
cd ../desktop && bun run tauri build            # unsigned installers; document SmartScreen/Gatekeeper warning
cd ../mobile && bunx expo export --platform android --output-dir dist
# signed release build: eas build -p android --profile production (needs Expo account + keystore)
```

Host installers/APK on a public **binaries-only** GitHub releases repo or R2 bucket (files only, no source). Desktop CSP allows `https://*.run.app` and `https://*.pages.dev` in addition to `managie.ma`; the API URL is read at runtime. Mobile reads `EXPO_PUBLIC_API_URL` at build time.

- Desktop local runtime check (2026-12-19): debug binary rebuilt against fresh `apps/web/dist`, launched on the local display for 8 s — process stayed alive, no stderr, `outbox.db` WAL created under `~/.local/share/ma.managie.desktop`. Window was not visually inspected.
- Mobile Android runtime: Maestro flows in `apps/mobile/e2e/maestro/` (demo login, POS cash sale, navigation + logout) run in CI job `mobile-android-maestro` on an Android 35 emulator. Not run locally (no Android SDK/emulator/Maestro installed); first CI run not yet observed. Local `expo export --platform android` succeeds (Hermes bundle, 7.4 MB).

### 3.7 Custom domain switch later

1. `👉 YOU DO THIS`: buy `managie.ma`, add the zone in Cloudflare, set nameservers at the registrar.
2. Create DNS records: `app` → Pages project, `api` → Cloud Run domain mapping, `@`/`www` → marketing.
3. Update `PUBLIC_API_URL`, `PUBLIC_WEB_URL`, `PUBLIC_MARKETING_URL`, `CORS_ORIGINS` in GitHub Variables and `config/site.json`, rebuild web/marketing, redeploy.
4. Rebuild desktop/mobile with the new API URL (desktop CSP already allows `*.managie.ma`).

### 3.8 GitHub protections (run once where `gh` is installed; not run here — `gh` is not installed)

```sh
gh auth login
gh api -X PATCH repos/ManagieMA/managiema --input - <<'EOF'
{"security_and_analysis":{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"}}}
EOF
gh api -X PUT repos/ManagieMA/managiema/branches/main/protection --input - <<'EOF'
{"required_status_checks":null,"enforce_admins":false,"required_pull_request_reviews":null,"restrictions":null,"allow_force_pushes":false,"allow_deletions":false}
EOF
```

Release tag on green `main`: `v1.0.0-rc4` (older `v1.0.0-rc1` tag was not rewritten). Security scans run in `.github/workflows/security.yml` on push/PR/weekly: gitleaks full history, `bun audit` gate (fails on high/critical), RustSec audit, Trivy repo + API image, ZAP baseline (report only).

## 4. Smoke tests, rollback, restore

**Smoke (staging, tested locally):**

```sh
bun tools/api-smoke.ts                    # against PUBLIC_API_URL; creates throw-away businesses
curl -fsS $API/healthz && curl -fsS $API/readyz && curl -fsS $API/v1/meta
```

Production workflow runs read-only checks only (`/healthz`, `/readyz`, `/v1/meta`) to avoid test data.

**Rollback API (tested as printed command, not executed on Cloud Run):**

```sh
gcloud run revisions list --service managie-api-production --region europe-west1
gcloud run services update-traffic managie-api-production --region europe-west1 --to-revisions=<PREV>=100
```

**Backup (script syntax-tested; backup workflow not run):** `.github/workflows/backup.yml` runs daily at 02:30 UTC, dumps with `pg_dump` custom format, encrypts with AES-256-CBC/PBKDF2 (`BACKUP_PASSPHRASE`), uploads to `s3://$R2_BUCKET/db/`. Set an R2 lifecycle rule to expire `db/` objects after 30 days. Manual run:

```sh
DATABASE_URL=... BACKUP_PASSPHRASE=... R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=... \
  bash infra/scripts/backup-db.sh
```

**Restore (not tested against a real R2 backup — drill it on a scratch database first):**

```sh
DATABASE_URL='postgres://...scratch...' BACKUP_PASSPHRASE=... R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... \
R2_SECRET_ACCESS_KEY=... R2_BUCKET=... bash infra/scripts/restore-db.sh
# or a local file: bash infra/scripts/restore-db.sh ./backups/managie-<stamp>.dump.enc
```

Restore uses `--clean --if-exists` (destructive to the target) and ends with a business count + API health check. **This replaces Neon's paid PITR:** Neon Free has only 6 h instant restore and no backup schedules (verified 2026-12-19, neon.com/docs/postgres/backup-restore/backups).

## 5. Free limits, alerts and upgrade ladder

| Service | Free limit | Verified | 70% alert | Price when you pass it |
| --- | --- | --- | --- | --- |
| Neon Free | 100 CU-hours/project/month, 1 GB storage/project, 5 GB transfer, scale-to-zero after 5 min, 100 projects | 2026-12-19 (neon.com/faqs/free-plan-limits-and-quotas) | `bun run usage` (neon_cu_hours, neon_storage_gb, neon_egress_gb) | Neon Launch: usage-based, $0.106/CU-hour compute, $0.35/GB-month storage (official docs 2026-12-19); compute suspends at quota, storage writes fail — data is not deleted |
| Cloudflare R2 | 10 GB-month storage, 1M Class A ops, 10M Class B ops, free egress | 2026-12-19 (developers.cloudflare.com/r2/pricing) | `r2_storage_gb`, `r2_class_a`, `r2_class_b` | Standard storage $0.015/GB-month, Class A $4.50/M, Class B $0.36/M |
| Cloud Run | 2M requests, 180k vCPU-seconds, 360k GiB-seconds per month; **billing card required**; free egress 1 GB from North America (EU egress may bill — UNVERIFIED) | 2026-12-19 (docs.cloud.google.com/free/docs/free-cloud-features) | `cloud_run_requests`, `cloud_run_vcpu_seconds`, `cloud_run_gib_seconds` | Pay per use beyond free tier; tier-1 request price **UNVERIFIED** — check cloud.google.com/run/pricing. Set a 1 EUR budget alert |
| GitHub Actions (private repo) | 2,000 Linux-equivalent minutes/month, 500 MB artifacts; macOS minutes count ×10 | 2026-12-19 (docs.github.com/billing/concepts/product-billing/github-actions) | `gh_actions_minutes` | GitHub Pro $4/month (3,000 minutes) or extra minutes at listed rates |
| Cloudflare Pages | 500 builds/month, 1 build at a time, 20,000 files | 2026-12-19 (developers.cloudflare.com/pages/platform/limits) | build count in Pages dashboard | Pro plan — price on cloudflare.com/plans |
| Apple / Google stores | not free | 2026-12-19 | — | Apple $99/year, Google Play $25 one-time (sources in section 2) |

`bun run usage` reads limits from `infra/free-limits.json` and your reported numbers from the git-ignored `.ai/usage.json`, and exits 2 when any service reaches 70%. **Tested:** script runs and prints the table; live provider API polling is **not implemented** (no free API tokens by default — fill `.ai/usage.json` from the consoles weekly).

**Upgrade ladder (in order, with triggers):**

1. **Neon Launch** when storage > 700 MB, compute > 70 CU-hours/month, or you need PITR/no pausing with paying customers.
2. **Domain `managie.ma` + business email** when you start invoicing customers (or before store listings).
3. **API `min-instances 1` or `max-instances` > 4** when p95 cold-start or CPU seconds > 70% of free tier.
4. **Apple Developer + Google Play** when PWA/APK distribution limits sales or customers ask for stores.
5. **Desktop code signing** (Windows EV / Apple Developer ID) when installers trigger SmartScreen/Gatekeeper warnings for customers.
6. **Payment gateway** (Payzone/CMI) when bank-transfer friction costs more than gateway fees — get written quotes first.
7. **Monitoring/log retention** (Sentry paid, Cloud Logging retention) when you need > 30 days or team access.
8. **Paid CDN/WAF features, replicas, larger compute** when traffic exceeds free Cloud Run/Cloudflare or load tests show saturation.

**Scale checkpoints (from the README scaling summary):** 1k/10k/100k/1M user prices are **UNVERIFIED** until quotes are obtained; what breaks first is Neon free compute/storage, then Cloud Run CPU seconds.

## 6. Getting paid in the free phase

**Bank transfer first (implemented; billing matrix tested with `BILLING_PROVIDER=mock`; no real bank transfer tested):**

1. Shop opens **Billing** in the web app, picks a plan, chooses bank transfer: the app creates a gapless manadie invoice `MG-YYYY-NNNNNN` (HT/TVA/TTC, seller identity from `SELLER_*`) and shows the unique payment reference and your `BILLING_BANK_RIB` / beneficiary / bank name.
2. Shop transfers the amount with the reference. You confirm the receipt in **Admin billing** (`/admin/billing`, allowed for `PLATFORM_ADMIN_EMAILS`) or import a bank-statement CSV matched on the reference.
3. The prepaid period activates; reminders go out at T−7, T−1, T+1, T+7 (email + WhatsApp share link). After expiry + `BILLING_GRACE_DAYS`, the shop becomes **read-only**; data and exports are never deleted.
4. Mobile and desktop sell nothing in-app: they show plan status only (no prices, no payment links) to stay inside store rules.

**Invoice contents (verify with your accountant — CGK art. 145 items):** sequential gapless number, seller identity (raison sociale, ICE 15 digits, IF, RC, Patente, CNSS, address), date, customer identity + ICE, description, quantity, unit price, TVA rate and amount split HT/TVA/TTC, total in words FR/AR, payment reference. Legal/tax points verified on tax.gov.ma 2026-12-18 in earlier research — **re-check with your accountant/lawyer before go-live**.

**Questions for your accountant:** Is SaaS a "service" for auto-entrepreneur (200 000 MAD ceiling)? Which TVA rate and filing period apply? Which mentions are mandatory on B2B invoices? When should a gateway replace bank transfer?

**Gateway later:** `PaymentProvider` + `HostedGatewayProvider` adapters exist for `payzone` and `cmi`; webhook HMAC verification, replay protection, refunds, idempotency and reconciliation are implemented and tested with mocks (`bun run test:billing`). Sandbox/live gateway tests are **not done**. Payzone/CMI fees, onboarding and recurring support are **UNVERIFIED** — get written quotes. Stripe is not available to Moroccan-registered businesses (verified 2026-12-18, stripe.com/global).

## 7. Go-live checklist and owner fill-in

**Checklist:**
- [ ] `bun run verify` green locally and CI green on `main`.
- [ ] `👉 YOU DO THIS`: create accounts in section 2; add GitHub variables/secrets; create Neon DB and Cloud Run secrets.
- [ ] First staging deploy + `bun tools/api-smoke.ts` against staging (`DEMO_MODE=true` allowed on staging only).
- [ ] Run one real backup (`workflow_dispatch` on the backup workflow) and restore it into a scratch Neon branch; check business count.
- [ ] Buy domain or accept provider subdomains; update CSP `connect-src` and `config/site.json`; rebuild and redeploy web/marketing/desktop/mobile.
- [ ] `bun run doctor --launch` and fill every empty launch value below.
- [ ] Tax/legal review by your accountant; legal pages (privacy, terms, notices) show real identity and host.
- [ ] Set Cloud Run budget alert (1 EUR), R2 lifecycle expiry (30 days), Neon keep-alive not needed (scale-to-zero is automatic, verified 2026-12-19).
- [ ] Mobile: Play Store account + signed APK on public releases repo; iOS via PWA until Apple account exists.
- [ ] Run `bun run usage` weekly and top up `.ai/usage.json` from provider consoles.

**Owner fill-in table (also in `config/site.json`; empty values hide the field):**

| Field | Where | Your value |
| --- | --- | --- |
| Raison sociale, forme juridique, capital | `config/site.json` → `legal` | |
| ICE (15 digits), IF, RC, Patente, CNSS | `legal` + `SELLER_*` secrets | |
| RIB, banque, bénéficiaire | `BILLING_BANK_*` env | |
| Adresse, téléphone, e-mail support | `site.json` → `brand` | |
| WhatsApp business number | `brand.whatsapp` | |
| X, Instagram, Facebook, LinkedIn, TikTok, YouTube, Telegram | `site.json` → `social` | |
| Plan prices (DH/month) | `site.json` → `plans` (default 0 / 299 / 799 — confirm) | |
| Directeur de publication, hébergeur | `legal` | |
| Later: Apple / Google / signing / gateway accounts + API keys | GitHub Secrets / Secret Manager | |

**Tested in this repo:** local build/tests, `bun run check` (17 steps incl. docs budget + security static), API smoke (69 checks, incl. credit policy/limit, atomic PIN lockout, year-based sale refs), migration 0005 append-only triggers verified against local Postgres, web e2e audit, desktop Rust tests (26) + debug launch on local display, Android Hermes export, gitleaks v8.30.1 via podman (0 leaks), `bun audit` gate (0 high/critical, 6 moderate), Trivy 0.77 fs via podman (0 HIGH/CRITICAL vulns/misconfigs), `/metrics` token check (401/401/200; 404 in production without token), `usage` and `check:docs` scripts, backup/restore script syntax.
**Not tested here:** real Cloud Run/Cloudflare/Neon deploy, real R2 backup/restore, Docker/Trivy image build scan (no Docker locally; podman fs scan only), payment gateway sandbox, physical printer/scanner, Android emulator Maestro flows and iOS device runs, ZAP baseline and security CI workflow execution on GitHub (no `gh`), desktop window visual content.

## Ticket, impression et paiement par QR (à vérifier par le propriétaire)

**Impression (non vérifiable sans matériel)**
- Dans **Paramètres → Impression**, ajoutez chaque imprimante (58/80 mm thermique ou A5/A4), choisissez l'imprimante par défaut de l'appareil et la secours entreprise, puis **Imprimer un test**.
- Vérifiez sur une vraie imprimante : largeur 58 mm (384 points) et 80 mm (576 points), coupe, tiroir-caisse (broche/impulsion), densité, arabe (chemin raster 1-bit), QR lisible au téléphone, Code128 scannable. Réglages dans le profil si le papier sort décalé (largeur imprimable en points).
- Connexions : l'application de bureau (Tauri) envoie le raster via TCP 9100, USB ou série ; le web et le mobile utilisent la boîte de dialogue du système / le partage (PDF, texte WhatsApp). **Bluetooth thermique mobile : non implémenté** (module natif ESC/POS requis).
- Aucune imprimante configurée : le ticket s'ouvre dans la boîte de dialogue du navigateur (PDF/impression) ; une panne d'imprimante ne bloque jamais la vente.

**Page de paiement publique (gratuite)**
1. `bun tools/build-pay.ts` produit `apps/pay/dist` (index.html, app.js, styles.css, `_headers` CSP stricte, `_redirects`). Déployez ce dossier sur un hébergement statique gratuit (Cloudflare Pages / Netlify) — même compte que le site.
2. Définissez `PUBLIC_PAY_URL=https://pay.votre-domaine` (HTTPS obligatoire en production) et ajoutez cette origine à `CORS_ORIGINS` de l'API ; reconstruisez la page avec `PUBLIC_API_URL=https://api.votre-domaine`.
3. Les QR déjà imprimés encodent l'ancien domaine : gardez une redirection 301 de l'ancien domaine vers le nouveau (`/p/*` conservé). Ne changez pas le domaine sans redirection.
4. `PAY_MOCK_WEBHOOK_SECRET` reste un secret serveur ; la passerelle de test est **désactivée en production**. Sans passerelle réelle, gardez `pay_provider=manual`.

**Encaissement (modèle A livré, gratuit)**
- Renseignez le **RIB** de la boutique (Paramètres → Entreprise). Le client scanne le QR d'un ticket à crédit, copie la référence `PAY-…`, fait le virement puis déclare « J'ai payé » (justificatif optionnel, ré-encodé côté page, 512 Ko max). Le propriétaire reçoit une notification (cloche + SSE), vérifie le compte bancaire et confirme dans `GET /v1/pay-attempts?status=declared` → `POST /v1/pay-attempts/{id}/confirm`. Le statut n'affiche jamais « Payé » avant cette confirmation.
- Les paiements en ligne sont listés à part (`GET /v1/ticket-payments?source=online`) et **n'entrent jamais dans le tiroir ni dans le rapport Z**. Rapprochez les virements du relevé bancaire avec la référence ; aucun rapprochement automatique de versement/frais n'est encore implémenté.

**Passerelle automatique (modèle B — décisions du propriétaire)**
- Il faut un **compte marchand** auprès d'une banque/PSP marocaine et un contrat écrit (tarifs, délais de versement, KYC). Candidats cités par la presse/blogs, **à vérifier auprès d'eux (docs, sandbox, frais, settlement) — UNVERIFIED** : CMI (via votre banque, e-commerce + PayByMail), Payzone (liens de paiement), YouCan Pay (3,9 % + 2 DH annoncés), NAPS (abonnement + commission, ePay / Pay by Link).
- managie.ma **ne doit pas détenir ni transférer l'argent des clients** sans licence (Bank Al-Maghrib / statut PSP) ou contrat avec un établissement agréé. Modèles licites : (1) chaque boutique branche **sa propre** passerelle avec ses identifiants ; (2) un PSP/agrégateur agréé avec sous-marchands ; (3) virement avec confirmation manuelle (livré). Ne saisissez jamais de données carte : uniquement des pages hébergées/redirigées (périmètre PCI minimal).
- Pour brancher une vraie passerelle : ajouter un adaptateur serveur (checkout → URL hébergée, webhook signé + secret dédié, polling de réconciliation des webhooks perdus) sur le modèle de la passerelle `mock` (`/v1/pay/webhook/{provider}`, `POST /v1/pay/mock/{token}/{id}/confirm` montre le chemin signé). Aucun adaptateur réel n'est livré ici.
- **Juridique (à faire valider par votre avocat/comptable)** : mentions légales du ticket (ICE, IF, RC, Patente), TVA due à la date de vente quel que soit le paiement, CGV/retours, politique de confidentialité loi 09-08 (la page ne montre que le ticket courant), conservation des justificatifs, et traitement des remboursements `refund_due`.

**Limites connues de cette version** : pas de push Web/iOS (SSE + notifications en base uniquement) ; le rappel WhatsApp de crédit en retard n'ajoute pas encore le lien de paiement ; maquette/aperçu et golden visuels vérifiés, mais aucune imprimante physique, passerelle réelle, ni iOS/Android appareil n'a été testé ici ; Lighthouse n'a pas été exécuté localement.

