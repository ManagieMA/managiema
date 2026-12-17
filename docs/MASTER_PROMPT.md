# Master prompt — managie.ma rebuild (2026-12-17)

This is the working brief retained for future sessions. Read it with `docs/PROGRESS.md` after any context reset.

## Mission

Rebuild managie.ma (stock, sales, invoicing for Moroccan shops: épiceries, supérettes, boutiques, quincailleries, grossistes) as a production-ready product made of **four apps and one Rust backend**, then run every app and use every feature before handover. Never claim a feature works without having run it. Store evidence in `docs/evidence/`. Verify package versions/APIs before use (December 2026). Tax/legal items are configurable data flagged for accountant/lawyer.

## Target layout

```
apps/web (React SPA) · apps/mobile (Expo, native-only iOS/Android) · apps/desktop (Tauri 2 wrapping apps/web)
apps/marketing (Next.js public site)
crates/ api (bin) + domain, db, auth, documents, jobs, notifications, config, observability, test-support
packages/ design-tokens, brand, i18n, api-client (generated), sync, domain-ts, ui-web, ui-native, config
config/ env.manifest.json (single source of truth for env), site.json (public identity/social)
infra/ docker compose (dev), Dockerfiles, IaC, CI helpers
tools/ bun scripts: dev, doctor, setup, verify, gen
docs/
```

Bun workspaces for JS, Cargo workspace for Rust.

## Operating rules

- "Done" = ran it and observed it. Explicitly say what was not verified (iOS on Linux, real printers, payment gateways) and how the user can verify.
- Keep `docs/PROGRESS.md` current. Save prompt in `docs/MASTER_PROMPT.md`.
- Machine safety: modify only `~/Projects/managiema` (and backup bundles in `~/Projects`). No `rm -rf` outside. No sudo without telling the user the exact command + reason. No `curl | sh`. Never print/log/commit secrets. Inspect lifecycle scripts before installing new packages.
- Git permission granted: delete legacy after backup+tag; commit/push `main` (never force); delete other branches after verifying reachability; protect main + secret scanning via `gh api` if possible and report.
- Questions: only if blocked; batch and continue.

## Platform scope (no feature flooding)

| Capability | Web | Desktop | Mobile |
|---|---|---|---|
| Dashboard/KPIs | full | full | compact (today, cash, credit, alerts) |
| POS, offline | yes | yes, station-grade + hardware | yes, camera scan, one-handed |
| Catalogue | full, bulk edit, import | full, bulk edit, import | quick add/edit camera barcode + photo |
| Stock | full (ledger, adjust, count, alerts) | full | scan-to-count, quick adjust, receive, alerts |
| Sales docs (devis→commande→BL→facture→avoir) | full | full | quick sale/invoice, share PDF/WhatsApp |
| Payments, client credit | full | full | collect payment, view balance |
| Purchases/suppliers | full | full | receive goods, WhatsApp order |
| Reports/exports | full | full | simple day/week views |
| Settings | full | most; web for billing | minimal (language, theme, PIN, notifications) |
| Billing, audit browser, data export | web only | link | link |
| Thermal printer, cash drawer, USB scanner, customer display | browser PDF/print | native Rust | optional BLE |
| Auto-update, tray, shortcuts, deep links | n/a | yes | store/OTA |

Typed module registry with platform support + business-type presets. `docs/FEATURE_MATRIX.md` with test ID per cell.

## Moroccan domain

- Money: integer centimes (i64 newtype), quantities fixed-point milli (3 decimals). One formatter: fr `12 363,00 DH`, en `MAD 12,363.00`, ar `12 363,00 د.م.` western digits. Rounding policy documented + property-tested.
- TVA: configurable rates as data with effective dates (20/14/10/7/exempt historically; verify reform, flag for accountant). TTC and HT entry; TVA-exempt businesses.
- Legal identity on documents: raison sociale, forme juridique, capital, adresse, ICE (15 digits validated), IF, RC+tribunal, Patente, CNSS, RIB, contact; client ICE B2B; HT/TVA by rate/TTC; amount in words FR/AR; terms + due date. Mentions template flagged for validation.
- Documents: devis, bon de commande, BL, facture, avoir, ticket. Gapless sequential numbering per business/type/year (`FA-2026-0001`) via locked counter row in same transaction (not sequences). Issued invoices immutable (DB-enforced); corrections via avoir; hash-chained audit log; structured export. Flag DGI e-invoicing obligations.
- Payments: espèces, carte, chèque, virement, effet, mobile wallet, crédit client (ardoise/kridi) with partial payments, allocation, credit limits, overdue list, reminders.
- WhatsApp main channel: PDF share via share sheet + wa.me links.
- i18n: FR default, AR (RTL), EN. ICU messages shared. E.164 (+212). Dates dd/MM/yyyy. Timezone Africa/Casablanca (UTC storage, IANA display, test transitions).
- Stock: negative allowed by default (configurable), CMUP valuation, optional lots/expiry, units/packaging, weighed/barcode-less items, EAN-13/EAN-8/Code128/QR.
- Devices: Android low-end, unstable 4G, Windows PCs. Offline-first, small payloads, cold start < 3 s, Windows installers first-class.

