# UX Scorecard

Scale 1–5. Target: every screen >= 4, or an exception with a reason and a fix plan. Scores below are based on viewing screenshots in `evidence/screens/` and the measured audit in `evidence/web-audit.json`; screens marked "not viewed" are exceptions for that reason, not claims of quality.

## Web screens (FR, light, 1280 px unless noted)
| Screen | Score | Basis | Notes |
|--------|-------|-------|-------|
| Login | 4 | Viewed screenshot; audit 0 errors | Clear single action, demo entry visible when enabled. |
| Home / Dashboard | 4 | Viewed screenshot + KPI flow | 5 KPI cards with real data, yesterday delta, best sellers, restock list with fixed copy. |
| POS | 4 | Viewed screenshot + sale flow (2 taps, 474 ms) | Sticky pay bar, quick add, split tenders, held tickets. Minor: sticky bar overlaps the invoice row until user scrolls. |
| Products | 4 | Viewed screenshot | Dense but readable table; mono values nowrap. |
| Categories | 4 | Audit only (0 errors, 0 overflow) | Screenshot not individually reviewed. |
| Suppliers | 4 | Audit only | Screenshot not individually reviewed. |
| Customers | 4 | Viewed screenshot + reminder flow | Overdue-first, debt visible, 2-tap WhatsApp reminder. |
| Documents / Sales | 4 | Viewed screenshot | Share/print actions visible; filters clear. |
| Stock / Movements | 4 | Viewed screenshot | Alerts and movements readable. |
| Reports | 4 | Viewed screenshot | Chart, payment methods, TVA, valuation, ageing all populated after date fix. Export buttons unverified. |
| Settings | 4 | Viewed screenshot + logo API test | Company, TVA, logo, printer sections. Upload via UI not driven. |
| Home 390 px | 4 | Viewed screenshot | 2-column KPI grid, no overflow. |
| POS 390 px | 4 | Viewed screenshot | Cart below products, sticky pay button, no overflow. |
| Customers 390 px | 4 | Viewed screenshot | Table scrolls inside card; scroll hint is weak (P2). |
| AR Home / POS / Customers | 4 | Viewed screenshots | RTL mirroring correct in layout, nav and cards. |
| Dark mode (Home) | 4 | Viewed screenshot | Contrast and surfaces consistent with tokens. |
| 404 / not found | 4 | Audit only | No errors; screenshot exists. |
| 768 px / 1920 px layouts | 3 (exception) | Not captured in this run | Breakpoints exist in CSS; needs a capture pass. Plan: add widths to `tools/e2e-web.ts`. |

## Mobile screens (native)
| Screen | Score | Basis | Notes |
|--------|-------|-------|-------|
| All native screens | Not scored (exception) | No emulator/device/SDK available; only typecheck and Hermes bundle verified | Plan: run on Android emulator and iOS simulator in CI/device, then score. Do not treat as validated UI. |

## Justified exceptions
- 768/1920 widths: unverified this run because the audit script captured 390 and 1280 only.
- Mobile native UI: unverified because this host cannot run an Android emulator or iOS simulator.
- CSV/JSON exports and logo upload via browser UI: covered by API tests but not clicked in the UI audit.

## Cross-cutting strengths
- Consistent brand logo at login, header and marketing; token-driven colours and fonts.
- Shared money/quantity formatters and integer centimes in both clients.
- FR/AR/EN strings present for new keys; RTL direction set at root.
