# Changelog

Generated from git history by `bun run changelog`. One line per commit, newest first.

## 2026-12-20

- feat(web,pay): ticket settings, POS credit ticket, public pay page and realtime alerts
- feat(pay): pay-by-QR credit tickets with manual and signed-gateway flows
- feat(receipt): shared ticket layout IR with HTML, text and 1-bit raster renderers
- fix(tax): resolve active tax rates by date across POS, products and documents
- fix(web): start demo from marketing entry query
- fix(marketing): align legal, pricing, CSP and runtime assets
- fix(web): retain rejected sync commands and add backoff scheduler
- fix(api-client): single-flight token refresh and expire stale sessions
- fix(domain): parse money and quantities with shared integer helpers
## 2026-12-19

- chore(changelog): regenerate changelog
- docs: document verified security scans and desktop/mobile runtime status
- test(mobile): add Maestro Android flows and emulator CI job
- feat(ci): add security workflow with gitleaks, audit gate, Trivy and ZAP
- fix(api): enforce credit policy, atomic PIN lockout and year-based sale refs
- docs: add exact GitHub secret-scanning and branch-protection commands
- docs: add GitHub protection commands and refresh changelog
- chore: regenerate CHANGELOG.md from git history
- docs: cut documentation to the five-file budget and rewrite ship guide
- ci(deploy): ship the free stack with full Cloud Run env, web Pages deploy and nightly R2 backups
- chore(desktop): allow free-tier API origins in the Tauri CSP
- fix(mobile): keep the per-business outbox on logout and token expiry
- fix(sync): keep rejected offline commands in the web outbox
- fix(backend): harden onboarding RLS, TLS, Z-report and issued document immutability
- chore: ignore AI working notes
## 2026-12-18

- docs: remove stale markdown files and rewrite current docs
- chore: record final gate results and refreshed evidence
- docs: record final git state for v1.0.0-rc1
- feat: add Moroccan billing, deploy automation and shipping guide
- docs: record ship sprint git end state
- fix: repair reports, accounting and POS flows; add native mobile scan and ship evidence
- chore: preserve in-progress offline outbox, POS payments, CRM credit and desktop printing work
## 2026-12-17

- fix: use official managie.ma logo assets across web and mobile
- feat: add Rust + Bun architecture, mobile app, web app, and brand assets
- chore: remove previous TS rewrite code in preparation for Bun + Rust architecture
- chore: snapshot universal app tab bar work before rust rewrite
## 2026-12-16

- Animate mobile tab highlight
- Highlight active mobile tab
- Allow Google Fonts in marketing CSP
- Use Google Material Symbols in marketing icons
- Refine dark theme and fix app typecheck
- Fix mobile app bugs and refresh app styling
- style: format delivery documentation
- docs: add final report and git end-state proof
- feat: unify app and marketing on shared domain and harden release checks
- chore(deps): bump react-dom and @types/react-dom
## 2026-12-15

- chore(deps): bump actions/checkout from 6.1.0 to 7.0.1
- Format ci.yml with Prettier
- Fix CI failures: formatting, audit, and unavailable security jobs
- Remove legacy codebase and generated build artifacts
- Remove Freebuff auth dependency from legacy app
- Fix Expo web route name for error boundary
- chore(deps): bump expo-build-properties from 57.0.24 to 58.0.12
- fix(marketing): allow dev eval and redirect /app to web app
- chore(deps-dev): bump tailwindcss from 3.4.19 to 4.3.5
- chore(deps): bump react-native-svg from 15.15.4 to 15.16.2
- chore(deps): bump expo-constants from 57.0.25 to 58.0.16
- chore(deps): bump actions/setup-node from 6.5.0 to 7.2.0
- chore(deps): bump pnpm/action-setup from 5.0.0 to 6.1.1
- chore(deps): bump treosh/lighthouse-ci-action from 12.6.2 to 13.8.0
- feat: ship universal TypeScript rewrite (web/ios/android scaffold)
- feat(marketing): add multilingual marketing site for managie.ma
- feat(theme): add appearance settings with dark mode and accent colors
- fix(i18n): keep money amounts left-to-right in Arabic layout
- docs: document landing page, Supabase setup and payment options
- feat(landing): add public landing page for managie.ma
- feat(storage): add Supabase database and file storage
- refactor(ui): remove API section
- docs: write project README
- feat(ui): build stock dashboard with settings popup
- feat(i18n): add French, English and Arabic translations
- feat(brand): add managie.ma wordmark logo
- feat(data): add demo catalog, sales and stock data
- feat(ui): add design system, icon set and HTML shell
- feat(api): add Hono worker with D1 storage, auth and notes API
- chore: initialize project with Vite, TypeScript and Cloudflare Workers