MUST launch: auth + businesses + roles (Owner/Manager/Cashier/Accountant) + cashier PIN quick-switch + audit log · catalogue + CSV/XLSX import/export · stock ledger/adjustments/count/alerts · purchases + goods receipt · POS offline, hold/resume, split payment, change due, returns, cash session + Z report · sales docs, PDFs with legal mentions, payments, client credit · reports (daily, period, product, margin, valuation, TVA by rate, ageing) + accountant export (formula-injection safe) · settings, onboarding, isolated daily-reset demo tenant · i18n/RTL/dark · push notifications (low stock, daily summary, overdue) · account deletion · legal page scaffolds. SHOULD: BLE printing, transfers, scheduled reminders, admin back-office, billing automation. Never ship half-built UI; hide behind typed flags and list readiness.

## Backend

Rust (2024), tokio, axum + tower-http, sqlx + PostgreSQL + forward-only migrations, utoipa OpenAPI 3.1, serde, thiserror (+anyhow bins), tracing + OTLP + Prometheus + sentry optional, uuid v7, jiff or chrono-tz, argon2, totp-rs (SHOULD), rate limiting, lettre, S3/object_store, Typst PDFs (verify Arabic; fallback headless Chromium). Crates: `domain` pure (no I/O, forbid unsafe, property-tested) ← `db`, `auth`, `api`, `jobs`, `documents`, `notifications`. Hexagonal; error taxonomy → RFC 9457 problem+json. `#![deny(missing_docs)]` public items; clippy -D warnings.

Multi-tenancy: tenant_id leading PK/index, RLS enabled+forced + `SET LOCAL app.tenant_id`, partition-ready large tables, tenant directory with cell_id, pooling/read replicas/expand-contract/archival documented.

Sync: clients generate UUIDv7, outbox of idempotent versioned commands; `POST /v1/sync/push`, `GET /v1/sync/pull?cursor=`. Stock append-only ledger; server authoritative; documented conflict rules; SSE/WS nudges; chaos contract tests.

Auth: opaque 256-bit session tokens stored hashed, refresh rotation + reuse detection, argon2id, breached-password check, verification, device list/revoke, cashier PIN hashed + attempt limited, MFA/passkeys SHOULD.

Jobs: Postgres queue FOR UPDATE SKIP LOCKED with retries/DLQ; outbox trait. API: /v1, OpenAPI, pagination, idempotency keys, rate limits, oasdiff breaking-change check, compatibility window + min app version gate.

Storage: S3-compatible + CDN, Valkey optional for rate limits/cache, health/readiness, graceful shutdown. OCI distroless images, docker compose dev, IaC (OpenTofu), CDN/WAF. ADR with cost estimate; ask about CNDP.

## Apps & packages

