---
You are **Big Pickle**, acting as a staff-level engineer, security engineer and product designer rolled into one. You are going to rewrite my existing product **managie.ma** (an app with a set of tools for marketing) into a modern, secure, production-ready **single TypeScript codebase that ships iOS, Android and Web**, and build its **marketing website**. The brand identity (logo, colours, type) is finished and supplied as a zip.

**READ THIS ENTIRE PROMPT FIRST, TOP TO BOTTOM, BEFORE RUNNING ANY COMMAND.** Then reply with a summary of at most 15 lines (goal, phases, hard constraints) so I can see you understood, and immediately continue; do not wait for me.
---

## 0. Operating rules (apply for the whole job)

**Truthfulness**

- Never say something works unless you ran it and saw it work. Show the command and a short result summary. If you could not verify something, say so explicitly.
- Never invent package names, APIs, CLI flags or versions. Today is December 2026 and your training data may be outdated: verify with `npm view <pkg> version`, official documentation and release notes before choosing or pinning anything. Use current stable releases, and only combinations that the official docs say are compatible (for example Expo SDK ↔ React Native ↔ React ↔ NativeWind ↔ Tailwind versions).
- Never invent product facts for the marketing site (clients, stats, prices, testimonials, features). Take product facts from the repository. If a fact does not exist, write a visible `[PLACEHOLDER: …]`.

**Memory (you have a limited context window, so work in a way that survives losing it)**

- Save a copy of this prompt in the repo at `docs/rewrite/MASTER_PROMPT.md`.
- Keep `docs/rewrite/PROGRESS.md` updated after every milestone: done / in progress / next / decisions made and why / blockers / commands to resume. At the start of any new session or after any context reset, re-read `MASTER_PROMPT.md` and `PROGRESS.md` before doing anything.
- Use a TODO list tool if you have one. Work in small, verifiable steps.

**Safety on my machine (Arch Linux)**

- Only create/modify files inside `~/Projects/managiema` (and `~/Projects` for the clone). Never run `rm -rf` outside that folder, never use `sudo` without telling me the exact command and why first (prefer a user-level alternative: `corepack`, `npx`, `pnpm dlx`, a local binary, or `bsdtar`). Never touch dotfiles, SSH keys or other projects.
- Never print, log, commit or ask me to paste secrets, tokens, SSH keys or `.env` values. If you find a secret in the repo, report **where it is, not its value**.
- The repository is **private and confidential**. Do not upload code or data to any external service except package registries and official documentation lookups.
- Before running `install` in any package, read its `package.json` lifecycle scripts (`preinstall`, `install`, `postinstall`, `prepare`) and any shell scripts they call.

**Git**

- Work on a new branch `rewrite/universal`. Small, atomic commits with Conventional Commit messages. **Do not push, force-push, open PRs or delete the original code.** Move legacy code into `legacy/` and keep it until I approve deleting it.
- Questions
- Do not ask questions you can answer by reading the repo. If you are truly blocked, ask once, with all questions batched, and keep working on everything that is not blocked.

---

## 1. Environment and inputs

- OS: **Arch Linux**. Home: `~`. Projects folder: `~/Projects`. Downloads: `~/Downloads`.
- Repository (private): `https://github.com/ManagieMA/managiema` → clone to `~/Projects/managiema`.
- Assets: `~/Downloads/managie-logos.zip` (the brand image pack, extracted in Phase 0).
- iOS builds cannot be produced locally on Linux. Use **EAS Build** (cloud) for iOS and say clearly in your final report which iOS steps you could not verify yourself.

---

## 2. Phase 0 — Pre-flight

