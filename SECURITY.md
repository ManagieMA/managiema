# Security policy

## Reporting

This repository is private. Report suspected vulnerabilities privately to the owner/maintainers. Do not open a public issue with exploit details. Include reproduction steps, impact and affected files/versions.

## Supported branch

- `main`

## Security expectations

- No secrets in git; configuration is via env names and provider secrets only.
- Owner-scoped authorization and least privilege for any cloud data.
- Validate every external input; never trust client-computed totals.
- Keep security headers on marketing/API; preserve the nonce CSP in `apps/marketing/proxy.ts`.
- Pin production dependencies and review updates before merge.
- Run the security tooling in CI before production launches.

## Current security status

See `docs/SECURITY_REPORT.md` for the full ASVS/MASVS status and residual risks. Key points:

- The app is local-first with **no authentication or cloud backend yet**; local data is unencrypted device storage. Do not put production customer data in it without device controls.
- `apps/api` is a notes scaffold with static bearer/local-preview identity, not the production shop API.
- Marketing nonce CSP and security headers were runtime-verified; `style-src` still allows inline styles.
- Legal/privacy pages are drafts pending owner and lawyer approval.
- GitHub secret scanning/push protection and branch protection must be enabled by the owner (commands in `docs/RUNBOOK.md`).
