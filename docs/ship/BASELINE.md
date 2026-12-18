# Baseline

Captured before the ship sprint fixes on commit `571b177` (branch `main`).

## Environment
- Bun 1.4.5, Node 26.14.0, Rust/Cargo 1.100.0.
- Linux (Wayland). No Android SDK/emulator, no `adb`, no Maestro, no `gh`, no `xvfb`.
- Embedded PostgreSQL 18.7.0-beta.19 on `127.0.0.1:54329`, API on `127.0.0.1:8080`, web on `127.0.0.1:5173`, marketing on `127.0.0.1:3000`.

## Baseline gates (evidence in `docs/ship/evidence/baseline-*.log`)
- `bun install --frozen-lockfile`: passed.
- `bun run doctor`: passed.
- `bun run check`: passed, 15 steps.
- `cargo test --workspace`: passed.
- Desktop `cargo test`: 26 passed.
- `bun run build`: passed.

## Baseline defects found (summary)
- Daily report summary returned empty/broken data and caused an infinite refetch loop (date bounds sent as millisecond timestamps, timezone mismatch in Chromium).
- Company logo endpoints missing (Settings requests returned 404).
- Customer list and payment queries omitted columns used by the UI.
- Tender/change accounting and credit shortfall handling could mis-state paid/change amounts.
- Credit notes did not reduce customer debt, ageing or TVA totals.
- Demo login endpoint stayed reachable regardless of configuration.
- Home KPIs had no drawer cash, no yesterday delta, wrong restock copy, and a cramped KPI layout.
- Customers list did not put overdue accounts first; no polite WhatsApp reminder.
- Close-register dialog did not show expected cash or live difference on web/mobile.
- Mobile app shipped a web target (`react-native-web`) and web-only code paths; no camera scan, favourites or haptics.

Full list with fixes and evidence: `evidence/BUGS_FOUND_AND_FIXED.md`.

## Baseline metrics (where measured)
The pre-fix POS/web behaviour was measured during the sprint on the baseline commit; see `IMPROVEMENT_LOG.md` for which values are measured and which are pre-fix observations from code review rather than timings. Only post-fix timings in `evidence/web-audit.json` are instrumented measurements.
