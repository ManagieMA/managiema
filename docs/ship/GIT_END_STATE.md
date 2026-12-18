# Git end state — 2026-12-18

- Branch: `main` only (no other local or remote branches; worktrees: none).
- Latest commit at push time: `8d6230a` — `feat: add Moroccan billing, deploy automation and shipping guide`
  (followed by this docs-only commit).
- Tag pushed: `v1.0.0-rc1` on green `main`.
- Remote: `origin` = `git@github.com:ManagieMA/managiema.git`; `main` pushed without force.
- Working tree clean; `.env` and secrets not committed; build scan found 0 secret leaks.
- Backup bundle: `~/Projects/managie.ma-backup-20261218-1918.bundle` (verified).
- CI: runs on GitHub Actions after push; they could not be watched from this
  environment (`gh` not installed, no GitHub token). Check
  https://github.com/ManagieMA/managiema/actions — the `Deploy` workflow skips
  staging cleanly until cloud secrets exist and fails production loudly until
  production secrets exist.
- Gates run before push: `bun run check` 15/15, `cargo test --workspace` green,
  `bun run build` clean, `bun run test:billing` 70/70, `bun tools/e2e-web.ts`
  33 pages / 0 errors, load probe 1,814 requests / 0 errors.
