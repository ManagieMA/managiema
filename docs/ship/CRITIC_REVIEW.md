# Critic Review (three pairs of eyes)

Three passes: (1) correctness/accounting, (2) UX/accessibility/brand, (3) release/risk. Findings are honest and split into fixed vs open.

## Pass 1 — Correctness and accounting
- Date-only report bounds are mapped to Casablanca midnight on the server; unit test pins `2026-12-18` → `2026-12-17T23:00:00+00:00`. Good: no reliance on client timezone.
- Tender/change: server derives credit and nets change; POS rejects non-cash over-payment. Covered by tests and the POS flow.
- Credit notes now subtract from debt, ageing and TVA. Workspace tests pass.
- Logo upload checks magic bytes and size, and requires settings permission. Good.
- Open: no `cargo audit`/`bun audit` run; no live gateway or printer integration test.
- Open (P2): unused Rust code/dependency warnings remain.

## Pass 2 — UX, accessibility, brand
- Viewed FR desktop (home, reports, POS, customers, settings, documents), AR (home, POS, customers), dark home, FR 390 (home, POS, customers). Layouts hold, RTL mirrors, brand logo present.
- POS sticky pay bar overlaps the invoice/due row until the user scrolls; functional but not ideal.
- `Dialog` close button aria-label is hardcoded French in `packages/ui-web/src/index.tsx` (not localized for AR/EN).
- 390 px tables scroll inside the card without a clear affordance.
- 768/1920 widths not captured in this run.
- Mobile native UI not visually reviewed at all (no emulator/SDK). This is the biggest UX evidence gap.

## Pass 3 — Release and risk
- CI workflow is written but never executed here (no `gh`, no token). Treat the first CI run as a release gate.
- iOS build/TestFlight impossible on this Linux host; macOS job and EAS profiles are ready but unverified.
- No signed Android artifacts; no device test.
- Desktop tests pass (26/26) including virtual TCP ESC/POS, but the app window and bundled installers were not launched.
- Secrets: `.env` untracked; build scan confirms no secret values in client bundles; no `PLACEHOLDER` in client output.
- Git: no force-push; branch cleanup requires proof of merge into `main`.

## Verdict
Locally verified and shippable for web + API with honest limits. Mobile device builds, desktop installer, and first CI run remain unverified and must not be described as done.
