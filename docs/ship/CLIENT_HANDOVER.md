# Client Handover

## What you receive
- Web app (`apps/web`), marketing site (`apps/marketing`), desktop shell (`apps/desktop`), mobile app (`apps/mobile`), Rust API and shared packages.
- Local dev stack: `bun run dev` (API :8080, web :5173, marketing :3000, desktop, mobile; embedded PostgreSQL on :54329).
- Verification evidence: `docs/ship/evidence/`.

## Before first launch
1. Install Bun 1.4.5+, Rust toolchain and platform desktop libraries (see `README` / CI workflow).
2. Copy `.env.example` to `.env` or run `bun run setup`; fill production values. `config/env.manifest.json` lists every variable and its format.
3. Run `bun run doctor --launch` to check the environment, then `bun run check`, `bun run build`.
4. Set production secrets: `JWT_SECRET`, `DATABASE_URL`, `DEMO_MODE=false`, public URLs. Never commit `.env`.
5. Mobile: create an Expo account token, set `EXPO_PUBLIC_API_URL` to your API, run `eas build` with `apps/mobile/eas.json` (`preview`/`production`). Configure Apple and Google store credentials.
6. Desktop signing and installer packaging: use `bunx tauri build` on each OS; configure signing certificates for distribution.

## Demo data and credentials
- Demo tenant: `00000000-0000-7000-8000-000000000001`, reachable with `POST /v1/auth/demo` **only when** `DEMO_MODE=true`.
- Any real login uses your own registered account (email + password) created via `POST /v1/auth/register` or the web/mobile register screen. No production credentials are stored in the repository; demo data resets daily.

## 10-minute demo script (web, FR)
1. Login screen (0:00) — show brand and demo entry.
2. Home dashboard (0:30) — 5 KPIs: today sales, drawer cash, credit, stock value, alerts.
3. POS (1:30) — open register, add "Café Dubois 250g", exact cash, show receipt and change due.
4. Customers (3:30) — overdue-first list, open a debtor, send WhatsApp reminder (2 taps).
5. Documents (5:00) — open the sale receipt, show invoice number and share/print.
6. Reports (6:00) — sales chart, payment methods, TVA, stock valuation, ageing.
7. Settings (7:30) — company identity, ICE validation, TVA rates with effective dates, logo upload.
8. Close register (9:00) — expected vs counted, écart, Z report.
9. Mobile (9:30 if device available) — camera scan, favourites, offline queue banner.

## UAT checklist
- [ ] Login, logout, switch business on web and mobile.
- [ ] Create a product with barcode/price/TVA; scan it on mobile; add to cart.
- [ ] Sell cash with change due; check receipt total and change.
- [ ] Split payment (cash + card) and credit sale with customer (debt increases).
- [ ] Hold and resume a ticket.
- [ ] Credit note reduces customer debt, ageing and TVA report.
- [ ] WhatsApp reminder link opens with correct balance and polite text in FR/AR/EN.
- [ ] Close register shows expected, difference and Z report.
- [ ] Upload/remove company logo; verify print/PDF header (where printing available).
- [ ] Reports show data for today and a custom range; exports work.
- [ ] Offline sale on mobile queues and syncs when back online.
- [ ] Arabic switches layout to RTL; dark mode is readable.

## Release notes (this sprint)
- Fixed broken daily summary and request loop; reports now use Casablanca calendar dates.
- Added company logo API and Settings support.
- Added overdue-first customers with one-tap WhatsApp reminders.
- Added expected-cash and live-difference to register close and Z reports.
- Fixed customer/payment data omissions, tender/change accounting, credit note impact, demo-mode gate.
- Web: KPI grid, sticky POS pay bar, table wrapping, copy fixes, FR/AR/EN labels.
- Mobile: native-only build, camera barcode scan, favourites, haptics.
- Added API smoke tests, Playwright audit, and CI workflow.

## Known limitations
- Mobile has not been run on an emulator or device in this environment; verify camera, haptics and offline sync on hardware.
- iOS builds need macOS and Apple credentials; use the CI macOS job or EAS.
- Desktop window and installers were not launched here; shell tests pass.
- CI workflow has not been executed yet.
- CSV/JSON exports, logo upload through the browser UI, and 768/1920 px layouts are not covered by the automated audit.
- Real thermal printers, payment gateways, WhatsApp Business API, email and push are not connected.

## Support and training outline (FR)
1. Premier démarrage : connexion, création de l'entreprise, ICE et TVA.
2. Catalogue : produits, codes-barres, prix, TVA, stock initial.
3. Caisse : ouverture, vente, paiements mixtes, crédit client, tickets en attente, clôture.
4. Clients : soldes, relances WhatsApp, règlements.
5. Factures : numérotation, partage, notes de crédit.
6. Rapports : ventes, TVA, valorisation du stock, créances.
7. Application mobile : scan, favoris, mode hors ligne.
8. Sauvegarde et support : où trouver les journaux, comment signaler un problème.
