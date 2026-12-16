# Security report

Date: 2026-12-16. Target: OWASP ASVS L2 (web/API) and MASVS (mobile). This report covers the current `main` state; legacy findings remain in `docs/rewrite/SECURITY_AUDIT.md`.

## Verified in this pass

- **No secrets in git working tree:** lightweight scanner (`pnpm check:secrets`) found no private keys, cloud tokens, Stripe live keys or assigned secret values. Manual review found only env names in docs/config. `gitleaks`, `semgrep`, `osv-scanner` were not installed locally, so this is not a substitute for them.
- **Dependencies:** `pnpm audit --audit-level=high` reports no high/critical advisories; 5 moderate advisories remain (transitive/dev ecosystem). Report and triage before release.
- **Marketing headers (runtime verified with `next start`):** CSP with per-request nonce on script tags (`script-src 'self' 'nonce-…' 'strict-dynamic'`), HSTS `max-age=63072000; includeSubDomains; preload`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, strict referrer policy, restrictive Permissions-Policy, COOP/CORP, `no-store` on contact API.
- **Contact API:** strict JSON content-type/length checks, zod validation, honeypot, same-origin check by `Origin` vs `Host` (cross-origin POST got 403 in smoke; same-origin 200), in-memory rate limit, returns a `mailto:` payload without echoing secrets.
- **Redirects:** `/app` 307 to `NEXT_PUBLIC_APP_URL` (default localhost) with `?demo=1`; no user-supplied redirect target.
- **App config:** Android cleartext traffic disabled, `allowBackup: false`, R8/minify and resource shrinking enabled for release; demo tenant isolated from real workspace; no Supabase/TanStack/API-client code left in the app.
- **Build output:** placeholder scan clean, including HTML from the runtime smoke.
- **No production data touched:** no database migrations or external data writes were performed.

## Residual risks and gaps

| ID   | Severity | Area             | Finding / risk                                                                                                                                           | Required fix                                                                                           |
| ---- | -------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| R-01 | High     | Auth/tenant      | No authentication or server authorization; app data is single-device local storage. Anyone with device/browser access can read or modify workspace data. | Add OIDC/PKCE + httpOnly web sessions, server-side authz, RLS, device encryption/biometric option.     |
| R-02 | High     | Backend          | Shop data has no server backup/sync; clearing storage loses data. Outbox is queued locally only and not replayable.                                      | Build idempotent sync API with audit log and restore drills.                                           |
| R-03 | High     | Legal/compliance | Legal pages and company identity are drafts/empty; no CNDP/consumer review; store privacy declarations not prepared.                                     | Owner + lawyer complete and approve; fill settings defaults.                                           |
| R-04 | Medium   | Marketing CSP    | `style-src` still allows `'unsafe-inline'`.                                                                                                              | Move inline style usage to classes/nonces or document risk acceptance; test before tightening.         |
| R-05 | Medium   | Contact endpoint | Rate limit is in-memory per process; no persistent spam protection; no mail delivery.                                                                    | Durable rate limit / provider with abuse controls when mail is enabled.                                |
| R-06 | Medium   | API scaffold     | Worker uses static bearer/local-preview identity; rate limit in memory; D1 id is placeholder; not a shop backend.                                        | Throwaway for production; build real API/auth; rotate any token.                                       |
| R-07 | Medium   | Mobile           | No iOS privacy manifest, ATS review, associated domains/App Links files; release binary/debuggable settings not device-tested.                           | Add manifests/links, build release with EAS, inspect APK/IPA and test.                                 |
| R-08 | Medium   | Dependencies     | 5 moderate advisories; no gitleaks/semgrep/osv in local toolchain.                                                                                       | Run full scanners in CI; update transitive deps without breaking Expo pins.                            |
| R-09 | Medium   | GitHub           | Secret scanning/push protection and `main` protection not enabled (no `gh`).                                                                             | Run documented `gh api` commands.                                                                      |
| R-10 | Low      | Web app          | Static export served without CSP by default; marketing headers do not cover the app host.                                                                | Add headers/CSP at app host or serve app through Next/edge config; local storage is origin-accessible. |
| R-11 | Low      | Observability    | No production error tracking/alerts; silent AsyncStorage write failures are ignored.                                                                     | Add PII-scrubbed logging/monitoring and user-visible persistence error state.                          |

## ASVS / MASVS status summary

| Control area                     | Status                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| ASVS V1–V2 Architecture/Auth     | Not met (no auth/backend); ADR documents local-only limitation                                                 |
| ASVS V3 Session                  | Not applicable yet (no sessions)                                                                               |
| ASVS V4 Access control           | Not met for cloud; local-only; permissions matrix unused                                                       |
| ASVS V5 Validation/serialization | Partially met: zod at contact/API, strict TS, integer parsing; local store parse fallback                      |
| ASVS V6–V7 Crypto/session data   | Not applicable yet; AsyncStorage unencrypted (documented)                                                      |
| ASVS V8 Data protection          | Partially met: HTTPS/headers on marketing, no secrets; local unencrypted data and no server retention controls |
| ASVS V9 Communications           | Partially met: HSTS/CSP/nonce verified; style-src inline; app host headers missing                             |
| ASVS V10 Malicious code          | Greenfield deps pinned; audit no high/critical; full SCA tooling pending                                       |
| ASVS V11 Business logic          | Domain tests cover money/ledger/credit/numbering; local concurrency not covered                                |
| ASVS V12–V13 Files/API           | Contact API/Worker validated; no file upload feature yet                                                       |
| ASVS V14 Configuration           | Marketing headers good; GitHub protections and production env pending                                          |
| MASVS-STORAGE                    | Local data unencrypted; no tokens yet; backup disabled on Android                                              |
| MASVS-CRYPTO                     | No custom crypto; no credential storage yet                                                                    |
| MASVS-AUTH                       | No auth yet (blocking for cloud)                                                                               |
| MASVS-NETWORK                    | Cleartext disabled; no pinning decision recorded for backend                                                   |
| MASVS-PLATFORM                   | Minimal permissions; camera/PDF/push not implemented; deep-link files missing                                  |
| MASVS-CODE                       | Strict TS, lint, tests, pinned deps; no release binary inspection                                              |
| MASVS-RESILIENCE                 | R8/shrink enabled in config; root/jailbreak signals not implemented                                            |

## Disclosure

Report vulnerabilities privately to the owner. Do not include secrets in reports. No credential values appear in this repository or in this document.
