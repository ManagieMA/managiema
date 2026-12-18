# Bugs found and fixed

Each entry lists severity, symptom, fix and proof.

## P0 — Daily summary broken and infinite request loop
- Symptom: Home and Reports showed empty data or refetched `/v1/reports/summary` without end; client sent millisecond timestamps and parsed dates in the device timezone.
- Fix: `apps/web/src/lib/format.ts` and `apps/mobile/src/lib/format.ts` return stable `YYYY-MM-DD` Casablanca dates (`startOfTodayIso`, `startOfDayIso`). API `parse_bound` in `crates/api/src/routes/reports.rs` accepts RFC 3339 or date-only values and maps date-only to 00:00 Casablanca with `managie_domain::time::start_of_casablanca_date` (unit test `date_only_boundary_uses_casablanca_midnight`).
- Proof: `evidence/api-smoke.log` (date-only 200, empty range 400, invalid 400); `evidence/web-audit.json` (`summaryRequestsIn2s: 2`, `noRequestLoop: true`, real KPI values); `evidence/final-check-tests.log`.

## P0 — Customer list and payment queries omitted columns
- Symptom: API selected a reduced column set; UI read missing fields (debt/ageing/payment data), giving wrong balances.
- Fix: column lists in `crates/db/src/catalog.rs` and `crates/db/src/sales.rs` include every field the API schema returns.
- Proof: `evidence/api-smoke.log`; workspace tests; web audit shows credit owed `418,50 DH` from real ageing data.

## P0 — Tender and change accounting
- Symptom: change and credit shortfall could be computed on the wrong base, and over-payment by non-cash was not rejected consistently.
- Fix: server resolves tenders net of change and derives credit shortfall itself; web and mobile POS use the same resolution rule and reject non-cash over-payment.
- Proof: workspace tests; POS flow in `evidence/web-audit.json` (`tapsForExactCash: 2`, receipt includes total 46,00 DH).

## P0 — Credit notes ignored in debt, ageing and TVA
- Symptom: issuing a credit note did not reduce customer debt, ageing buckets or TVA totals for reports.
- Fix: credit notes are included as negative documents in debt, ageing and TVA queries (`crates/db/src/documents.rs`, `crates/db/src/reports.rs`).
- Proof: workspace tests; summary/TVA values visible in Reports screenshot.

## P1 — Demo login open regardless of configuration
- Symptom: `/v1/auth/demo` reachable without checking configuration.
- Fix: gated by `DEMO_MODE` in `crates/config/src/lib.rs` and `crates/api/src/routes/auth.rs`; returns 404 when disabled.
- Proof: `evidence/api-smoke.log`; config change committed.

## P1 — Business logo endpoints missing
- Symptom: Settings logo GET/PUT/DELETE returned 404/405.
- Fix: DB functions in `crates/db/src/auth.rs`, handlers in `crates/api/src/routes/businesses.rs` (validates PNG/JPEG magic bytes, 1 MiB base64 cap, `Permission::SettingsManage`, idempotent DELETE), routes registered in `main.rs` and OpenAPI.
- Proof: `evidence/logo-api-test.log` (204 → PUT PNG 204 → GET 200 image/png → invalid 400 → DELETE 204 → GET 204) and `evidence/api-smoke.log`.

## P1 — Home dashboard gaps and wrong copy
- Symptom: no drawer cash KPI, no yesterday comparison, "Stock négatif" copy on every restock item, cramped 5-column layout, no mobile 2-column grid.
- Fix: KPIs include expected drawer cash and yesterday delta; copy keys `home.productsInStock`/`home.restockHint` in FR/AR/EN; responsive KPI grid in `apps/web/src/styles.css`; same KPIs on mobile home.
- Proof: `evidence/web-audit.json` flows (`kpis` values and labels); screenshots in `evidence/screens/`.

## P1 — Customers not prioritised and no WhatsApp reminder
- Symptom: overdue customers mixed in list; no quick reminder.
- Fix: overdue-first ordering on web+mobile; polite pre-filled `wa.me` reminder per locale; `pos.mixed` label added in all locales.
- Proof: `evidence/web-audit.json` (`reminder.url` is a valid `wa.me` link with polite French text, 2 taps).

## P1 — Close register showed no expected cash or difference
- Symptom: cashier had to close blind.
- Fix: expected cash and live difference shown in the close dialog, "use expected" button, Z-report shows expected/counted/difference on web and mobile.
- Proof: `evidence/web-audit.json` (`closeRegister` expected 246,00 → counted 246,00 → écart 0,00).

## P1 — Mobile shipped web target and lacked native POS features
- Symptom: `app.config.ts` declared `web` platform, `react-native-web` and web scripts existed, web branches in layout/state. No barcode scan, no favourites, no haptics.
- Fix: removed web platform/scripts/deps and web code paths; added `expo-camera` scan modal, per-business favourites, haptic feedback; Android Hermes export passes (`evidence/mobile-export.log`).
- Proof: `bun run typecheck` (mobile) and `expo export --platform android` exit 0. Device UI not run (no emulator/SDK).

## P1 — Web audit found layout overflow and clipped pay action
- Symptom: horizontal overflow on narrow screens and pay button below the fold.
- Fix: CSS additions in `apps/web/src/styles.css` (sticky `.pos-pay-sticky`, wrapped cart on <=1080 px, table `.mono` nowrap, mobile paddings).
- Proof: `evidence/web-audit.json` 31 pages, 0 overflow issues, 0 console errors.

## P2 — Mobile date helpers and missing "Mixte" label
- Fix reflected in both formatters and FR/AR/EN locales; covered by typecheck and web audit.
