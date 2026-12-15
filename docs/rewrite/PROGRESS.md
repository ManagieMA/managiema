# Rewrite progress

Last updated: 2026-12-15

## Done

- Phase 0: verified toolchain (`git 2.56.1`, `node v26.14.0` = Node 26 LTS line, OpenJDK 27; no `ANDROID_HOME`/`adb`; no `gh`; `corepack` absent because Node 25+ removed it).
- Cloned private repo over SSH into `~/Projects/managiema` and created branch `rewrite/universal`.
- Confirmed `~/Downloads/managie-logos.zip`; extracted with `bsdtar --strip-components=1` into `packages/brand/assets/`. Verified folders: `app-icons/` (6), `favicon/` (10), `png/` (117), `social/` (24), `svg/` (20), `webp/` (117). Brand source files were not modified; copies were made where apps need them.
- Phase 1: audited legacy repo and committed audit docs (`5903cfa`). Legacy baseline verified before rewrite: `bun install --frozen-lockfile --ignore-scripts`, `bun run typecheck`, `bun test` (4 pass / 33 assertions), `bun run build`; `bun audit` reported high `ws` advisory (overridden to `ws@8.23.2` in rewrite root).
- Phase 2 scaffold started: monorepo root/tooling, workspaces, brand tokens/generator/tests, typed i18n, API client schemas, Expo Router shell, Hono API, Next marketing app, CI workflows, lockfile.
- Fixed blocking issues found during verification: removed invalid Expo `newArchEnabled` config; fixed NativeWind Tailwind preset wiring (`nativewind/preset`); added missing `react-native-css-interop`; switched web favicon to PNG for Expo export compatibility; pinned TS to `6.0.3` and `expo-build-properties` to `57.0.24` (SDK 57-compatible, verified on npm); made Wrangler dry-run use `--config wrangler.toml` to avoid repo-root generated config conflict.
- Auth/security adjustment: API rejects cross-origin browser mutations (Origin/Sec-Fetch-Site same-origin check) but allows non-browser requests with no Origin/Sec-Fetch-Site after auth (not a browser CSRF vector). Freebuff SDK was removed; API now uses local-preview identity on loopback and optional static bearer token (`API_BEARER_TOKEN`) for non-browser clients. Residual risk until real user auth is implemented.

## Verified commands (rewrite)

- `node .tools/pnpm10/bin/pnpm.cjs install --lockfile-only --ignore-scripts --prefer-offline --network-concurrency=32 --store-dir .pnpm-store` (pass)
- `node .tools/pnpm10/bin/pnpm.cjs install --frozen-lockfile --ignore-scripts --prefer-offline --network-concurrency=32 --store-dir .pnpm-store` (pass)
- `PATH="$PWD/.tools/pnpm10/bin:$PATH" node .tools/pnpm10/bin/pnpm.cjs typecheck` (pass)
- `PATH="$PWD/.tools/pnpm10/bin:$PATH" node .tools/pnpm10/bin/pnpm.cjs lint` (pass)
- `PATH="$PWD/.tools/pnpm10/bin:$PATH" node .tools/pnpm10/bin/pnpm.cjs test` (pass, Vitest: 3 files / 27 tests)
- `PATH="$PWD/.tools/pnpm10/bin:$PATH" node .tools/pnpm10/bin/pnpm.cjs check` (pass; includes Prettier check and API Wrangler dry-run)
- `PATH="$PWD/.tools/pnpm10/bin:$PATH" node .tools/pnpm10/bin/pnpm.cjs build` (pass; marketing Next build + API Wrangler dry-run + Expo web export)
- `PATH="$PWD/.tools/pnpm10/bin:$PATH" node .tools/pnpm10/bin/pnpm.cjs --filter @managie/app build:web` (pass; exported to `apps/app/dist`)
- `node ../../.tools/pnpm10/bin/pnpm.cjs exec expo-doctor` in `apps/app` (17/21 checks passed; 4 failures are environment/tooling limitations: npm unavailable for version checks and dependency-tree checks; no Expo package-version mismatch reported)
- Local smoke: `next start` served `/fr` with HTTP 200 and expected metadata tags; `POST /api/contact` with same-origin JSON returned HTTP 200 and `mailto:` payload.
- Security/data checks: no committed `.env`; manual working-tree/git-history scans found no secret values. `gitleaks`/`semgrep`/`osv-scanner`/`gh` unavailable locally (CI workflows include them).

## In progress / next

- Update `docs/rewrite/FEATURE_PARITY.md` with honest statuses/evidence.
- Write required docs: `SECURITY_REPORT.md`, `DATA_INVENTORY.md`, `UX_CHANGES.md`, `README.md`, `RUNBOOK.md`, `CONTRIBUTING.md`, `SECURITY.md`, `FINAL_REPORT.md`.
- Make small atomic Conventional Commits on `rewrite/universal` (no push).

## Decisions / assumptions

- Local pnpm entry point: `node .tools/pnpm10/bin/pnpm.cjs` (JS-only pnpm 10.15.1). `.tools/pnpm10/bin/pnpm` shim added/ignored for Turbo PATH lookup.
- Fast install path used: lockfile-first + frozen + `--ignore-scripts --prefer-offline --store-dir .pnpm-store --network-concurrency=32`.
- Stack pins kept to verified stable/SDK-57-compatible versions (Expo SDK 57 / RN 0.86 / React 19.2.3 / NativeWind 4.2.7 / Tailwind 3.4.19 / Next 16.5.1).
- Bundle identifier `ma.managie.app` used as assumption (no published store config found).
- Supabase schema treated as external fixed contract; no destructive migration. Owner-scoped RLS/storage fixes required before production.
- Marketing contact endpoint is server-validated and rate-limited but does not send email (no provider configured); it returns a `mailto:` link.

## Blockers / residual risks

- Android local emulator/device verification unavailable (`ANDROID_HOME` unset, `adb` missing).
- iOS cannot be built/verified locally on Linux; EAS build requires credentials.
- `gitleaks`, `semgrep`, `osv-scanner`, `gh` not installed locally.
- Supabase anon-key data model is unsafe until owner applies RLS/storage SQL from audit.
- Native API auth is not implemented end-to-end; API CORS/same-origin guards protect browser flows, but production needs explicit native auth strategy (token/OIDC PKCE) and rate-limit store.
- In-memory API/marketing rate limits are per-process only.

## Commands to resume

```sh
cd ~/Projects/managiema
export PATH="$PWD/.tools/pnpm10/bin:$PATH"
git status --short --branch
node .tools/pnpm10/bin/pnpm.cjs check
node .tools/pnpm10/bin/pnpm.cjs build
```
