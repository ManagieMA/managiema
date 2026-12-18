# Improvement Backlog (ICE)

Scoring: Impact (1–10), Confidence (1–10), Ease (1–10). ICE = Impact × Confidence × Ease. Tier A = high ICE and in current scope; Tier B = valuable next; Tier C = roadmap.

## Tier A — done in this sprint
| Item | I | C | E | ICE | Status |
|------|---|---|---|-----|--------|
| Fix daily summary date bounds and request loop | 10 | 10 | 8 | 800 | Done — verified |
| Business logo upload/remove API + Settings wiring | 7 | 9 | 8 | 504 | Done — verified |
| Home KPIs with real drawer cash, yesterday delta, correct copy | 8 | 9 | 7 | 504 | Done — verified |
| Overdue-first customers + 2-tap WhatsApp reminder | 9 | 9 | 7 | 567 | Done — verified |
| Close register expected cash + live difference + Z report | 9 | 9 | 7 | 567 | Done — verified |
| Mobile native-only + camera barcode scan + favourites + haptics | 10 | 8 | 5 | 400 | Done — typecheck + Android bundle verified; device run pending |
| CI workflow for all platforms | 9 | 7 | 7 | 441 | Added — first run pending |
| Logo/date/scan/favourite API + bundle correctness tests | 8 | 9 | 8 | 576 | Done — verified |

## Tier A — next (not done)
| Item | I | C | E | ICE | Notes |
|------|---|---|---|-----|------|
| 768/1920 screenshot capture + review | 6 | 10 | 9 | 540 | Extend `tools/e2e-web.ts` widths. |
| Localize `Dialog` close button aria-label | 5 | 10 | 10 | 500 | `packages/ui-web/src/index.tsx`. |
| Click export CSV/JSON in web audit and assert content | 6 | 8 | 8 | 384 | Reports page. |
| Mobile device run + Maestro flow | 9 | 6 | 4 | 216 | Needs Android SDK/emulator or device. |
| Biometric re-lock and push notifications (Expo) | 7 | 6 | 5 | 210 | Needs device testing. |

## Tier B
| Item | I | C | E | ICE | Notes |
|------|---|---|---|-----|------|
| Simulated printer sink in desktop UI flow | 5 | 6 | 5 | 150 | TCP sink unit test exists. |
| Orphan/slow device timezone hardening on mobile reports | 5 | 7 | 6 | 210 | Date-only contract already avoids device offset. |
| Clean up Rust unused-code and unused-dependency warnings | 3 | 9 | 8 | 216 | `cargo check` warns only. |
| README/docs refresh with new scripts and CI | 4 | 9 | 9 | 324 | Partly covered by `docs/ship/`. |

## Tier C — roadmap
- Native offline PDF generation on mobile.
- Payment gateway integration and e-invoicing (needs provider and legal validation).
- Real push/email/WhatsApp Business API delivery.
- Auto-update signing for desktop installers.
- Full accessibility audit with screen readers on native apps.
