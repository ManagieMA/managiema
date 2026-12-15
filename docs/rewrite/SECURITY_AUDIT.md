# Security audit — legacy code

Date: 2026-12-15. Target: OWASP ASVS L2 (web/API), OWASP MASVS (mobile). This is a **pre-rewrite** audit; nothing here is claimed fixed.

## Verification performed / limits

- `bun audit` → `1 vulnerability (1 high)`: `ws@8.22.0, 8.21.0` via `@cloudflare/vite-plugin > ws` and `miniflare > ws` (GHSA-37g9-w4hg-h9qr).
- `bun run typecheck`, `bun test`, `bun run build` passed (see `AUDIT.md`).
- Manual secret grep over working tree and `git log --all -p` found **no committed secret values**. No `.env` exists or is tracked. `gitleaks`/`semgrep`/`osv-scanner` were not installed; they are CI requirements for the rewrite.
- No mobile app exists yet, so MASVS items are **forward requirements**.

## Findings

| ID   | Severity          | Location                                                                                | Risk / one-sentence exploit                                                                                                                                                                                             | Fix                                                                                                                                                                                                       |
| ---- | ----------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S-01 | **Critical**      | `supabase/schema.sql:77-104`                                                            | RLS is enabled but `anon` has `select` and `for all using (true) with check (true)` on all eight business tables; anyone with the public anon key can read, modify or delete every tenant's data (IDOR/BOLA by design). | Add owner column, backfill, drop demo policies, create `auth.uid()`-scoped policies; move writes behind an authorized API or RLS; rotate keys if this schema was ever used with real data. See SQL below. |
| S-02 | **Critical**      | `supabase/schema.sql:106-116`                                                           | Bucket `managie` is public and `anon` may insert objects with `bucket_id='managie'`; an attacker can upload arbitrary files (including HTML/SVG) and read public objects.                                               | Make bucket private, allow uploads only for authenticated owners under a `user_id/` prefix, enforce MIME/size, serve via signed URLs. See SQL below.                                                      |
| S-03 | **High**          | `src/worker/index.ts:13-16`, `src/client/store.ts:72-76`, `src/client/main.tsx:972-985` | The `/app` dashboard has no auth gate and reads/writes Supabase directly with the public anon key, so anyone can open the dashboard URL and access whatever anon RLS permits.                                           | Gate `/app` with the existing OIDC provider; move Supabase calls behind `apps/api` or strict RLS; deny by default.                                                                                        |
| S-04 | **High**          | `src/client/store.ts:147-165`, `supabase/schema.sql:71-75`                              | `app_settings` is a global row with id `default` and public write policy, so any anonymous visitor can overwrite every user's settings.                                                                                 | Replace with `(owner_id, key)` or per-user row, validate JSON with zod, restrict to authenticated owner.                                                                                                  |
| S-05 | **High**          | `package.json` + `bun audit`                                                            | High-severity `ws` DoS advisory is present through Cloudflare plugin/Miniflare; a malicious peer can exhaust memory via unbounded automatic pong responses.                                                             | Upgrade `ws` to `>=8.23.0` via pnpm overrides once compatible versions are verified; keep CI `pnpm audit`.                                                                                                |
| S-06 | **Medium**        | All HTML/Worker responses; `index.html`, `app.html`, `src/worker/index.ts`              | No CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors`, COOP/CORP; `index.html:13-18` loads third-party Google Fonts without CSP constraints.                               | Add nonce-based strict CSP in `apps/api`/Next middleware and static host config; self-host fonts; add header tests.                                                                                       |
| S-07 | **Medium**        | `src/worker/app.ts:22-28` and all public routes                                         | No rate limiting/lockout on auth, health, session or expensive endpoints; only an 8 KB body limit exists.                                                                                                               | Add per-IP/per-user Durable Object or KV rate limits, lockout on auth, pagination caps and idempotency keys.                                                                                              |
| S-08 | **Medium**        | `src/worker/app.ts` (no CORS config), `src/worker/auth.ts:61-66`                        | No explicit CORS allowlist; `APP_ORIGIN` is used for same-origin mutation checks but CORS policy is not asserted, so a deployment change could allow credentialed cross-origin reads.                                   | Set explicit `Access-Control-Allow-Origin` allowlist, `Vary: Origin`, no wildcard with credentials; test preflight.                                                                                       |
| S-09 | **Medium**        | `src/marketing/components.tsx` contact form                                             | Contact form only opens `mailto:`; no server-side validation, spam protection or rate limit, so abuse is untracked and input is unvalidated.                                                                            | Add zod schema on client+server, honeypot/Turnstile-style check, rate limit, safe mail transport with no secrets in client.                                                                               |
| S-10 | **Medium**        | `package.json:13-35`                                                                    | Most deps use `^` ranges and `miniflare` is a beta pin; supply-chain drift can introduce unreviewed code.                                                                                                               | Exact pins, committed pnpm lockfile, `onlyBuiltDependencies` allowlist, Renovate/Dependabot, CI audit.                                                                                                    |
| S-11 | **Low**           | `src/worker/index.ts:44-56`                                                             | Catch-all returns generic 503 but swallows the error without logging, masking configuration/security failures.                                                                                                          | Log structured, PII-free error metadata server-side; return generic client error; alert on repeated failures.                                                                                             |
| S-12 | **Low**           | `src/client/store.ts:106-168`, README "Security" note                                   | Silent `catch` falls back to demo data; users cannot distinguish setup failure, auth failure or attack.                                                                                                                 | Add typed errors and user-visible retry states; never silently degrade to unrelated data in production.                                                                                                   |
| S-13 | **Low**           | `src/client/main.tsx` settings fields                                                   | Numeric settings (`threshold`, `tva`, `dueDays`) are raw strings with no zod validation; malformed values can break calculations or be stored.                                                                          | zod schemas at form/API boundaries; coerce with `Intl`; reject oversized/invalid input.                                                                                                                   |
| S-14 | **Informational** | `.env.example:3-4`, `src/client/store.ts:72-76`                                         | Supabase URL/anon key are public by design; not a leak by themselves, but dangerous with S-01/S-02.                                                                                                                     | Keep env names only; never put service-role key in client; enforce RLS as the real boundary.                                                                                                              |
| S-15 | **Informational** | `tests/app.test.ts`                                                                     | Notes API has good owner scoping, same-origin checks, body limit and validation, but coverage omits rate limit, open redirect, CSP and Supabase authz.                                                                  | Keep tests and expand in rewrite; add security regression tests.                                                                                                                                          |

**Leaked secrets:** none found in tracked source or git history. If a Supabase service key or Auth secret was ever used outside the repo, rotate it in the provider; no value is recorded here.

## Required Supabase backend fixes (copy-pasteable)

The existing data has no owner column. Do **not** run destructive deletes. Apply a reversible migration after taking a provider backup. `[PLACEHOLDER: choose the owner email for existing demo rows]` must be resolved by the owner before backfill.

```sql
-- 1. Backup first (Supabase Dashboard -> Database -> Backups), then migrate.
alter table public.products add column if not exists owner_id uuid;
alter table public.movements add column if not exists owner_id uuid;
alter table public.sales add column if not exists owner_id uuid;
alter table public.invoices add column if not exists owner_id uuid;
alter table public.clients add column if not exists owner_id uuid;
alter table public.suppliers add column if not exists owner_id uuid;
alter table public.top_sales add column if not exists owner_id uuid;
alter table public.app_settings add column if not exists owner_id uuid;