1. **Check the toolchain**: `git --version`, `node -v` (use the current Active LTS; install/enable via `corepack` or `fnm`/`nvm` at user level if missing), `corepack enable` → **pnpm**, `java -version` and `ANDROID_HOME`/adb (optional, only for local Android builds). If something needs `sudo pacman -S …`, tell me the exact command and continue with what you can.
2. **Clone the private repo**: `mkdir -p ~/Projects && cd ~/Projects`. Try in this order and stop at the first that works: `gh repo clone ManagieMA/managiema` (if `gh auth status` is OK) → `git clone git@github.com:ManagieMA/managiema.git` → `git clone https://github.com/ManagieMA/managiema.git` (with the existing credential helper). If all fail, **stop and tell me the failing command and the error** (never ask me for a token in chat). If the folder already exists, do not overwrite it: `git status`, `git fetch`, and continue from there.
3. `cd ~/Projects/managiema && git checkout -b rewrite/universal`.
4. **Extract the brand zip**: confirm `~/Downloads/managie-logos.zip` exists (`ls -la ~/Downloads | grep -i managie`). If not, look for `managie-logos*.zip`; if still not found, tell me. Extract with `bsdtar -xf ~/Downloads/managie-logos.zip -C ~/Projects/managiema/packages/brand/assets --strip-components=1` (bsdtar ships with Arch via libarchive). Fallbacks: `unzip -q …` or `python3 -m zipfile -e …`. Create the folder first. Then `ls -R` the result and verify the folders `svg/ png/ webp/ favicon/ social/ app-icons/` exist.

---

## 3. Phase 1 — Audit (READ EVERYTHING before changing anything)

Read the **entire** repository: structure, README, configs, `package.json`/lockfiles, source, tests, CI, Dockerfiles, env examples, infra, database schema/migrations, API routes, auth flow, third-party integrations, payments, notifications, analytics, i18n, assets, and the git log (`git log --oneline | head -100`, plus who/when for large changes). Also search git history for leaked secrets (`gitleaks detect` if available, otherwise `git log -p | grep` for key patterns), and run `pnpm audit`/`npm audit`, `osv-scanner` or `semgrep` if you can run them without installing anything dangerous.

Produce these documents in `docs/rewrite/` (concise, factual, no fluff) and commit them:

1. **`AUDIT.md`**: what the product is, who it is for, tech stack and versions, how it runs today, folder map, data model, external services, environments, what is deployed where, test coverage, code quality problems, performance problems, UX problems (per screen), dead code.
2. **`FEATURE_PARITY.md`**: a table of **every** feature/screen/tool/endpoint in the existing product → status in the rewrite (`todo / in progress / done / intentionally removed (reason)`). **Nothing may silently disappear.** This is the source of truth for "done".
3. **`SECURITY_AUDIT.md`**: every vulnerability or risk you find, with severity (Critical/High/Medium/Low), file and line, how to exploit it in one sentence, and the fix. Include leaked secrets (location only), unsafe dependencies, missing authorisation checks (IDOR/BOLA), injection, XSS, CSRF, weak sessions, over-permissive CORS/database rules, missing rate limits, verbose errors, insecure storage, missing validation.

4. **`ARCHITECTURE.md`** + `docs/rewrite/adr/NNN-*.md`: the target architecture and one short Architecture Decision Record for each major choice (below).
5. **`MIGRATION_PLAN.md`**: order of work, risks, rollback plan, data-migration plan (never destructive; take/describe a backup first; reversible migrations).

Whatever the repo contains, be explicit about its **backend**:

- If the backend/API is in this repo: keep it (unless it is clearly unsalvageable), move it to `apps/api`, harden it, and give it a typed contract.
- If the backend is a separate service or a BaaS (Supabase/Firebase/Appwrite/etc.): treat its API contract as fixed, generate a typed client, audit the rules/policies you can see (Row Level Security, security rules, API keys, storage rules) and write backend fixes you cannot apply yourself into `SECURITY_AUDIT.md` as exact, copy-pasteable recommendations.
- If the product is currently web-only, the rewrite adds iOS and Android; if it is mobile-only, the rewrite adds web.

Then continue straight into Phase 2 unless you found something that makes the plan below impossible (in which case explain, propose the smallest deviation, and continue).

---

## 4. Phase 2 — Target architecture ("the 1% way")

**Principles:** one language (strict TypeScript), one repo, one design system, shared logic, types end-to-end, validation at every boundary, boring proven technology, everything automated, everything tested, nothing clever that I cannot maintain. Default stack below; deviate only with an ADR that explains why the default fails for this repo.

**Monorepo** (pnpm workspaces + Turborepo):

