# Findings — Web

## Verified by running (`evidence/web-audit.log`, `evidence/web-audit.json`, `evidence/screens/`)
- 31 page checks across FR/AR/EN, light/dark, 1280 px desktop and 390 px mobile: 0 console errors, 0 page errors, 0 horizontal overflows.
- Screenshots saved in `evidence/screens/` (35 PNG files); reviewed for home, reports, POS, customers, settings, documents, AR home/POS/customers, dark home, 390 px home/POS/customers.
- Home KPI row shows 5 cards with real API data: 756,50 DH today sales / 0,00 DH drawer / 418,50 DH credit / 9 296,00 DH stock value / 6 alerts. Summary requests in 2 s: 2 (no refetch loop), 0 skeletons left.
- POS exact-cash sale: 2 taps, 139 ms add-to-cart, 474 ms total-to-receipt; receipt includes total and WhatsApp share action.
- WhatsApp reminder: 2 taps, `https://wa.me/212612456321?text=Bonjour Supérette Nour, votre solde est de 336,50 DH. Merci de régler dès que possible. Bonne journée.`
- Close register: expected 246,00 -> counted 246,00 -> écart 0,00 in Z report.
- Settings logo flow covered by API test (204 empty, PUT PNG, GET 200, DELETE 204); the web audit reported no console errors on Settings.
- Marketing (production build): `/fr`, `/ar`, `/en` 200, `/app` 307 to `http://127.0.0.1:5173/home?demo=1`, `/fr/contact` 200, `/api/contact` returns 400 on invalid payload, no `PLACEHOLDER` in HTML, `<title>` present. Evidence: `evidence/marketing-check.log`.

## Not verified
- CSV/JSON export buttons in Reports were not clicked in Playwright.
- 768 px and 1920 px screenshot widths were not captured in this run (390 px and 1280 px were).
- Logo upload through the browser Settings UI was not driven by Playwright (API tested directly).
- Real printer output and WhatsApp handoff were not executed.

## Remaining observations (P2)
- `Dialog` close button in `packages/ui-web/src/index.tsx` uses a hardcoded French `aria-label="Fermer"` instead of a localized label.
- Wide tables on 390 px scroll inside their card; the scroll hint is subtle.
