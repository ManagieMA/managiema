# Runbook

## Local setup

```sh
cd ~/Projects/managiema
export PATH="$PWD/.tools/pnpm10/bin:$PATH"   # if pnpm is not installed globally
pnpm install --frozen-lockfile --ignore-scripts --prefer-offline --store-dir .pnpm-store
```

Node 26.14.0 and pnpm 10.15.1 are the tested toolchain. Node 25+ has no corepack.

## Quality gates

```sh
pnpm check                 # prettier check + type-aware eslint + tsc --noEmit + brand sync + api dry-run
pnpm test                  # vitest (domain, fixtures, i18n, brand contrast, api)
pnpm build                 # next build + expo web export + api dry-run
pnpm check:placeholders    # fails if build output contains placeholder text
pnpm check:secrets         # lightweight secret pattern scan (paths only)
```

## Run locally

```sh
# Marketing (http://localhost:3000)
pnpm --filter @managie/marketing dev
# Production check:
pnpm --filter @managie/marketing build && pnpm --filter @managie/marketing exec next start -H 127.0.0.1 -p 3000

# App (Expo web / native)
pnpm --filter @managie/app start
pnpm --filter @managie/app exec expo start --web
# Demo route: http://localhost:8081/home?demo=1 (marketing /app redirects here)

# API scaffold (local D1)
pnpm --filter @managie/api dev
```

## Runtime verification snippets

```sh
curl -sSI http://127.0.0.1:3000/fr | grep -iE 'content-security-policy|strict-transport|x-frame|x-content'
curl -sS -D - -o /dev/null http://127.0.0.1:3000/app        # 307 -> .../home?demo=1
curl -sS -X POST http://127.0.0.1:3000/api/contact \
  -H 'Content-Type: application/json' -H 'Origin: http://127.0.0.1:3000' \
  --data '{"name":"Test","email":"test@example.com","message":"Bonjour","company":"","locale":"fr"}'
```

## Deploy (owner actions)

- **Marketing:** deploy `apps/marketing` to a Node/Next-compatible host. Preserve the `proxy.ts` headers. Set `NEXT_PUBLIC_APP_URL` to the public app URL. Pages are dynamic because of the nonce CSP; do not force static export without changing the CSP design.
- **Expo web:** `pnpm --filter @managie/app build` outputs `apps/app/dist`. Serve with SPA fallback to `index.html`.
- **Native:** configure EAS project + credentials, then build preview/production. The bundle id is `ma.managie.app` (assumption). Add associated domains/asset links before publishing deep links.
- **API:** replace the placeholder D1 id in `apps/api/wrangler.toml`, set `APP_ORIGIN` and optional `API_BEARER_TOKEN`/`AUTH_USER_SUB` as Worker secrets, then `wrangler deploy --config wrangler.toml`. This Worker only serves the legacy notes contract; it is not the shop backend.

## Rollback

- App/marketing deploys: redeploy the previous provider deployment; no production database migration exists for the shop app.
- API scaffold: redeploy the previous Worker version. D1 migrations must stay additive/reversible; take a backup first.
- Legacy rollback reference: backup bundle `/home/medrinnn/Projects/managiema-backup-20261216.bundle` and tag `legacy-archive` (`2b9296f`). Restore only in a separate directory; do not force-push `main`.

## Incident checks

- API health `GET /api/health` returns `{"ok":true}` (notes Worker only).
- Confirm CSP/HSTS/security headers on marketing and API.
- Confirm no secrets in logs; rotate any exposed key in the provider.
- For suspected data loss on a device, export workspace data from Settings first; local data lives in AsyncStorage/localStorage and is not synced.

## GitHub protections (run when `gh` is available and authenticated)

`gh` is not installed on this machine. To enable secret scanning, push protection and a `main` protection rule:

```sh
gh api --method PATCH repos/:owner/:repo \
  -f 'security_and_analysis[secret_scanning][status]=enabled' \
  -f 'security_and_analysis[secret_scanning_push_protection][status]=enabled'
gh api --method PUT repos/:owner/:repo/branches/main/protection \
  -H 'Accept: application/vnd.github+json' \
  -F 'required_status_checks[strict]=true' \
  -F 'required_status_checks[contexts][]=Check, test and build' \
  -F 'enforce_admins=true' \
  -F 'required_pull_request_reviews[required_approving_review_count]=0' \
  -F 'restrictions=' \
  -F 'allow_force_pushes=false' \
  -F 'allow_deletions=false'
```

Replace `:owner/:repo` with the repository slug. The job context must match the CI job name in `.github/workflows/ci.yml`.