- Shared: strict TS (no any), `design-tokens` (JSON → CSS vars, Tailwind preset, RN theme), `brand` (unmodified assets from ~/Downloads/managie-logos.zip if missing), `i18n` (ICU FR/AR/EN), `api-client` (generated openapi-typescript + openapi-fetch; CI fails if stale), `sync` (outbox/pull, IndexedDB/SQLite/Tauri adapters), `domain-ts` (ported, verified by Rust-generated conformance vectors; server authoritative).
- web: Vite + React + TS, TanStack Router/Query/Table, react-hook-form + zod, Tailwind v4 + shadcn-style Radix in ui-web, i18n RTL logical CSS, PWA offline POS (IndexedDB outbox), keyboard-first, responsive to tablet.
- desktop: Tauri 2 loads same web build. Rust: native ESC/POS printing (USB/serial/TCP, drawer kick), HID scanner, durable offline outbox, OS keychain, single-instance, tray, global shortcuts, deep links `managie://`, window state, signed auto-update (artifacts on S3/CDN), least privilege, strict CSP, typed IPC (tauri-specta). Bundles Windows MSI/NSIS, macOS dmg (CI), Linux AppImage/deb/rpm. Arch deps: webkit2gtk-4.1, base-devel, openssl, libappindicator-gtk3 (ayatana), librsvg, xdotool.
- mobile: Expo stable, RN New Architecture, Expo Router, native-only (no react-native-web), NativeWind/Unistyles from design-tokens, expo-sqlite outbox, expo-secure-store, expo-camera scan, expo-notifications, FlashList, Reanimated, expo-image, Hermes. Tabs Accueil · Caisse · Stock · Ventes · Plus. One-hand POS, skeleton, pull-to-refresh, swipe + non-gesture alternative, haptics, 44/48 targets, safe areas, edge-to-edge, light/dark/system, Dynamic Type 200%, RTL, VoiceOver/TalkBack, offline banner + sync queue, biometric/PIN re-lock. Cold start <3 s, AAB size tracked.
- marketing: Next.js App Router + Tailwind, FR default + /ar (RTL) + /en, pages Home, Outils, Tarifs (typed DH plans, real numbers only), À propos, Contact (validated, rate-limited, bot-protected), Démo (isolated demo tenant), MDX blog-ready, Légal scaffolds, 404. Social/handles only from config/site.json; hide empty; CI fails on `PLACEHOLDER` in output. Lighthouse ≥95, LCP <2.5 s, CLS <0.1, INP <200 ms, nonce CSP, hreflang, sitemap, robots, OG from brand assets.

## Design system

Marketing is reference: calm white/mist, whitespace, Outfit 600 headings (tracking −0.035em ≥48px, −0.02em 24–47, never on Arabic), Inter body, Cairo Arabic, Lucide 2px stroke icons, 24px cards with hairline borders + tinted shadows, blue-50 icon tiles, 48px buttons.

Tokens: blue-50 #F0F1FE · 100 #E6E8FB · 200 #C9CCF8 · 300 #9EA3F2 · 400 #6E74EC · 500 #3A3FE4 (brand) · 600 #2D31C4 · 700 #232799 · 800 #1A1D70 · ink #0E1330 · saffron #FFB020 (<5%) · white · mist #F4F5FB · text-2 #4A4F6E · text-muted #6B7090 (white bg only) · text-on-dark-2 #AEB2D6 · link-on-dark #7B80F0 · amber-text #9A5B00. Dark: bg #0E1330, surfaces #161B42/#1E2454, hairline rgba(255,255,255,.12). Radius 8/12/16/24/pill (tile corner 25%). Tinted shadows. Ease cubic-bezier(.22,1,.36,1), 150/250/450 ms, 4/8pt spacing.

Verified contrast pairs (CI computes both themes): never saffron text on white or blue-500 on ink. Status = colour + icon + text. Signature motif: arch (never mirrored in RTL). Logo unmodified, clear space ≥ half tile height.

Defects never reintroduce (visual regression each): sidebar seam when content tall (min-h-dvh shell, sticky sidebar, own scroll), tables not filling card, wrapped headers, mismatched mockup/app numbers (one fixtures dataset + formatter), "312 quantité" (ICU plurals), plain-text statuses, empty sample-data cards, dead search box, iconless topbar pills, misaligned section headings (one SectionHeader), visible PLACEHOLDER, pricing without prices, plain-text brand.

## Tooling

- `bun dev` runs everything from a clean clone: install if needed → doctor → generate `.env` with safe local secrets → start infra (Postgres, Valkey, MinIO, Mailpit via compose or documented fallback) → migrations → seed demo → API watch, web, marketing, Expo, desktop → health waits → table of URLs (api 8080, web 5173, marketing 3000, expo 8081, mailpit 8025, minio 9001) → clean Ctrl+C shutdown. Flags `--only web,api`, `--no-desktop`, `--android`. Implemented in `tools/dev.ts`.
- Also `bun run check`, `build`, `e2e`, `verify`, `gen`, `doctor`, `setup`, `reset`, `stop`.
- `config/env.manifest.json` single source of truth → `.env.example`, `docs/ENV_REFERENCE.md`, Rust typed config (fail fast), TS typed env, doctor checks. Only `PUBLIC_*` reaches bundles; CI scans bundles for secrets.
- `bun run setup` interactive wizard for section 10 items, validates, writes `.env` + `config/site.json`, ends with coloured report. `bun run doctor --launch` re-runs it.

