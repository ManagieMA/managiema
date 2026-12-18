# Runbook — operating managie.ma

Short, practical procedures. Deeper explanations are in `docs/SHIPPING_GUIDE.md`.

## Daily (5 minutes)
1. Open the uptime monitor: API `/healthz` and `https://app.managie.ma` must be green.
2. Open Sentry: check new errors.
3. Open `/admin/billing`: confirm pending transfers after checking the bank app; send WhatsApp reminders for expiring shops.

## Weekly
1. Check Google Cloud billing against budget.
2. Review support WhatsApp messages; answer within 24 h.
3. Check failed payments and webhook errors in `/admin/billing`.
4. Check database storage growth.

## Monthly
1. **Accounting:** `/admin/billing` → "Exporter pour le comptable (CSV)" + bank statement → send to accountant; declare and pay TVA.
2. **Backups:** restore the latest backup to a fresh database; run `PUBLIC_API_URL=<staging> bun tools/api-smoke.ts`; write the date and result in `docs/ship/PROGRESS.md`.
3. **Dependencies:** `bun update`, `cargo update`, then `bun run check`, `cargo test --workspace`, `bun run build`. Commit and push if green.
4. **Renewals:** check domain, Apple, store fees dates.
5. **Costs:** update `docs/COSTS.md` if a price changed.

## Deploy
- Staging: merge to `main` → `.github/workflows/deploy.yml` builds and deploys staging, then runs `tools/api-smoke.ts` on staging.
- Production: create a tag `v1.0.0-rc1` (or later) → production job waits for manual approval in the `production` environment → deploys and smoke tests. Example: `git tag v1.0.0-rc1 && git push origin v1.0.0-rc1`.
- Migrations run automatically inside the API at boot (`sqlx::migrate!`). Migrations are additive; never edit an applied file.
- **Before production deploy:** confirm the database backup/PITR exists.

## Rollback
1. Traffic rollback (instant): `gcloud run services update-traffic managie-api-production --region <region> --to-revisions=<PREVIOUS_REVISION>=100`
2. Web rollback: Cloudflare Pages → Deployments → previous deployment → "Rollback".
3. If a migration caused the problem: restore the database from PITR into a new instance, point `DATABASE_URL` to it, redeploy the previous API revision. Never hand-edit production tables.

## Incident: API down
1. Check Cloud Run logs and the database provider status page.
2. If the last deploy is the cause → traffic rollback.
3. If the database is the cause → check connections/locks; fail over/restore per provider docs.
4. Post an update on the status page; tell affected pilot shops on WhatsApp.
5. After recovery: write a short timeline in `docs/ship/PROGRESS.md`.

## Incident: wrong money / invoice
1. Stop manual changes; take a database snapshot.
2. Reproduce with the billing test (`bun run test:billing`) on staging.
3. Issued invoices are immutable by database trigger. Corrections use credit notes/refunds, never edit an issued invoice.
4. Refund in `/admin/billing` (partial/full) and, for card payments, in the gateway console too.

## Incident: subscription read-only complaints
- A shop in read-only after grace can still read data and export. Renew from `/billing` (transfer or card) or confirm the transfer in `/admin/billing`; access returns immediately.
- Never delete customer data for non-payment.

## Webhook problems
- 401: check `BILLING_WEBHOOK_SECRET`, raw body, clock sync (±300 s tolerance).
- `amount_mismatch`: amount differs from invoice TTC; check the bank statement; if the difference is accepted (fees/partial), confirm manually in admin (audited).
- Duplicate events are ignored safely; out-of-order events cannot downgrade a paid payment.

## Emergency contacts
- Database provider status page; hosting provider status page; gateway support phone/email (fill in after onboarding).

## Key commands (repo root)
```bash
bun run check                 # fast quality gate
bun run build                 # full build + placeholder/secret scan
cargo test --workspace        # backend tests
bun run test:billing          # billing matrix (API with mock provider on :8080)
bun tools/api-smoke.ts        # API integration smoke (needs API)
bun tools/e2e-web.ts          # web audit + screenshots (needs API + web)
bun infra/load/load-probe.ts  # load probe
bun run doctor --launch       # missing owner configuration
```
