# Security report (rewrite)

Date: 2026-12-15. Target: OWASP ASVS L2 (web/API) + MASVS-minded mobile controls. This report is factual; unverified items are listed.

## Fixed / mitigated in code

- **S-05 dependency risk:** `ws` forced to `8.23.2` via pnpm override (lockfile updated). `pnpm audit`/CI workflow included but `pnpm audit` not executed in this session.
- **S-06 headers (API):** Hono API sets `Content-Security-Policy: default-src 'none'; base-uri 'none'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (camera/mic/geolocation disabled), `Cross-Origin-Resource-Policy: same-site`, `Cache-Control: private, no-store`, HSTS on HTTPS. Verified by Vitest.
- **S-06 headers (marketing):** Next config sets CSP/HSTS/XCTO/XFO/Referrer/Permissions/COOP/CORP/X-DNS-Prefetch. Verified by local `next start` + `curl -I`.
- **S-07 rate limiting:** in-memory fixed-window rate limits added to API note routes and marketing `/api/contact`. Limitation: per-process only; production needs shared store (KV/Durable Object/Redis).
- **S-08 CORS/origin:** API allows same-origin CORS only for configured app origin; browser mutation requests require same-origin (`Origin`/`Sec-Fetch-Site`). Requests with neither Origin nor Sec-Fetch-Site are treated as non-browser (not a browser CSRF vector) but still require auth; this supports native/API clients while preserving browser CSRF defense. Residual risk documented.
- **S-09 contact abuse:** contact form uses zod validation client+server, honeypot, same-origin check, rate limit, no-store response; returns `mailto:` link (no mail provider). No message persistence.
- **S-04/S-01 partial:** app `saveSettings()` is disabled (returns false) until owner-scoped Supabase RLS/table exists; UI shows explicit warning. Supabase reads use anon client only for public config; no service role key in client.
- **S-12:** API errors are generic; no stack traces returned. App shows explicit error states.
- **S-13:** zod schemas validate notes/settings/API payloads.
- **Secrets:** no `.env` committed (`.env.example` only). Manual scans of working tree/history found no secret values. `gitleaks` not installed locally; CI workflow runs gitleaks.

## Tests / verification

- `apps/api` Vitest: auth required, owner scoping, invalid bodies, oversize, idempotency, foreign origin rejected, no-origin non-browser mutation accepted (201), security headers/cache-control. 27 tests total across repo passed.
- `pnpm check` passed (typecheck/lint/test/format/API wrangler dry-run).
- `next start` smoke: `/fr` 200 with security headers; `/api/contact` same-origin POST 200.

## Not fixed / owner action required

- **S-01/S-02/S-03/S-04 (Critical/High):** Supabase RLS/storage policies and owner-scoped schema must be applied by owner using SQL in `docs/rewrite/SECURITY_AUDIT.md`. Do not use legacy public policies with real data.
- **Native auth:** no end-to-end OIDC PKCE mobile flow implemented. API supports local-preview identity on loopback and optional static bearer-token auth for non-browser clients (`API_BEARER_TOKEN`); production needs a proper user auth/session strategy and token rotation.
- **Rate limit store:** in-memory only.
- **S-10 supply chain:** deps pinned in lockfile; Renovate configured; no SBOM/provenance signing.
- **Scanners unavailable locally:** `gitleaks`, `semgrep`, `osv-scanner`, `npm audit` (npm absent) not run locally.
- **CSP:** marketing CSP allows `'unsafe-inline'` scripts/styles required by Next/static rendering; tighten with nonce/hash when deployment pipeline supports it.
- **Account deletion/export/privacy/legal:** placeholders; required before store launch.