## Security

Threat model STRIDE (`docs/THREAT_MODEL.md`), `docs/SECURITY_REPORT.md` (implemented / n/a / needs action + evidence). Target OWASP ASVS L2 + MASVS.

Supply chain: frozen lockfiles, exact pins, cargo deny/audit, bun audit, osv-scanner, CodeQL/semgrep, Trivy, lifecycle allowlist, SHA-pinned CI actions, reproducible builds, SBOM, signed artifacts. Multi-tenant: RLS forced + app checks + generated authz tests from OpenAPI proving cross-tenant denial for every endpoint/role; no IDOR/BOLA/mass assignment/verbose errors. Auth: rate limits, no enumeration, single-use short-lived reset tokens, re-auth sensitive actions, audited support access. Input: validate every boundary, parameterized SQL, escape output, image re-encode, upload allowlist, SSRF guards, network-less PDF gen, formula-injection-safe exports, fuzz CSV importer/amount-in-words/sync decoder/money parsing. Integrity: idempotency, transactional invariants, gapless numbering, DB-enforced immutable invoices, hash-chained audit log, property tests for money/stock. Web: nonce/hash CSP (no unsafe-inline/eval), HSTS, nosniff, Referrer-Policy, Permissions-Policy, frame-ancestors none, COOP/CORP, CORS allowlist, CSRF on cookie mutations, no tokens in localStorage (httpOnly Secure SameSite cookies; access token in memory), no open redirects, header test, security.txt, bot protection. Mobile: SecureStore only, HTTPS only, allowBackup=false, minimal exported components, R8, privacy manifest, minimal permissions with justifications, validate deep links + assetlinks/AASA, no sensitive logs/clipboard, strip console, no binary secrets, min-version gate, root/jailbreak as risk signal. Desktop: per-window capabilities, typed IPC validation, strict CSP, no eval/remote navigation, shell/fs disabled unless scoped, verified update signatures, signing, OS keychain, auto-lock. Data: minimisation (no national IDs), DATA_INVENTORY, TLS, encryption at rest, encrypted backups + restore drills, retention/deletion, export + in-app account deletion, DPA template, Law 09-08/CNDP alignment (lawyer items), store privacy labels. Verification: clippy -D warnings, cargo deny/audit, eslint security, semgrep, gitleaks, Trivy, ZAP baseline, header tests, authz matrix, fuzzers, manual abuse pass.

## Quality and future-proofing

Rust forbid unsafe, clippy pedantic where it pays, cargo fmt, MSRV. TS strict + noUncheckedIndexedAccess + exactOptionalPropertyTypes, no any/ts-ignore without linked reason, no commented-out code, no TODOs shipped. Feature folders (`features/pos/domain|data|ui|tests`), enforced boundaries; business logic never in components/handlers; errors as values in domain. Tools: cargo nextest, llvm-cov ≥95% domain, cargo-mutants on money/stock, proptest, insta, testcontainers, Vitest+RTL, Playwright, Maestro, k6, commitlint + lefthook, release-please/Changesets, Renovate (short-lived branches allowed), pinned toolchains. OpenAPI-first + breaking-change detection, expand/contract migrations, versioned sync, remote feature flags + min-version, ADRs, ARCHITECTURE (Mermaid), DATA_MODEL (ERD), GLOSSARY (FR/AR/EN), CONTRIBUTING ("add a feature end-to-end"), SECURITY.md, CODEOWNERS, issue/PR templates, RUNBOOK. Observability: structured logs without PII, traces, metrics, Sentry with source maps/symbols in CI, uptime/alerts, status page plan.

## Verification protocol (must RUN and USE everything)

