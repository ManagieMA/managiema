# Cost model — managie.ma

All prices are estimates based on public pricing pages checked on **2026-12-18**
(URLs below). Prices change: re-check before you buy. Amounts are in USD unless
noted; 1 USD ≈ 10 MAD is only a rough mental conversion — check the real rate.

Assumptions used in the tables:
- Each active shop makes **300 API requests/day** (POS sales, product lookups, reports).
- Each shop stores **2 MB/year** of business data (products, sales, documents) — most shops use far less.
- Peak traffic is **5× the average** for POS bursts.
- Free tiers are used where their terms allow commercial use.

## Verified price anchors (2026-12-18)
| Service | Price / limit | Source |
| --- | --- | --- |
| Cloudflare free plan | $0; DNS, CDN, TLS, DDoS; commercial use permitted; no SLA | https://www.cloudflare.com/plans/ |
| Cloudflare Pages | Free; unlimited requests, 20,000 files, 25 MiB/file | https://developers.cloudflare.com/pages/platform/limits/ |
| Cloudflare Workers | Free 100,000 requests/day | https://developers.cloudflare.com/workers/platform/pricing/ |
| Cloudflare R2 | Egress free; storage $0.015/GB-month (new PAYG $0.0185 from 2027-01-01) | https://developers.cloudflare.com/r2/pricing/ |
| Google Cloud Run | Free 180,000 vCPU-s + 360,000 GiB-s + 2M requests/month; then pay per use | https://cloud.google.com/run/pricing |
| Neon Postgres | Free 100 CU-h/month, 2 CU max, 6 h history; Launch/Scale usage-based | https://neon.com/pricing |
| Supabase | Pro $25/month: 8 GB DB, 250 GB egress, 100 GB storage, 7-day backups; PITR add-on (price in checkout) | https://supabase.com/pricing |
| Google Cloud SQL Postgres | $0.0413/vCPU-hour + $0.007/GiB-hour | https://cloud.google.com/sql/pricing |
| Fly.io | Free $5 usage/month after card; pay as you go after | https://fly.io/docs/about/pricing/ |
| Railway | Free $5 credit; Hobby $5/month minimum; Pro $20/month minimum | https://railway.com/pricing |
| Render | Free 512 MB not for production; Starter $9/month; paid Postgres from $6/month | https://render.com/pricing |
| Expo EAS | Free: 15 Android + 15 iOS builds/month; Starter $19/month; Production $199/month | https://expo.dev/pricing |
| Sentry | Free Developer plan; paid plans on pricing page | https://sentry.io/pricing/ |
| Resend email | Free 3,000/month (100/day); Pro $20/month 50k | https://resend.com/pricing |
| Apple Developer Program | $99/year | https://developer.apple.com/support/compare-memberships/ |
| Google Play Console | $25 one time | https://support.google.com/googleplay/android-developer/answer/6112435 |
| .ma domain | ~89–129 MAD/year (registrar examples) | https://registre.ma/prestataire/prestataires |

## Monthly cost by user tier (estimates)

| Item | 100 users | 1,000 users | 10,000 users | 100,000 users | 1,000,000 users |
| --- | --- | --- | --- | --- | --- |
| API (Cloud Run) | $0 (free tier) | $0–5 | $15–40 | $120–350 | $1,000–3,000 |
| Postgres | $0 (Neon free) | $0–19 | $25–70 | $200–700 | $1,500–6,000 |
| Database storage | <1 GB | ~2 GB | ~20 GB | ~200 GB | ~2 TB (included in DB tiers; extra storage billed) |
| Web + marketing hosting (Cloudflare Pages) | $0 | $0 | $0 | $0 | $0–20 (Workers if needed) |
| CDN/DNS/WAF (Cloudflare) | $0 | $0 | $0 | $0–25 | $20–200+ (business/enterprise if needed) |
| Backups / PITR | $0 | $0–20 | $25–60 | $100–400 | $800–2,500 |
| Object storage (R2) | $0 | <$1 | $1–3 | $5–20 | $20–100 |
| Email (Resend) | $0 | $0 (3k/mo) | $0–20 | $20–100 | $200–1,000 |
| Sentry | $0 | $0–26 | $26–80 | $80–300 | $300–1,500 |
| Uptime + status page | $0 | $0 | $0–10 | $10–50 | $50–200 |
| EAS (mobile builds) | $0 | $19 | $19–199 | $199–500 | $199–1,000 |
| Store fees (yearly, monthly share) | ~$10 | ~$10 | ~$10 | ~$10 | ~$10 |
| Domain | ~$1 | ~$1 | ~$1 | ~$1 | ~$1 |
| **Estimated total / month** | **~$10** | **~$40–120** | **~$150–400** | **~$700–2,000** | **~$4,500–15,000+** |
| Cost per user / month | ~$0.10 | ~$0.04–0.12 | ~$0.015–0.04 | ~$0.007–0.02 | ~$0.005–0.015 |

**These are estimates, not quotes.** At 1M users the numbers depend on which
plan/contract you negotiate and on real request volume; measure with
`infra/load/load-probe.ts` and your provider dashboards, and re-run this table
with real numbers each quarter.

## Revenue check (rough)
- Pro 299 DH/month and Business 799 DH/month are the seeded prices (owner
  decides). At 1,000 paying shops on Pro: 299,000 DH/month gross TTC, before
  TVA, gateway fees (0 with transfer, ~2 % assumed with card) and tax.
- One-time yearly costs to plan for: Apple 99 USD, domain ~100 MAD, Google Play
  25 USD (first year only).

## What to watch
- Google Cloud budget alerts at 20 / 50 / 100 USD.
- Database connection count and slow queries.
- Cloud Run request count and error rate.
- Email bounce rate and daily limits.

Sources for every figure are the URLs in the table above; items not listed
there are marked UNVERIFIED in `docs/SHIPPING_GUIDE.md`.