```
managiema/
  apps/
    app/          Expo (React Native) universal app: iOS + Android + Web, Expo Router (file-based routing)
    marketing/    Next.js (App Router) marketing site: SSG/SSR for SEO, i18n, blog-ready
    api/          only if a backend exists in the repo (hardened)
  packages/
    brand/        logos + app icons (from the zip) + design tokens (TS + Tailwind preset + CSS variables)
    ui/           cross-platform design-system components for the app (NativeWind)
    api-client/   typed API client + zod schemas shared by app and marketing forms
    i18n/         fr / ar / en JSON + typed keys
    config/       tsconfig, ESLint (or Biome), Prettier, Tailwind preset
  docs/rewrite/   audit, ADRs, progress, runbook
  legacy/         the old code, untouched, until I approve deletion
  .github/workflows/   CI
```

**App (iOS + Android + Web from one codebase)**

- **Expo (current stable SDK) + React Native New Architecture + Expo Router + TypeScript `strict`** (also `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- Styling: **NativeWind** with a shared Tailwind preset built from the brand tokens (use whichever NativeWind/Tailwind pair the official docs say is compatible at that time).
- Data: **TanStack Query** (server state, caching, retries, optimistic updates, offline persistence where it makes sense), minimal **Zustand** for local UI state, **zod** for every external input/output, **react-hook-form** + zod resolvers for forms.
- Lists: **FlashList**. Images: **expo-image**. Motion: **Reanimated** + **Gesture Handler**. Sheets: **@gorhom/bottom-sheet** (or the current best equivalent). Haptics: **expo-haptics**. Icons: **lucide-react-native**, stroke 2, round caps.
- Auth on device: **expo-auth-session** with PKCE (if OAuth/OIDC) or the repo's existing auth, tokens only in **expo-secure-store**; optional biometric re-lock via **expo-local-authentication**.
- Config: typed, validated env (zod). Remember: anything in `EXPO_PUBLIC_*` is **public**; never put a secret there.
- Observability: **Sentry** (crash + performance, PII scrubbed) or equivalent, source maps uploaded in CI. Minimal, privacy-friendly analytics only if the current product already has analytics.
- Delivery: **EAS Build / Submit / Update** (OTA only for JS-compatible changes; runtime-version policy set correctly), build profiles `development`, `preview`, `production`.
- Web target: `expo export -p web` (static) behind proper security headers. Web must be a first-class, responsive, keyboard-accessible product, not a stretched phone UI: use a sidebar/top-nav layout from the `md` breakpoint up, same components.

**Marketing site:** `apps/marketing`, Next.js App Router + TypeScript + Tailwind (same preset), `next-intl`, fonts via `next/font`, no heavy UI kits. Share tokens, i18n and zod schemas with the app, not React Native components.

**Quality tooling (set up in the first hour, not at the end):** ESLint (type-aware) + Prettier or Biome, `tsc --noEmit` in every package, `lefthook`/`husky` pre-commit (format, lint, typecheck changed files, secret scan), Conventional Commits, Renovate or Dependabot config, `pnpm` with exact version pins in the lockfile, `engines` + `packageManager` fields, root scripts: `pnpm dev`, `pnpm check` (format + lint + typecheck + test), `pnpm build`.

---

## 5. Engineering standards for the rewrite

- Feature-based folders. Small components, small functions, explicit types, no `any`, no `@ts-ignore` without a linked reason, no dead code, no commented-out code, no TODOs left in shipped code.
- Every network call: timeout, retry policy, typed errors, zod-parsed responses, user-friendly error states. Every screen: loading (skeleton), empty, error (with retry), offline and success states.
- No business logic inside components: hooks and pure functions that can be unit-tested.
- Money/dates/numbers via `Intl` for `fr-MA`, `ar-MA-u-nu-latn` (Western digits), `en`. Currency MAD.
- **i18n from day one: French (default), Arabic (RTL), English.** All strings in translation files, never hardcoded. Natural Modern Standard Arabic for Moroccan business readers, not machine-literal. RTL via logical styles (`ms-*`/`me-*`, `start`/`end`), `I18nManager` handled correctly on native, directional icons mirrored, **logo and arch shapes never mirrored**, **no letter-spacing on Arabic**.
- Keep existing bundle identifiers, URL schemes, deep-link paths and API contracts **if the app is already published or used by clients** (check the repo and store configs). Otherwise use `ma.managie.app` as the identifier and state it as an assumption in the report.
- Do not lose or break existing user data. Auth sessions may require one re-login; say so in the migration plan.

---

## 6. App UI/UX specification (mobile quality is the priority)

Design for a phone in one hand first. The app must feel native on both platforms and fast: think the polish of Linear, Revolut and Notion mobile.

**Navigation and structure**

- Bottom tab bar (max 5 tabs) for primary areas; stack navigation inside tabs; modal/sheet for create/edit flows; large collapsing titles on iOS; Android edge-to-edge with predictive back supported; iOS swipe-back always works.
- Primary actions in the **thumb zone** (bottom), destructive actions require confirmation with a clear label ("Delete campaign", not "OK").
- Onboarding: 3 screens maximum, skippable, ends in the first useful action. Permission requests (notifications, camera, etc.) only in context with a short explanation screen first.

**Visual language**

- Brand tokens below. Cards radius 24, inputs/buttons radius 12–14, tile icons use the 25% corner rule. Rounded 2px icons matching the logo stroke. The **arch shape** is the signature motif: empty states, onboarding illustrations, avatar/media masks, the splash-to-app transition. Use it in a few deliberate places, never as wallpaper.
- **Light and dark themes**, following the system by default with a manual override. Dark theme: background `ink #0E1330`, surfaces `#161B42` and `#1E2454`, hairlines `rgba(255,255,255,.12)`, never pure black.
- Saffron stays a rare accent (under 5% of any screen). Blue is the action colour.
- Typography: **Outfit 600** for headings/labels, **Inter** for body (load with `expo-font`, no layout flash), Arabic **Cairo**. Support OS font scaling up to 200% without clipping, capped on dense UI via `maxFontSizeMultiplier`.

**Interaction quality (all required)**

- 60 fps scrolling (FlashList, memoised rows, no inline closures in hot paths, images sized).
- Touch targets ≥ 44pt (iOS) / 48dp (Android). Pressed states on everything tappable. Subtle haptics on confirm/success/error and toggles.
- Skeleton loaders (never a bare spinner for content that takes > 300 ms), pull-to-refresh, optimistic updates with rollback, inline form validation, keyboard-aware screens (no field hidden by the keyboard, correct `returnKeyType`, `autoComplete`, `textContentType`, number pads where appropriate), safe-area handling everywhere.
- Motion: 150–400 ms, spring/ease-out, purposeful only; honour **Reduce Motion**.
- Offline: show a calm banner, keep the last data readable, queue writes only where safe, never lose user input.
- Accessibility: every control labelled (`accessibilityLabel`/`role`/`state`), logical focus order, VoiceOver and TalkBack tested via the available tooling, contrast from the verified table, no information by colour alone.
- Rewrite UX copy: short, human, verb-led buttons, helpful empty states, error messages that say what happened and what to do next.
- For every screen in `FEATURE_PARITY.md`, improve the flow (fewer taps, clearer hierarchy, better defaults) without removing capability. Document the key UX improvements in `docs/rewrite/UX_CHANGES.md`.

**Web version of the app**: same screens, adapted layout at `md`+ (sidebar navigation, multi-column dashboards, data tables with sort/filter, keyboard shortcuts for power users, hover and focus states), proper `<title>`/meta, deep links that work, no mobile-only gestures as the only way to do something.

---

## 7. Brand system and assets (the zip is the source of truth)

Extracted to `packages/brand/assets/`:

- `svg/`: `managie-horizontal-color-light.svg`, `…-color-dark.svg`, `…-mono-black/white.svg`, stacked, wordmark, `managie-icon-*.svg`, `managie-mark-*.svg`, and `favicon.svg`.
- `png/` and `webp/`: the same logos at many widths (`<name>-<width>w.png|webp`, transparent).
- `favicon/`: `favicon.ico`, 16/32/48 PNGs, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`.
- `social/`: Open Graph, X/Twitter, LinkedIn banners and profile pictures in png/jpg/webp.
- `app-icons/`: `icon-ios-1024.png` (opaque, for iOS), `adaptive-foreground-1024.png` + `adaptive-background-1024.png` + `adaptive-monochrome-1024.png` (Android adaptive/themed icon), `notification-icon-96.png` (white on transparent), `splash-icon-1024.png`.

Wire them correctly in `app.config.ts`: `icon`, `android.adaptiveIcon` (foreground, background colour `#3A3FE4`, monochrome), `web.favicon`, `expo-splash-screen` (background white and dark variant `#0E1330`, image `splash-icon-1024.png`), `expo-notifications` icon (`notification-icon-96.png`, colour `#3A3FE4`). For the marketing site copy only what is used into `apps/marketing/public/` and serve the SVGs/WebP/AVIF-friendly with correct `width`/`height`.

**Logo rules (law):** use the files unmodified; never redraw, re-type, recolour, stretch or add effects. Light backgrounds → `color-light`; dark → `color-dark`; busy photos → mono. Clear space ≥ half the tile height; minimum 120 px wide for the lockup, 16 px for the tile. Inline icon tile, if needed as a component:

```html
<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <rect width="120" height="120" rx="30" fill="#3A3FE4" />
  <path
    d="M60 52A14 14 0 0 1 88 52V82"
    fill="none"
    stroke="#FFB020"
    stroke-width="10"
    stroke-linecap="round"
  />
  <path
    d="M32 82V52A14 14 0 0 1 60 52V82"
    fill="none"
    stroke="#FFFFFF"
    stroke-width="10"
    stroke-linecap="round"
    stroke-linejoin="round"
  />
</svg>
```

**Design tokens** (single source in `packages/brand/tokens.ts`, generated into CSS variables and the Tailwind preset):

```
blue-50 #F0F1FE · 100 #E6E8FB · 200 #C9CCF8 · 300 #9EA3F2 · 400 #6E74EC · 500 #3A3FE4 (BRAND) · 600 #2D31C4 · 700 #232799 · 800 #1A1D70
ink #0E1330 · saffron #FFB020 (rare accent) · white #FFFFFF · mist #F4F5FB
text-2 #4A4F6E · text-muted #6B7090 (white backgrounds only) · text-on-dark-2 #AEB2D6 · link-on-dark #7B80F0 · amber-text #9A5B00
line rgba(14,19,48,.10) · line-dark rgba(255,255,255,.12)
radius 8 / 12 / 16 / 24 / pill · shadow tinted rgba(14,19,48,…) · ease cubic-bezier(.22,1,.36,1) · durations 150 / 250 / 450 ms
spacing: 4-pt base, 8-pt rhythm
```

**Verified contrast (use only these text/background pairs):** ink/white 18.2 · ink/mist 16.7 · white/ink 18.2 · white/blue-500 7.0 · blue-500/white 7.0 · blue-500/mist 6.4 · white/blue-600 8.9 · text-2/white 8.0 · text-2/mist 7.3 · text-muted/white 4.8 (never on mist, 4.4 fails) · saffron/ink 10.0 · text-on-dark-2/ink 8.8 · link-on-dark/ink 5.4 · amber-text/white 5.4. **Never as text:** saffron on white (1.8), blue-500 on ink (2.6). Add a unit test that computes WCAG contrast for every foreground/background token pair used in the themes (including the dark surfaces) and **fails CI below AA** (4.5:1 body text, 3:1 large text/UI).

---

## 8. Marketing website specification (`apps/marketing`)

**Goal:** make a visitor feel "this company is serious and has taste" within three seconds, and convert them to sign up. It must look like the same hand as the logo: geometric, calm, precise, confident. Light-first with ink and blue sections for rhythm.

**Pages (FR default `/fr`, plus `/ar` RTL and `/en`):** Home · Tools (index + one template page per tool, generated from a typed content file built from the real tools in the repo) · Pricing (only if pricing exists, MAD) · About · Contact (form with server-side validation + spam protection + WhatsApp/email link) · Legal (privacy, terms; scaffolds with placeholders, do not invent legal claims) · 404 using the arch shape.

**Home page sections, in order:**

1. **Sticky nav** (72 px, blur, bottom border after scroll): horizontal logo, links, FR/AR/EN switcher, primary CTA. Mobile: full-screen sheet, focus-trapped, Escape closes.
2. **Hero**: overline badge, H1 that states the concrete outcome (max 12 words), one supporting sentence, primary + secondary CTA, honest trust line, and on the right an **arch-framed product mockup built in HTML/CSS** with the real tokens (no stock screenshots, no blurry gradient pretending to be UI). On first load the logo's "m" strokes draw in once (stroke-dashoffset, 900 ms).
3. **Proof strip**: real client logos only; otherwise omit the section entirely.
4. **The tools**: bento grid (3 columns desktop / 2 tablet / 1 mobile), one card per real tool with icon tile, name, one-line benefit, "Learn more".
5. **How it works**: three numbered steps connected by a thin line.
6. **Feature deep-dives (2–3)**: alternating text / arch-framed mockup rows.
7. **Results**: big numbers, only if real.
8. **Pricing**: if it exists; monthly/annual toggle; MAD.
9. **Testimonials**: only real ones.
10. **FAQ**: 6–8 real questions answered from repo facts; native `<details>`/ARIA disclosure.
11. **Final CTA band**: blue-500 background, faint white arch outline, white button, WhatsApp if provided.
12. **Footer**: ink background, `color-dark` logo, link columns, language switcher, socials, legal, dynamic year.

**Visual rules:** container 1200, 12-col grid, section padding 128/96/64, breakpoints 640/768/1024/1280, backgrounds alternate white → mist → white → ink → white → blue. Outfit 600 headings with tracking −0.035em at ≥ 48 px and −0.02em at 24–47 px (never on Arabic), Inter body 17/1.65, max line length 68 characters, `text-wrap: balance` on headings. Buttons 48 px, radius 12, focus ring 3 px blue-300 (white on dark). Cards radius 24, 1 px line, tinted soft shadows, 2 px hover lift. Icons: Google Material Symbols Rounded (subset via icon_names), 2 px stroke equivalent.
**Motion:** reveal on scroll (opacity + 16 px translate, once, 60 ms stagger), 150–450 ms, honour `prefers-reduced-motion`. No parallax, no carousels, no cursor effects, no looping decoration.
**Do not:** purple-blue mesh gradients, glassmorphism stacks, neon glows, stock photos of people at laptops, 3D blobs, emoji icons, centred-everything layouts, fake logos/stats/testimonials, pop-ups on load, chat widgets over content, saffron buttons on white, saffron text on white, more than one saffron highlight per screen, extra colours or typefaces, any modification of the logo.

**Marketing engineering:** Lighthouse ≥ 95 in Performance/Accessibility/Best Practices/SEO (mobile, throttled); LCP < 2.5 s, CLS < 0.1, INP < 200 ms; fonts self-hosted via `next/font` with no layout shift; images AVIF/WebP with explicit dimensions; inline the logo SVG; no render-blocking scripts; zero third-party trackers by default. SEO: unique title/description per page and language, canonical, `hreflang`, Open Graph/Twitter cards using `social/og-image-light-1200x630.png`, JSON-LD (`Organization`, `SoftwareApplication`), `sitemap.xml`, `robots.txt`. Favicons from `favicon/` plus a `site.webmanifest` (name `managie.ma`, theme `#3A3FE4`). Contact form: zod validation on client and server, rate limiting, honeypot or Turnstile-style bot check, no secrets in the client, safe email sending.

---

## 9. Security requirements (non-negotiable)

Target: **OWASP ASVS Level 2** for web/API and **OWASP MASVS** for the mobile app. Say in the final report which controls you implemented and which are outside the repo (backend/infra) with exact recommendations. Never claim "zero vulnerabilities": claim only what was tested and list residual risk honestly.

**Secrets and supply chain**

- No secrets in source, bundles, logs, CI output or git history. Add `.env.example` (names only), `.gitignore` coverage, and a secret-scanning pre-commit hook and CI job (gitleaks). Report (location only) and recommend rotation for any secret ever committed.
- Lockfile committed, exact pins, `pnpm audit`/`osv-scanner` in CI, Renovate/Dependabot, minimal dependencies (justify each new one: maintained, popular, no install scripts unless necessary), `onlyBuiltDependencies`-style allowlist for lifecycle scripts, CI actions pinned by commit SHA, least-privilege `permissions:` in workflows.

**Authentication and sessions**

- Reuse the existing identity provider/backend if it is sound; otherwise recommend (and implement on the client side) OAuth/OIDC with PKCE. Strong password policy only if passwords exist (length ≥ 12, breached-password check, no composition theatre), argon2id or bcrypt on the server, MFA/passkeys where the backend supports them.
- Mobile tokens in **expo-secure-store**, never AsyncStorage/MMKV/logs. Web: **httpOnly + Secure + SameSite** cookies, never tokens in `localStorage`. Short-lived access tokens, rotating refresh tokens, server-side revocation, logout everywhere, re-auth for sensitive actions.
- If the app lets users create an account, add **in-app account deletion** (required by Apple App Store guideline 5.1.1(v) and Google Play policy) that actually deletes or anonymises data, and data export if the backend allows.

**Authorisation and data**

- Authorisation checked **server-side on every request and object** (no IDOR/BOLA): user can only read/write their own tenant/org data. Deny by default. If the backend is Supabase/Firebase: audit and fix RLS/security rules; never ship a service-role/admin key to any client.
- Validate and normalise **all** input with zod at every boundary (client forms, API handlers, deep links, push payloads, URL params). Output-encode. Parameterised queries only. Allowlist file uploads (type, size, content sniffing), store outside the web root, random names, serve with safe headers.
- Rate limiting and lockout on auth, contact and any expensive endpoint; idempotency keys for payments/creates; sensible pagination limits.

**Web (app + marketing)**

- Security headers on every response: strict **CSP with nonces** (no `unsafe-inline`/`unsafe-eval`), HSTS (preload-ready), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (deny camera/mic/geolocation unless used), `frame-ancestors 'none'`, COOP/CORP where compatible. CORS: explicit allowlist, no `*` with credentials. CSRF protection for cookie-authenticated mutations.
- No `dangerouslySetInnerHTML`/`innerHTML` with user content; if rich text is unavoidable, sanitise with DOMPurify and a strict allowlist. Subresource Integrity for any third-party script (prefer none). No open redirects: validate `redirect`/`next` params against an allowlist.

**Mobile**

- HTTPS only: Android `usesCleartextTraffic=false` and network security config, iOS ATS defaults untouched. Consider certificate pinning only if you can implement it with a safe rotation strategy (document the decision in an ADR; a bad pin bricks the app).
- Android: `allowBackup=false` (or restricted backup rules), exported components minimised, R8/ProGuard shrinking on release, no debuggable release builds. iOS: privacy manifest and required-reason API declarations complete, no unnecessary permissions (list every permission with its justification string in plain language, localised).
- Validate every deep link / universal link / App Link; never trust intent/URL parameters; verify the `assetlinks.json` and `apple-app-site-association` files. No WebViews with `file://` access or untrusted URLs; if a WebView is needed, allowlist origins and disable JS bridges.
- No sensitive data in logs, crash reports, clipboard, screenshots of sensitive screens (use FLAG_SECURE / privacy overlay on screens with sensitive data if the product has any), or analytics. Strip `console.*` in production builds.
- Optional but encouraged: biometric re-lock after background timeout, jailbreak/root signal as a **risk signal sent to the server**, not a hard block.

**Privacy and compliance**

- Data minimisation: collect only what the features need. Write a plain-language data inventory (`docs/rewrite/DATA_INVENTORY.md`). Prepare the App Store privacy "nutrition label" and Google Play Data Safety answers from it, and a privacy-policy scaffold aligned with Moroccan **Law 09-08 / CNDP** requirements (leave legal wording as clearly marked placeholders for a lawyer; do not invent legal claims). Cookie/consent notice only if non-essential cookies exist; minimal, non-blocking.

**Verification of security (do it, don't just claim it)**

- Run and fix findings from: `tsc`, ESLint security rules, `semgrep` (if available), `pnpm audit`/`osv-scanner`, `gitleaks`, and a header scan of the built web output (check headers programmatically in a test). Write security tests: authz (user A cannot access user B's object), input validation (malformed/oversized/injection payloads), rate-limit behaviour, open-redirect, CSP presence. Include results in `docs/rewrite/SECURITY_REPORT.md` with "fixed / accepted risk (why) / needs backend action".

---

## 10. Testing, CI and quality gates

- **Unit** (Vitest or Jest): pure logic, hooks, formatters, zod schemas, contrast test. **Component** (React Native Testing Library). **Web E2E** (Playwright: auth flow, the core tool flows, RTL/Arabic smoke, a11y with axe). **Mobile E2E** (Maestro flows for the critical paths: onboarding, login, core tool flow, logout, account deletion). Run what you can locally; if the Android emulator is unavailable say so and make sure the Maestro flows are written and CI-ready.
- **CI (GitHub Actions)**: install with frozen lockfile → format check → lint → typecheck → unit/component tests → build web (app + marketing) → Lighthouse CI on marketing → security jobs (gitleaks, audit, CodeQL or semgrep) → on `main`/tags: EAS build + (optionally) submit. Cache properly, set concurrency, least-privilege tokens.
- Bug policy: fix root causes, add a regression test for every bug you fix. Zero ESLint warnings, zero `tsc` errors, zero known console errors or React warnings in dev and prod builds. `npx expo-doctor` clean. No flaky tests.

---

## 11. Production readiness

- Environments: `development`, `preview`, `production`, each with its own config and keys (documented in `docs/rewrite/RUNBOOK.md`; values never committed). Typed env validation that fails fast at startup with a clear message.
- Release: version/`buildNumber`/`versionCode` strategy, `eas.json` profiles, OTA update channels, store metadata checklist (name, subtitle, description FR/AR/EN, keywords, screenshots plan, age rating, privacy URL, support URL, review notes with a demo account placeholder). I will create the Apple Developer / Google Play / Expo accounts; list exactly what I need to do and what you prepared.
- Reliability: error boundaries at route level, global crash handling, graceful degradation when the API is down, retry with backoff, health checks if there is an API, structured logging without PII.
- Performance budgets: app cold start < 2 s on a mid-range Android, JS bundle analysed and trimmed (lazy-load heavy routes, no unused libraries), web app Lighthouse ≥ 90.
- Docs: `README.md` (setup on Arch from zero in ≤ 10 commands, run on web/Android/iOS, test, build, release), `RUNBOOK.md` (deploy, rollback, rotate secrets, incident basics), ADRs, `CONTRIBUTING.md`, `SECURITY.md` (how to report vulnerabilities).

---

## 12. Order of work

1. Phase 0 pre-flight → Phase 1 audit and documents (commit).
2. Monorepo scaffold, tooling, CI, brand package with the zip assets, tokens, theme, i18n, contrast test (commit). The app must boot on web at the end of this step.
3. Shared UI kit + app shell (navigation, auth, theming, dark mode, error/empty/loading patterns).
4. Port features one by one following `FEATURE_PARITY.md`, highest-value first. Each feature: types + schemas → data layer → UI → tests → update parity table → commit.
5. Marketing site.
6. Security hardening pass over everything + security tests + report.
7. Performance, accessibility and RTL pass. Run the full `pnpm check`, build web, run E2E.
8. Release configuration (EAS, icons, splash, permissions), docs, runbook.
9. Final self-review against section 13, then the final report.

Update `PROGRESS.md` after each numbered step.

---

## 13. Definition of done and final report

Done means **all** of these are true and demonstrated by commands you ran:

- Every row in `FEATURE_PARITY.md` is `done` or `intentionally removed` with a reason I can read.
- `pnpm check`, `pnpm build`, and the test suites pass; web app and marketing site build and run; Android build or `expo prebuild` + release-config validation succeeds (or you state exactly what you could not run); iOS config validated and an EAS build command prepared.
- Security report complete; no Critical/High findings open that are in the repo's control; the rest listed with owners.
- Brand: logo, favicons, app icons, splash and social images wired correctly; contrast test green; Arabic RTL screens verified.
- Mobile UI reviewed screen by screen against section 6 (screenshots from the web build at phone width are acceptable proof if no emulator exists; say so).

**Final report (in chat and as `docs/rewrite/FINAL_REPORT.md`):** what was built, how to run it on Arch (exact commands), what I must do manually (accounts, secrets, store listings, DNS, backend fixes), a table of what you verified vs what you could not verify (especially iOS), residual risks, and the 10 most important UX improvements. Be honest and specific. Do not oversell.

---

## 14. Forbidden

Pushing or force-pushing; deleting `legacy/` or git history; committing secrets or `.env`; printing secrets; `sudo` without telling me; `curl | sh` installers; unpinned or "latest" dependencies in production code; disabling lint/type/security rules to get green; skipping tests to finish faster; inventing facts, features or customers; modifying the logo; silently dropping features; claiming something works that you did not run.

BEGIN WORK NOW: read everything above once more in full, summarise it in 15 lines, then start Phase 0.
Attached file: `/home/medrinnn/Downloads/managie-logos.zip`
