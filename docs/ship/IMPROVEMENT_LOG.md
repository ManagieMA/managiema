# Improvement Log — 7 Core Jobs

Only numbers in `evidence/web-audit.json` (Playwright on 2026-12-18) and logs listed are instrumented measurements. "Before" values marked "observed" come from code review/screenshots at baseline and are not timings; no pre-fix timing run was instrumented. This is stated so the numbers are not oversold.

| # | Job (cashier / owner) | Before | After (measured) | Proof |
|---|-----------------------|--------|------------------|-------|
| 1 | Know today's sales, cash and credit at a glance | Home summary empty or looping; no drawer cash; no yesterday delta (observed). | 5 KPI cards with real values (e.g. 756,50 DH sales, 0,00 DH drawer, 418,50 DH credit, 9 296,00 DH stock, 6 alerts); summary requests in 2 s: 2; no request loop; 0 skeletons left. | `evidence/web-audit.json` flows.kpis |
| 2 | Ring up a cash sale fast | Date-driven data gaps and non-sticky pay button on narrow screens (observed). | Exact-cash sale: 2 taps, 139 ms add-to-cart, 474 ms total-to-receipt; receipt includes total. Sticky pay bar on mobile widths. | `evidence/web-audit.json` flows.posSale; screenshots |
| 3 | Remind a debtor politely on WhatsApp | No reminder; debtors mixed in list (observed). | 2 taps to reminder; link `https://wa.me/212612456321?text=Bonjour Supérette Nour, votre solde est de 336,50 DH. Merci de régler dès que possible. Bonne journée.` | `evidence/web-audit.json` flows.reminder |
| 4 | Close the register with confidence | Close dialog blind (observed). | Expected 246,00 → counted 246,00 → écart 0,00 in Z report; expected shown before counting on web and mobile. | `evidence/web-audit.json` flows.closeRegister |
| 5 | Trust reports (sales, TVA, ageing, valuation) | Reports empty due to date contract bug (observed). | All report blocks populated with real data in FR light/dark and AR; date-only bounds accepted by API (200), empty range 400, invalid date 400. | `evidence/screens/` reports; `tools/api-smoke.ts` 54/54 |
| 6 | Manage company identity and logo | Logo endpoints 404 (observed). | 204 empty → PUT PNG 204 → GET 200 image/png → invalid 400 → DELETE 204 → GET 204. | `evidence/logo-api-test.log` |
| 7 | Sell from a phone with native tools | Mobile had a web build path; no scan, favourites or haptics (observed). | Native-only config; typecheck passes; Android Hermes bundle exports (1 bundle, 7.4 MB); camera scan, favourites and haptics implemented. Device behaviour not measured. | `evidence/mobile-export.log` |

## Efficiency and quality gates
- API smoke: 54 checks, 54 passed, 0 failed.
- Web audit: 31 page checks, 0 console errors, 0 overflow issues, 0 flow errors.
- Build output scan: 19 files, 4 secret values checked, 0 placeholders, 0 leaks.
- Static check: 15 steps passed; Rust workspace tests exit 0; desktop tests 26/26.
