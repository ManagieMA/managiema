# Scaling — from first shop to 1,000,000 users

The Rust API is **stateless**: sessions are opaque bearer tokens stored in
Postgres, no server-side memory state is needed. That means you scale by
running more copies behind a load balancer and by making the database bigger —
not by rewriting the app.

## Measured baseline (2026-12-18, `docs/ship/evidence/load-test.json`)
One local `managie-api` + embedded Postgres, 8 concurrent workers, 12 seconds:

| Route | Requests | Errors | p50 | p95 | p99 |
| --- | --- | --- | --- | --- | --- |
| POST /v1/sales | 726 | 0 | 112.7 ms | 142.9 ms | 204.4 ms |
| GET /v1/reports/summary | 363 | 0 | 17.0 ms | 27.9 ms | 36.5 ms |
| GET /v1/products | 363 | 0 | 8.2 ms | 12.0 ms | 16.6 ms |
| GET /v1/billing/subscription | 362 | 0 | 8.7 ms | 12.4 ms | 16.6 ms |

Total: **1,814 requests in 12 s (~150 req/s), 0 errors**. Note: this is a local
test on one machine, not a network or cloud run. k6 is not installed here; the
probe uses Bun workers. A Cloud Run instance with concurrency 80 will behave
differently because of network latency, cold starts and database round-trips.
Re-measure on staging with a real database before relying on these numbers.

Killer detail: POST /v1/sales writes stock movements, stock levels, a sale, a
payment, the cash session and the audit log in one transaction. That is why it
is ~110 ms locally while reads are 8–36 ms. The first bottleneck will be
**database write concurrency**, then **connection count**.

## What breaks first (in order)
1. **Database connections** — each API instance holds a pool. Fix: a pooler
   (Neon/Supabase pooler, PgBouncer) and a smaller pool per instance.
2. **Database CPU/IO on writes** — add a bigger plan, then a read replica for
   reports; check indexes on `sales(business_id, created_at)` and
   `stock_movements(business_id, product_id)`.
3. **Report queries** (`/v1/reports/reports/*`) — add the read replica and a
   short cache for summary cards.
4. **API CPU** — raise Cloud Run `max-instances` and CPU first; the app is
   stateless.
5. **Rate limits** — the API already rate-limits requests; tune limits per IP
   and per token at the load balancer if needed.
6. **Postgres single-writer limit** — after 100k–1M active users, use a
   partition/shard plan or move large append-only tables (audit, sales lines)
   to partitioned tables, and serve reports from replicas.

## Scale ladder (turn the knobs)

| Users (active shops) | API instances | Database | Caching / extra | Est. cost/month | First thing to watch |
| --- | --- | --- | --- | --- | --- |
| 100 | Cloud Run 0–2, 1 vCPU, 512 MB (free tier) | Neon free / Supabase Free | none | ~$10 | nothing |
| 1,000 | 0–5, 1 vCPU, 1 GB | Neon Launch or Supabase Pro ($25) | Cloudflare CDN for web; pooler | ~$40–120 | connection pool size |
| 10,000 | 2–20, 1 vCPU, 1 GB | Supabase Pro / Neon Scale, PITR, pooler | read replica for reports; R2 for files | ~$150–400 | write latency on sales |
| 100,000 | 10–100, 2 vCPU, 2 GB | Bigger managed Postgres (or Cloud SQL 4–8 vCPU), PITR, 2 read replicas | summary cache, queue for reminders/jobs, object storage + CDN | ~$700–2,000 | report queries and backups |
| 1,000,000 | 50–300, 2–4 vCPU, autoscale | Sharded/replicated Postgres (or Aurora-class), partitioned large tables | dedicated cache/queue, analytics replica, negotiated plans | ~$4,500–15,000+ | Postgres write limit; move to partitioning + replicas |

Assumptions are listed in `docs/COSTS.md`. Prices come from the provider pages
verified on 2026-12-18 (see `docs/COSTS.md` for URLs).

## Knobs you can turn without code changes
- Cloud Run: `--min-instances`, `--max-instances`, `--cpu`, `--memory`, `--concurrency`.
- Environment: `DATABASE_URL` (pooler), `API_BIND`, `PLATFORM_ADMIN_EMAILS`.
- Cloudflare: cache rules, rate limiting, WAF.
- Database: compute size, storage, PITR retention, replicas, pooling.
- Billing: `BILLING_PROVIDER`, `BILLING_TVA_BP`, `BILLING_GRACE_DAYS`, `BILLING_TRIAL_DAYS`.

## Close to Morocco (latency and law)
- Region: EU (Paris `europe-west9` / Belgium `europe-west1` / Frankfurt). Cloud
  Run regions are documented at
  https://cloud.google.com/run/docs/locations (Verified on 2026-12-18).
- **CNDP / Law 09-08:** hosting personal data outside Morocco may need a prior
  declaration and a separate transfer-abroad request (form F-118). See
  https://www.cndp.ma (Verified on 2026-12-18). **Ask your lawyer before
  hosting real customer data.** Morocco-based hosting alternatives should be
  evaluated with your lawyer later.
- Background jobs: the API runs in-process jobs; if job work grows, split jobs
  into a separate Cloud Run job/worker using the same database. Jobs survive
  restarts because state lives in Postgres.