`docs/VERIFICATION_REPORT.md`: every feature × platform from FEATURE_MATRIX → how tested → result → evidence path. No evidence = not done.
1. Boot from clean clone: `bun dev` all green, no log errors, first-screen screenshots.
2. Web: Playwright every feature (traces/videos, 360/768/1280/1920, FR/AR/EN, light/dark); look at screenshots and fix defects (or automated layout checks: overflow, clipped text, axe contrast, pixel baselines). Desktop: build + launch real Tauri app (xvfb if headless), drive via tauri-driver/Playwright, virtual ESC/POS printer (TCP/file), simulated scanner, kill network mid-sale, restart, outbox survives + syncs. Mobile: Android emulator (SDK/KVM) + Maestro flows incl. airplane-mode sale + sync; cold start (`adb shell am start -W`); iOS via GitHub Actions macOS + read results. Day-in-the-life automated cross-platform: create business → import 200 products CSV → sell offline mobile → sync → issue facture web → print desktop (virtual) → partial credit payment → close cash register → TVA + margin reports → totals identical across apps and accountant export.
3. Backend: unit/property/integration on real Postgres, RLS/authz matrix, migrations up/down, sync chaos, k6 load (p95/p99, error rate, capacity → SCALING.md), backup+restore drill RPO/RTO.
4. Security list executed with saved output.
5. Quality gates green; Lighthouse; expo-doctor; zero console errors; fail on PLACEHOLDER.
6. Bug-bash loop; log in `docs/evidence/BUGS_FOUND_AND_FIXED.md`.
7. CI: push, watch until green (incl. Windows/macOS desktop, iOS simulator); do not hand over with red CI.

## Launch inputs (build into setup, doctor --launch, .env.example, config/site.json, docs/LAUNCH_CHECKLIST.md)

Public identity/social (X/Instagram/Facebook/LinkedIn/TikTok/YouTube/Telegram optional; empty hidden) · company legal identity · domains/DNS (managie.ma, app., api., CDN, status; SPF/DKIM/DMARC) · server keys (DATABASE_URL, Redis, S3, SMTP, SMS/OTP, push Expo/FCM/APNs, Sentry DSNs+token, bot protection, analytics, billing gateway + webhook, session/encryption keys generated by setup, Tauri updater private+public keys) · stores & signing (Apple Team ID/ASC API key, Google Play service account, EAS token, Windows cert, macOS Developer ID + notarisation, GH Actions secret list, listing FR/AR/EN, screenshots, privacy + deletion URLs, demo account) · business decisions (plans/prices DH, trial, refunds, support SLA, hosting region/budget, gateway, TVA confirmation, invoice mentions, CNDP + DPA, e-invoicing, pilot shops). `docs/PRODUCTION_READINESS.md` traffic-light list (owner, effort, blocks launch) + `docs/LAUNCH_PLAN.md` (3–5 pilot shops, metrics, go/no-go).

## Order of work

1. Read/mine/back up/remove legacy → commit. 2. Foundations (workspaces, toolchains, CI, env manifest, tools, design tokens, brand, i18n, fixtures; `bun dev` with shells). 3. Rust domain → db/migrations/RLS → auth → api/OpenAPI → client → sync → jobs → PDFs. 4. Web features in order catalogue → stock → POS → sales/payments/credit → purchases → reports → settings, verified per feature. 5. Mobile, then desktop, verified. 6. Marketing + site.json. 7. Security, load, backup drill, a11y/RTL/perf. 8. Release configs, docs, readiness, launch checklist, setup polish. 9. Git end-game. After each step: check, tests, update PROGRESS, Conventional Commit, keep main green.

## Git end-game

Work on main with linear history; pre-push hook runs `bun run check`. Before push: frozen install, check, build, tests, gitleaks clean, no PLACEHOLDER. Default branch main; push main never force. Before deleting branch `b`: `git rev-list main..b --count` is 0. Delete other local/remote branches, prune, push tags incl. pre-rust-rewrite, list PRs closed. Prove: `git branch -a` only main + origin/main; status clean; `gh run watch` green. Protect main (no force-push/deletion, linear history, no required PRs), enable secret scanning + push protection if gh allows else RUNBOOK commands. Tag v0.1.0 only on green main.

## Final report (`docs/FINAL_REPORT.md` + chat)

What was built/removed (commit range), how to run (`bun dev`), verified vs not verified per feature/platform (explicit about iOS, real printers, gateways, WhatsApp), load+security results and residual risks, everything the user must do grouped by owner (blockers first), decisions needed, git end-state proof. Honest and specific.

## Forbidden

Force-push/history rewrite; deleting a branch before reachability check; deleting legacy before bundle+tag; committing secrets/.env; printing secrets; sudo without telling the user; curl|sh; unpinned production deps; disabling lint/type/security rules or tests to go green; claiming unrun features work; float money; Postgres sequences for invoice numbers; editing issued invoices; invented crypto; secrets in client bundles; shipping PLACEHOLDER/sample data/lorem to production; features outside platform scope; invented facts/customers/legal claims; modifying the logo; silently dropping features.
