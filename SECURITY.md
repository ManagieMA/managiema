# Security policy

## Reporting

This repository is private. Report suspected vulnerabilities privately to the owner/maintainers. Do not open a public issue with exploit details. Include reproduction steps, impact and affected files/versions.

## Supported branch

- `main`

## Security expectations

- No secrets in git; configuration is via env names and provider secrets only. `.env` stays untracked.
- Tenant data is isolated by Postgres row-level security; billing and admin tables are platform-level and admin routes require an email in `PLATFORM_ADMIN_EMAILS`.
- Validate every external input; never trust client-computed totals.
- Keep security headers on marketing/API; preserve the nonce CSP in `apps/marketing/proxy.ts` and the headers in `infra/cloudflare/`.
- Pin production dependencies and review updates before merge.
- Webhook calls must carry a valid `X-Managie-Signature` (HMAC-SHA256, ±300 s window). Never disable this check in production.
- Run the security checks in CI before production launches.

## Current security status

See `docs/SECURITY_REPORT.md` for the full status and residual risks. Key points:

- The Rust API uses opaque bearer sessions, argon2id password hashing and Postgres RLS per business.
- Billing webhooks are signed and replay-guarded; admin actions are audited.
- `BILLING_PROVIDER=mock` is refused when `APP_ENV=production`.
- Legal/privacy pages are drafts pending owner and lawyer approval.
- GitHub secret scanning/push protection and branch protection must be enabled by the owner (commands in `docs/SHIPPING_GUIDE.md`, section 12).
- Real gateway sandbox, dependency scans (gitleaks, trivy, audit) and a restore drill are not verified yet. They are in `docs/LAUNCH_CHECKLIST.md`.
