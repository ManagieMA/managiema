# managie.ma

Stock management dashboard for Moroccan shops: track stock, sales, invoices and suppliers in one place.

## Features

- **Overview**: stock value, items in stock, stock alerts and sales of the day.
- **Catalog**: products, categories and suppliers.
- **Stock**: inventory, movements and low-stock alerts.
- **Sales**: sales, customers and invoices.
- **Settings popup**: company, stock, sales & VAT, notifications, team and language, with a categorized side menu.
- **Languages**: French, English and Arabic (right-to-left layout for Arabic).

## Tech stack

- React 19 + TypeScript + Vite for the interface.
- Hono on Cloudflare Workers with D1 for the private API.
- CSS design system in `src/client/style.css` (no UI framework).

## Getting started

```sh
bun install
bun run dev
bun run typecheck
bun test
bun run build
```

Open the URL printed by Vite. The dev server binds to `0.0.0.0` so Cloud previews work.

## Project structure

```
public/logo.svg        standalone managie.ma wordmark logo
src/client/main.tsx    app shell, pages, settings popup
src/client/style.css   design system and responsive rules
src/client/i18n.ts     French, English and Arabic translations
src/client/data.ts     demo catalog, sales and stock data
src/client/icons.tsx   inline icon set
src/client/Logo.tsx    wordmark logo component
src/worker/            Hono API, auth and D1 schema
src/shared/types.ts    API types shared by browser and server
tests/                 Worker API tests (local D1 through Miniflare)
```

## Status

The dashboard uses client-side demo data for now; nothing is written to D1 yet.
Settings and the selected language are kept in memory for the demo.
The Worker API (notes example) is kept in place for future data persistence.