-- 2. Backfill existing rows to one decided owner (replace the placeholder with a real user id).
-- update public.<table> set owner_id = '[PLACEHOLDER: existing owner user uuid]' where owner_id is null;

-- 3. Enforce ownership after backfill.
alter table public.products alter column owner_id set not null;
-- repeat for every table above

do $$
declare t text;
begin
  foreach t in array array[
    'products','movements','sales','invoices','clients','suppliers','top_sales','app_settings'
  ] loop
    execute format('drop policy if exists "demo anon read" on public.%I', t);
    execute format('drop policy if exists "demo anon write" on public.%I', t);
    execute format('drop policy if exists "owner read" on public.%I', t);
    execute format('drop policy if exists "owner write" on public.%I', t);
    execute format('create policy "owner read" on public.%I for select to authenticated using (owner_id = auth.uid())', t);
    execute format('create policy "owner write" on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
  end loop;
end $$;

-- 4. Private storage, owner-prefixed paths, no public anon insert.
update storage.buckets set public = false where id = 'managie';
drop policy if exists "managie public read" on storage.objects;
drop policy if exists "managie anon write" on storage.objects;
create policy "managie owner read" on storage.objects
  for select to authenticated
  using (bucket_id = 'managie' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "managie owner insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'managie' and (storage.foldername(name))[1] = auth.uid()::text);
```

`app_settings` should additionally drop the fixed `id='default'` convention; use one row per owner and validate the JSON blob in `apps/api`.

## Mobile MASVS forward controls (to implement in rewrite)

- HTTPS only; Android `usesCleartextTraffic=false` and network security config; iOS ATS defaults unchanged (ADR for no pinning).
- Tokens in `expo-secure-store`; no tokens in AsyncStorage/localStorage/logs/crash reports; web cookies `httpOnly; Secure; SameSite`.
- Android `allowBackup=false`, R8 enabled, no debuggable release, minimal exported components; iOS privacy manifest and required-reason APIs complete.
- Deep links/universal links validated against zod schemas and allowlisted paths; no untrusted WebView origins or JS bridges.
- No sensitive screenshots/logs; strip `console.*` in production; keep jailbreak/root as a server risk signal only.
- Account deletion and data export in-app (Apple 5.1.1(v) / Google Play).
