# Migration plan

## Order of work

1. Phase 0/1: clone, branch, extract brand, audit, parity/security/architecture docs. **This step does not change runtime code.**
2. Phase 2: move legacy tree to `legacy/`; scaffold pnpm/Turborepo; add brand tokens, config, i18n, api-client schemas and contrast test; make Expo web app boot.
3. Phase 3: shared UI kit and app shell (navigation, theming, auth boundary, loading/empty/error/offline patterns).
4. Phase 4: port features in `FEATURE_PARITY.md` order: API contract first, then dashboard screens, then settings, then notes. Update parity row + tests per feature.
5. Phase 5: Next.js marketing site with real tools/prices/placeholders only.
6. Phase 6: security hardening + security tests + `SECURITY_REPORT.md`.
7. Phase 7: perf/a11y/RTL pass; full `pnpm check`, web builds, Playwright.
8. Phase 8: EAS/release config, docs/runbook, final report.

## Data migration

- **Never destructive.** Before any Supabase change: use Dashboard → Database → Backups to export a full backup and record the timestamp in the runbook (no values in git).
- Supabase: add nullable `owner_id uuid` columns, backfill to a user id chosen by the owner, then set `not null`, drop demo policies and create authenticated owner policies from `SECURITY_AUDIT.md`. Rollback = re-create the two demo policies and drop the new columns only if no writes occurred after migration.
- `app_settings`: migrate from fixed `id='default'` to owner-scoped rows; preserve the JSON blob; validate with zod; rollback by writing the original blob back to `default`.
- Storage: make `managie` private and move files under `<owner_id>/`; issue signed URLs. Rollback = restore public bucket and old policies only if no sensitive files were uploaded.
- D1 notes: table is owned by `owner_sub`; no destructive migration needed. Add indexes/reversible D1 migrations only.
- Existing users may need **one re-login** because auth/session storage changes. Do not delete user records.

## Risks and mitigations

| Risk                                                           | Mitigation                                                                                                                  |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Supabase has no ownership column, so backfill owner is unknown | Requires owner decision; all unassigned rows remain unreadable under new RLS until explicitly assigned. No automatic guess. |
| NativeWind v5 RC / Expo 58 mismatch                            | Use documented stable pair from ADR 002 and verify with `expo-doctor`.                                                      |
| Moving legacy code could break history                         | Use `git mv`; keep commit history; do not delete `legacy/`.                                                                 |
| Porting read-only UI could silently drop actions               | Every row in `FEATURE_PARITY.md` must be `done` or visibly `intentionally removed`.                                         |
| Security fixes may break demo mode                             | Keep demo mode loopback/local only; never allow anon write in preview/production.                                           |
| iOS cannot be built on Linux                                   | Prepare EAS config and commands; report unverified iOS build honestly.                                                      |

## Rollback plan

- Code: each atomic commit is revertible; branch `rewrite/universal` never force-pushed. `legacy/` remains available until explicit approval.
- Infrastructure: restore provider backup and previous RLS/storage policies; redeploy previous Worker asset from pre-change commit.
- OTA: only JS-compatible changes; use EAS update rollback channel with a previously validated runtime version. Native config changes require a new build.
- Stop condition: if authz tests fail or RLS migration cannot be verified, do not ship production; keep legacy deployment running.

## Owner actions required before production

1. Supply real Supabase project values via provider/CI secrets; decide owner for existing demo rows.
2. Apply Supabase SQL fixes in `SECURITY_AUDIT.md` after backup.
3. Provision a real Cloudflare D1 database id and OIDC/bearer auth secrets.
4. Create Expo/Apple/Google accounts and EAS credentials; approve store listings and privacy URLs.
5. Provide real WhatsApp/social/legal/annual-pricing facts to replace visible placeholders.
