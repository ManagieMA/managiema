# Audit — managie.ma legacy code

Date: 2026-12-15. Branch: `rewrite/universal`. Base commit audited: `274f256` (`main`).
Scope: entire tracked repository except `.git/`; extracted brand assets were inventoried by folder/file count, not individually rendered.

## Verification performed

```sh
git --version                 # git version 2.56.1
node -v                       # v26.14.0 (Node 26 LTS line)
bun install --frozen-lockfile --ignore-scripts   # 83 packages installed
bun run typecheck             # passed, no output
bun test                      # 4 pass, 0 fail, 33 assertions
bun run build                 # Vite 8.3.8 build passed; dist/web_app/index.js 120.24 kB
bun audit                     # 1 high: ws 8.22.0/8.21.0 via @cloudflare/vite-plugin and miniflare
```

`gitleaks`, `semgrep`, `osv-scanner`, `gh`, `corepack`, `npm` and `pnpm` were absent at audit time. A manual `git log --all -p | grep` for key/secret patterns found no committed secret values. No `.env` file is present or tracked.

## Product

managie.ma is currently a **French-first Moroccan stock-management dashboard** plus a **multilingual marketing site**. README states the product is for Moroccan shops to "track stock, sales, invoices and suppliers in one place" (`README.md:3`). The dashboard is a read-mostly viewer over demo/Supabase data; business CRUD is not implemented. The marketing site describes four tools: stock, sales & invoices, customers & suppliers, and reports.

## Stack and versions

| Area              | Legacy version/fact                                                                        | Source                                           |
| ----------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Package           | `web-app@1.0.0`, private, ESM                                                              | `package.json:1-7`                               |
| Runtime           | React 19.3.1, React DOM 19.3.1 (declared `^19.2.0`)                                        | installed `bun.lock`, `package.json`             |
| Tooling           | Vite 8.3.8, TypeScript 5.9.3, `@vitejs/plugin-react` 6.3.0                                 | installed `bun.lock`                             |
| Backend           | Hono 4.13.18 on Cloudflare Workers, D1, `@cloudflare/vite-plugin` 1.69.0, Wrangler 4.160.1 | `package.json`, `wrangler.jsonc`, install output |
| Auth SDK (legacy) | `@freebuff/auth@0.1.0` (exact)                                                             | `package.json:14`                                |
| BaaS              | `@supabase/supabase-js` 2.120.0                                                            | installed `bun.lock`                             |
| Tests             | Bun 1.4.5, Miniflare 5.20261110.0-beta                                                     | install/test output                              |
| CSS               | Hand-written CSS (`src/client/style.css`, `src/marketing/marketing.css`); no UI kit        | file inventory                                   |
| Fonts             | Google Fonts CDN: Outfit, Inter, Cairo                                                     | `index.html`, `app.html`                         |
| CI/Docker         | None found                                                                                 | repository inventory                             |

Official Node release data confirms Node 26 is the current LTS line; the local `v26.14.0` is acceptable (`https://nodejs.org/en/about/previous-releases`). Corepack was removed in Node 25+, so pnpm must be installed directly rather than via `corepack enable`.

## How it runs today

- `bun install` → `bun run dev` (Vite binds `0.0.0.0`).
- Dev middleware maps `/app*` to `app.html`, `/` to a 302 `/fr`, and other clean paths to `index.html` (`vite.config.ts:5-37`).
- Production builds two HTML entries and a Worker bundle; `scripts/postbuild.mjs` removes dotfiles and source maps from `dist/`.
- Deployment config: Cloudflare Workers Assets (`wrangler.jsonc`) plus `deploy.json` (entrypoint `dist/web_app/index.js`, assets `dist/client`, SPA fallback).
- Without Supabase env vars, the dashboard uses `src/client/data.ts`. With them, it reads all business tables directly from the browser and saves settings to `app_settings`.

## Folder map

| Path                                       | Contents                                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `index.html`, `app.html`                   | Marketing and dashboard HTML entries                                                                                       |
| `public/`                                  | Existing favicons, icons, OG images, `robots.txt`, `sitemap.xml`, `site.webmanifest`, `logo.svg`                           |
| `src/client/`                              | Dashboard React SPA: `main.tsx`, `store.ts`, `data.ts`, `i18n.ts`, `icons.tsx`, `Logo.tsx`, `style.css`                    |
| `src/marketing/`                           | Marketing SPA: `App.tsx`, `pages.tsx`, `components.tsx`, `content.ts`, `context.ts`, `i18n/{fr,ar,en}.ts`, brand SVGs, CSS |
| `src/worker/`                              | Cloudflare Worker: `index.ts` (routing/auth wrap), `app.ts` (Hono API), `auth.ts` (Auth), `db.ts` (D1 notes)               |
| `src/shared/types.ts`                      | `Note`, `Session` types                                                                                                    |
| `supabase/schema.sql`, `supabase/seed.sql` | Demo schema/RLS/storage and seed rows                                                                                      |
| `tests/app.test.ts`                        | Worker notes API tests with Miniflare D1                                                                                   |
| `docs/rewrite/`                            | Master prompt and rewrite documents                                                                                        |
| `packages/brand/assets/`                   | Extracted brand zip: app-icons 6, favicon 10, png 117, social 24, svg 20, webp 117                                         |

## Data model

Supabase/Postgres tables (`supabase/schema.sql`): `products`, `movements`, `sales`, `invoices`, `clients`, `suppliers`, `top_sales`, `app_settings`. All use `text` primary keys except `top_sales.name`. There is no `user_id`, `tenant_id`, organisation, ownership or audit column. Seed data is demo-only (`supabase/seed.sql`).

