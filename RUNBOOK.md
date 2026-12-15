# Runbook

## Local dev

```sh
cd ~/Projects/managiema
export PATH="$PWD/.tools/pnpm10/bin:$PATH"   # if using local pnpm shim
node .tools/pnpm10/bin/pnpm.cjs install --frozen-lockfile --ignore-scripts --prefer-offline --store-dir .pnpm-store
```

### API (Cloudflare Worker / D1 local)

```sh
pnpm --filter @managie/api dev
# or: node .tools/pnpm10/bin/pnpm.cjs --filter @managie/api dev
```

Set `apps/api/wrangler.toml` `database_id` to a real D1 id before remote deploy. For local dev, Wrangler uses local D1.

### Marketing

```sh
pnpm --filter @managie/marketing dev
```

### Expo app

```sh
pnpm --filter @managie/app dev        # expo start
pnpm --filter @managie/app web         # web
pnpm --filter @managie/app android     # requires Android SDK/emulator
pnpm --filter @managie/app ios         # macOS only / EAS workflow
```

## Quality gates

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm check
pnpm build
```

## Deploy (owner actions)

- **Marketing (Next):** deploy `apps/marketing` to Vercel/Cloudflare/Node host with `NEXT_PUBLIC`/server env as needed. Ensure security headers from `next.config.ts` are preserved.
- **API (Worker):** `pnpm --filter @managie/api exec wrangler deploy --config wrangler.toml` after setting real D1 id and secrets (`APP_ORIGIN`, optional `API_BEARER_TOKEN`, `AUTH_USER_SUB`).
- **Expo web:** `pnpm --filter @managie/app build:web` outputs `apps/app/dist`.
- **Mobile:** configure EAS project/credentials, then `eas build --profile preview|production`. iOS requires Apple credentials.

## Rollback

- No production migration performed by this rewrite. Legacy behavior remains in previous commits/legacy code.
- For Worker deploy rollback: redeploy previous Worker version via Cloudflare dashboard/Wrangler.
- For D1 schema: migrations must be additive/reversible; take backup before applying.

## Incident checks

- API health: `GET /api/health` returns `{"ok":true}`.
- API session: `GET /api/session` returns mode/user/database.
- Confirm security headers present on API and marketing responses.
- Confirm no secrets in logs. Rotate credentials if exposure suspected.
