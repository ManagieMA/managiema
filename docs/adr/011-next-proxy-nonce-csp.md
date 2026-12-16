# ADR 011 — Next 16 proxy with per-request nonce CSP

Status: accepted (2026-12-16).

## Context

Marketing needed a strict CSP without inline script risk. Next 16.5 renamed `middleware.ts` to `proxy.ts`. Static prerendered pages cannot receive a per-request nonce, so nonce CSP on SSG would block Next scripts.

## Decision

- Use `apps/marketing/proxy.ts` (default export `proxy`) to create a random nonce per request, set the CSP header (`script-src 'self' 'nonce-…' 'strict-dynamic'`), set HSTS/nosniff/DENY/referrer/permissions/COOP/CORP, and forward the nonce in `x-nonce`.
- Await `headers()` in the locale layout so locale pages render dynamically and Next adds the nonce to all script tags. Pass the nonce to `JsonLd`.
- Keep `style-src 'unsafe-inline'` for now because Next/React style props and the app CSS pipeline need it; this is a documented residual risk.

## Consequences

- All marketing routes are server-rendered per request, not statically cached.
- Runtime smoke confirmed the CSP header nonce matches 15 script tags on `/fr`.
- Deploy target must support a Node/Next server (or equivalent), not static export, unless the CSP design is revisited.