Separate D1 table (`src/worker/db.ts`): `notes(id TEXT PK, owner_sub TEXT NOT NULL, content TEXT NOT NULL, created_at INTEGER, updated_at INTEGER)` with index on `(owner_sub, created_at DESC, id DESC)`.

`app_settings` is a single global JSON blob upserted at id `default` (`src/client/store.ts:147-165`).

## External services, environments, deployment

- Supabase project URL/anon key via `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (`.env.example:3-4`); public by design. Storage bucket `managie`, public read, anon insert (`supabase/schema.sql:106-116`).
- Legacy auth on the Worker used `@freebuff/auth` when `FREEBUFF_CLIENT_ID` and `APP_ORIGIN` were set; optional `FREEBUFF_ISSUER` (`src/worker/auth.ts:4-10,24-45`). Not configured in the repo.
- Cloudflare Workers/D1: D1 binding `DB` uses placeholder id `00000000-0000-0000-0000-000000000000` (`wrangler.jsonc:13-15`). No environment-specific config or deploy workflow exists in the repo.
- No payments SDK, email provider, analytics, Sentry, push provider, SRI, or bot-protection service is integrated. README contains operational notes about Moroccan payment providers, not an implemented payment flow (`README.md:54-61`).
- `siteUrl = 'https://managie.ma'` and `appHref = '/app'` (`src/marketing/content.ts:26-27`). No bundle identifier, URL scheme, App Links file or store metadata was found; assumption for rewrite: `ma.managie.app`.

## Test coverage

`tests/app.test.ts` covers only the Worker notes API: unauthenticated 401s, owner isolation, foreign/missing Origin 403s, malformed/oversized bodies 400/413, missing DB 503, local-preview identity gating. It does **not** cover the marketing site, dashboard, i18n, Supabase client, settings persistence, SEO, accessibility, headers or CSP.

## Code quality and performance

- `src/client/main.tsx` is a monolith combining state, data mapping, settings and every screen; no route-level splitting.
- No zod or runtime validation for dashboard settings; numeric settings are stored as strings.
- Supabase loads all eight tables in parallel on mount; no pagination, filtering, memoisation or retry/error UI.
- Marketing mockups ship sample HTML tables; all strings live in large per-locale dictionaries.
- No error boundaries, structured logging, observability, skeleton states, offline handling or rate limiting.
- Dependency ranges are loose (`^`) and `miniflare` is a beta pin; `bun audit` reports one high-severity `ws` advisory.

## UX problems by screen

| Screen                             | Problems                                                                                                                                                                                  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard shell                    | Sidebar state only; search and notification bell have no behaviour; user identity hardcoded; no auth gate; no skip link; modal focus not trapped.                                         |
| Accueil                            | "Nouvel article" does nothing; KPI deltas hardcoded; dates remain French strings in all locales; logo download uses `/logo.svg`; alert/movement/sales links only navigate within the SPA. |
| Rapports                           | Single top-sales bar list; no filters or date range.                                                                                                                                      |
| Produits / Inventaire              | Read-only tables; no search, filter, sort, pagination, create, edit or delete.                                                                                                            |
| Catégories                         | Derived only from loaded products; no management.                                                                                                                                         |
| Fournisseurs / Clients             | Read-only; no contact or detail flow.                                                                                                                                                     |
| Mouvements                         | Read-only; no stock adjustment capture.                                                                                                                                                   |
| Alertes                            | "Commander" is a badge, not an action.                                                                                                                                                    |
| Ventes / Factures                  | Read-only; no create, payment, status change or export.                                                                                                                                   |
| Paramètres                         | Seven categories exist, but only appearance/language/settings blob work; team and notification recipients are hardcoded; save is silent and unvalidated.                                  |
| Marketing home/tools/about/pricing | Real tools and real monthly prices exist; annual pricing, payment/VAT/cancellation and company legal data are placeholders. Sample data is labelled as sample data.                       |
| Marketing contact                  | Form opens `mailto:`; no server submission, spam protection, rate limit or confirmation record. WhatsApp and response-time are placeholders.                                              |
| Legal pages                        | Explicit legal placeholders; no approved legal text.                                                                                                                                      |
| 404                                | Present in-app; no custom static 404 asset.                                                                                                                                               |

## Dead code / unused features

- Worker notes API, D1 `notes` table and `Note`/`Session` types are tested but unused by the dashboard.
- `public/logo.svg` is downloaded by the dashboard but marketing uses inline brand SVGs; several public icon files are referenced only by manifests/HTML.
- Search, notifications bell, "Nouvel article", "Commander", auto-threshold, notification toggles and team settings have no downstream behaviour.

## Marketing facts available in repo (no invention)

- Tools: `stock`, `sales`, `customers`, `reports` (`src/marketing/content.ts:4-13`).
- Prices: Essentiel 0, Pro 299, Business 799 ( monthly, DH/MAD ) (`src/marketing/content.ts:18-23`; French FAQ in `src/marketing/i18n/fr.ts`).
- Email: `contact@managie.ma` appears in i18n contact/FAQ copy.
- Site URL `https://managie.ma`; app path `/app`; locales `fr`, `ar`, `en` (`src/marketing/content.ts:1-35`).
- No testimonials, real client logos or real business metrics were found. All dashboard figures are demo/sample data and are labelled as such in marketing.
- WhatsApp, social URLs, company legal IDs, annual pricing, payment methods, VAT/cancellation terms, response time and legal text are explicitly `[PLACEHOLDER: …]` in the i18n files.
