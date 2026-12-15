# Security policy

## Reporting

This repository is private. Report suspected vulnerabilities privately to the owner/maintainers (do not open a public issue). Include reproduction steps, impact, and affected files/versions.

## Supported branch

- `rewrite/universal` (active rewrite)

## Security expectations

- No secrets in git.
- Owner-scoped authorization for all data access.
- Input validation at every boundary.
- Security headers on web/API responses.
- Dependency updates reviewed before merge.

## Known deployment prerequisites

- Apply Supabase owner-scoped RLS/storage SQL before production (`docs/rewrite/SECURITY_AUDIT.md`).
- Configure real Freebuff/OIDC and D1 credentials via secrets.
- Provide real privacy/terms/legal contact handling before public launch.
