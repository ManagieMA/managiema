# Git End State

Date: 2026-12-18.

- `main` pushed to `origin/main` without force: `593a29e..134114d`.
- Verified commit on `main`: `134114d` — "fix: repair reports, accounting and POS flows; add native mobile scan and ship evidence".
- Tag created and pushed on that commit: `v0.2.0-rc1` (annotated).
- Branch `swarm/wip-baseline` deleted after `git rev-list --count main..swarm/wip-baseline` returned `0` (it pointed at `571b177`, an ancestor of `main`).
- Local branches remaining: `main` only.
- Gates were green before commit and push: `bun run check` 15/15, `cargo test --workspace` exit 0, desktop tests 26/26, `bun run build` passed, API smoke 54/54, web audit 31 pages / 0 errors, mobile typecheck + Android bundle export passed, doctor passed. Evidence in `docs/ship/evidence/`.
- CI workflow `.github/workflows/ci.yml` was added in this commit and pushed. It could not be watched from this machine because `gh` is not installed and no GitHub token is available. Confirm the first run on GitHub before treating the release as final.
- Backup bundle kept at `~/Projects/managiema-ship-backup-20261218-0912.bundle`.
