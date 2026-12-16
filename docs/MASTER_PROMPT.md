# Master prompt (retained copy)

This file keeps the working brief for this repository. The original full rewrite brief is archived at `docs/rewrite/MASTER_PROMPT.md` (date 2026-12-15). The delivery brief for the final pass is summarized below so a future session can resume without losing constraints.

## Goal

Make managie.ma production-ready for Moroccan shops:

- Expo universal app (web/iOS/Android) for POS, stock, sales, invoices, credit, cash, reports and settings.
- Next.js FR/AR/EN marketing site with honest product facts, pricing and legal drafts.
- Strict TypeScript monorepo, shared domain logic, integer centimes, configurable TVA, gapless per-year invoice numbers, append-only stock ledger with CMUP, Africa/Casablanca dates, RTL support.
- Security and quality gates, honest documentation, and one `main` branch on GitHub.

## Hard constraints

- Never print, commit or log secrets. No `sudo`, no `curl | sh`, no unpinned production dependencies.
- No floats for money. No plain Postgres sequences for invoices. No editing issued invoices.
- Never modify source logo files. No `PLACEHOLDER`, sample marketing claims, invented metrics or lorem in production output.
- No force-push or history rewrite. Do not delete branches until their commits are verified reachable from `main`.
- Do not delete legacy code before a backup bundle and tag exist.
- Never claim an unexecuted check passed. Report verified and unverified items separately.

## Final deliverables

- Working code, tests, CI, docs at the repository root and in `docs/`.
- `docs/PRODUCTION_READINESS.md` with traffic lights, owners and blockers.
- `docs/FINAL_REPORT.md` with verified/unverified items, residual risks and git end-state proof.
- Single `main` branch pushed to GitHub; other branches removed only after reachability checks.
- Documented owner/accountant/lawyer decisions and the commands to enable GitHub protections if local tooling cannot.
