# UX changes (rewrite)

Date: 2026-12-15. Changes are based on legacy audit + brand/system constraints. No fake metrics.

## Brand / visual

- **Removed 6 accent colours** from app settings/UI (legacy blue/emerald/amber/red/violet/cyan). Blue is the only action colour; light/dark use brand tokens.
- **Self-hosted/system-safe font strategy** in code (no Google Fonts CDN). Marketing uses local font stack / Next font pipeline where configured; app uses system/Expo font loading path (Outfit/Cairo/Inter assets can be wired when font files are added to `packages/brand/assets/fonts`).
- **Architecture motif** used in marketing visuals (arch frames) and dashboard mockups; logo files were not modified.

## Product UX

- **Navigation:** mobile bottom tabs (≤5) + wide-screen sidebar/top layout pattern in Expo Router shell; replaces hamburger-only legacy sidebar.
- **States:** loading/error/empty states added in app screens (skeleton/simple empty/error components) and notes flow.
- **Settings:** accent picker removed; theme/language/settings remain with validation boundary in schemas; save-settings write remains disabled until owner-scoped Supabase RLS exists (explicit UX message).
- **Search/notifications placeholders:** legacy non-functional bell/search were not presented as working features; real search/notifications only where backed by data.
- **Demo data:** labelled as demo/sample where shown; no fake customer/testimonial/result claims.
- **Contact:** replaced `mailto:`-only form submit with server-validated, rate-limited API route that returns a `mailto:` link (no mail provider configured). Honeypot field included.
- **Accessibility:** focus-visible styles, semantic headings/links/buttons, locale `lang`/`dir` (`ar` RTL), skip link in marketing layout, form labels.

## Intentionally not claimed

- No performance/conversion uplift claims.
- No new product features beyond parity scaffolding and hardening.
- Native iOS/Android runtime UX not locally verified on devices (Linux environment).
