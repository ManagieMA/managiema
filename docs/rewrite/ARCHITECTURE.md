# Target architecture

## Principles

One strict-TypeScript monorepo; one brand/design system; shared schemas and i18n; typed contracts end-to-end; validation at every boundary; proven stable versions; automated checks; no clever maintenance traps.

## Repository layout

```text
apps/
  app/          Expo Router universal app (iOS, Android, Web)
  marketing/    Next.js App Router marketing site (FR/AR/EN)
  api/          Hardened Hono/Cloudflare Worker (existing notes API + typed contracts)
packages/
  brand/        Unmodified brand zip assets, tokens.ts, Tailwind preset, CSS variables
  ui/           Cross-platform NativeWind design-system components
  api-client/   zod schemas, typed clients for Worker API and Supabase contract
  i18n/         fr/ar/en JSON dictionaries + typed keys + Intl formatters
  config/       tsconfig bases, ESLint/Prettier, Tailwind preset, shared test config
  testing/      shared Vitest/Playwright/Maestro helpers (added when needed)
legacy/         Original Vite/React/Worker code, untouched until owner approves deletion
.github/workflows/ CI
```

## Runtime topology

```text
iOS / Android / Web app (Expo Router)
  ├─ TanStack Query + zod-validated api-client
  ├─ Zustand (local UI state only)
  ├─ SecureStore (native tokens) / httpOnly cookies (web)
  └─ packages/ui + packages/brand tokens + packages/i18n

Next.js marketing (SSG/SSR)
  ├─ next-intl FR/AR/EN, same tokens/i18n/zod schemas
  ├─ typed tool content generated from repo facts
  └─ contact route handler with zod + rate limit + honeypot

apps/api (Cloudflare Worker + Hono + D1)
  ├─ /api/health, /api/session, /api/notes* (preserved contract)
  ├─ strict origin/CORS, rate limits, body limits, idempotency keys
  └─ no PII in logs; security headers

Supabase (fixed external contract)
  ├─ business tables + storage bucket `managie`
  ├─ owner-scoped RLS and private storage after migration
  └─ typed client in packages/api-client; no service key on any client
```

## Routing and data flow

- App routes are file-based under `apps/app/app/`; tab bar for ≤5 primary areas, stacks inside tabs, sheets for create/edit. Web adds `md`+ sidebar/multi-column layout using the same screens/components.
- Marketing routes are `/[locale]/...` with `fr` default and `ar` RTL. `/` redirects to `/fr`.
- `apps/api` keeps the existing D1 notes contract. Business data stays in Supabase but is accessed through a zod-typed repository with owner-scoped RLS; writes that need server secrets go through `apps/api`.
- Every boundary (forms, API bodies/responses, URL params, deep links, push payloads, env) is parsed with zod. Components receive hooks/pure functions, not business logic.

## Security boundaries

- Secrets: only in provider/CI secrets; `.env.example` names only; gitleaks pre-commit and CI; no `EXPO_PUBLIC_*` secrets.
- Auth: reuse OIDC/bearer auth on API where sound; PKCE on device; short-lived tokens, rotating refresh, server revocation, re-auth for sensitive actions; account deletion/export.
- Authorization: deny by default; owner checks server-side for every object; supabase RLS uses `auth.uid()`.
- Web: nonce CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy, frame-ancestors none, COOP/CORP where compatible, explicit CORS, CSRF for cookie mutations, no open redirects.
- Native: SecureStore, HTTPS only, minimal permissions, safe deep links, reduced exported components, release shrinking, no console logs.
- Observability: Sentry-ready PII scrubbing, route error boundaries, structured logs without PII.

## Quality gates

`pnpm check` = Prettier check + type-aware ESLint + `tsc --noEmit` in every workspace + Vitest unit/component tests + contrast test + gitleaks.
`pnpm build` = app web export + marketing build + API Worker build.
CI adds Playwright/axe, Lighthouse CI, `pnpm audit`, gitleaks, CodeQL/semgrep, then EAS build on main/tags.

## Decisions

See `docs/rewrite/adr/` for ADRs covering monorepo, Expo/NativeWind pairing, API, Supabase, marketing, i18n, auth, branding and security headers.
