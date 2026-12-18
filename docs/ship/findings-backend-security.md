# Findings — Backend and Security

## Verified
- `cargo test --workspace`: exit 0 (all workspace tests pass, including the new domain test `date_only_boundary_uses_casablanca_midnight`: `2026-12-18` maps to `2026-12-17T23:00:00+00:00`).
- `bun tools/api-smoke.ts`: 54 checks passed, 0 failed (`evidence/final-smoke-e2e-doctor.log`), including auth, tenant header, sales, credit notes, payments, reports date-only/empty/invalid bounds, demo gating, logo CRUD and validation.
- `bun run check` verifies OpenAPI freshness against Rust source (15 steps passed).
- `bun run build` scans client output for `PLACEHOLDER` and for secret values from `.env`: scanned 19 files, 4 secret values, none found.
- Tracked source scan for `PLACEHOLDER` in apps/packages/crates: none.
- Multi-tenant queries run under tenant transaction with RLS (`&mut PgConnection` inside tenant tx); outbox flush refuses to run when active business differs from queue owner.
- Logo upload rejects non-PNG/JPEG payloads, enforces 1 MiB limit and `Permission::SettingsManage`.
- Demo endpoint returns 404 when `DEMO_MODE` is not enabled.

## Not verified
- No external penetration test or dependency audit (`cargo audit` / `bun audit` not run in this environment).
- gitleaks was not installed/run; secret scan is the build-output scan plus manual `.env` exclusion check.
- Rate limiting, email/push/WhatsApp provider delivery not tested with live providers.
- Real payment gateway and tax authority integrations are not present and remain out of scope.

## Remaining P2
- Unused-code compiler warnings exist in Rust (`cargo check` warns only).
