# ADR 008 — Brand assets immutable; strict security headers and tests

- Status: Accepted
- Context: Brand zip is the source of truth; token contrast values are supplied; legacy web has no CSP/security headers and uses Google Fonts CDN.
- Decision: Store unmodified assets in `packages/brand/assets`, generate tokens into TS/CSS/Tailwind, add a WCAG contrast unit test failing below AA, self-host fonts, and enforce nonce CSP/HSTS/nosniff/referrer/permissions/frame headers on every web response with programmatic header tests.
- Consequences: No logo edits or extra colours; CI fails on contrast regressions; header configuration must be checked for both Next and static/Worker responses.
