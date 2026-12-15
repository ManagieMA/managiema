# managie.ma

Stock management dashboard for Moroccan shops: track stock, sales, invoices and suppliers in one place.

## Pages

- `/` — public landing page (French): features, steps, pricing in DH and contact.
- `/app` — the dashboard.

## Features

- **Overview**: stock value, items in stock, stock alerts and sales of the day.
- **Catalog**: products, categories and suppliers.
- **Stock**: inventory, movements and low-stock alerts.
- **Sales**: sales, customers and invoices.
- **Settings popup**: appearance, company, stock, sales & VAT, notifications, team and language, with a categorized side menu.
- **Themes**: light, dark and auto mode, plus six accent colors (emerald, ocean, violet, amber, ruby, graphite). The choice is saved in the browser, and a quick light/dark button sits in the top bar.
- **Languages**: French, English and Arabic (right-to-left layout for Arabic).
- **Storage**: Supabase Postgres tables and a storage bucket, with local demo data as fallback.

## Tech stack

- React 19 + TypeScript + Vite for the landing page and the interface.
- Hono on Cloudflare Workers for auth and the private API.
- Supabase for data storage (`@supabase/supabase-js`).
- CSS design system in `src/client/style.css` and `src/client/landing.css` (no UI framework).

## Getting started

```sh
bun install
bun run dev
bun run typecheck
bun test
bun run build
```

Open the URL printed by Vite. The dev server binds to `0.0.0.0` so Cloud previews work.

## Supabase setup

1. Create a project on https://supabase.com.
2. In the SQL Editor, run `supabase/schema.sql`, then `supabase/seed.sql`.
3. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from Project Settings → API.
4. Restart the dev server or rebuild.

Without these values the app runs on the local demo data in `src/client/data.ts`.
When Supabase is configured, the dashboard reads all tables and saves settings to `app_settings`.
The storage bucket is named `managie` (public read).

> Security: the demo policies allow the anon role to read and write all tables.
> Before production, connect Supabase Auth and replace them with owner-based policies.

## Payments in Morocco (short notes)

- Stripe is not available for companies registered in Morocco.
- CMI no longer signs new merchant contracts (since November 2024). Sign with a licensed acquirer (NAPS, M2T / Chaabi Payment, Attijari Payment, CDM Pay, Damane Cash, Lana Cash, Al Filahi Cash, Saham Paiements); CMI processes the cards behind them.
- Aggregators with simple onboarding and payment links: YouCan Pay, ChariPay, NAPS ePay.
- Cash and bank transfer remain common: Cash Plus, Wafacash, Barid Cash, bank transfer (virement).
- Typical documents: RC, ICE, tax identifier, statutes, manager ID, bank account certificate (RIB).
- Recurring subscriptions: check that the acquirer supports card tokenization, or send payment links each month.

## Project structure

```
index.html               landing page entry
app.html                 dashboard entry
public/logo.svg          standalone managie.ma wordmark logo
src/client/landing.tsx   landing page
src/client/landing.css   landing page styles
src/client/main.tsx      app shell, pages, settings popup
src/client/style.css     dashboard design system
src/client/store.ts      Supabase client, data loading, settings saving
src/client/i18n.ts       French, English and Arabic translations
src/client/data.ts       demo catalog, sales and stock data
src/client/icons.tsx     inline icon set
src/client/Logo.tsx      wordmark logo component
src/worker/              Hono worker, auth and D1 notes API
src/shared/types.ts      API types shared by browser and server
supabase/schema.sql      tables, row level security, storage bucket
supabase/seed.sql        demo rows
tests/                   Worker API tests (local D1 through Miniflare)
```

## Status

The dashboard uses Supabase when configured and local demo data otherwise.
The Worker notes API is kept in place for future features and tests.
