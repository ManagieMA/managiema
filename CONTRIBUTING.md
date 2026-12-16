# Contributing

## Branching and commits

- Work on `main` or short-lived branches created from `main`; do not rewrite pushed history or force-push.
- Use small atomic commits with Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`).
- Never commit secrets, `.env` files, tokens, private keys or personal data.

## Before committing

```sh
pnpm check
pnpm test
pnpm build
pnpm check:placeholders
pnpm check:secrets
```

Hooks in `lefthook.yml` run Prettier, ESLint and the lightweight secret scan on staged files, and `pnpm check && pnpm test` on push. If a required verification cannot run (Android/iOS/scanners), say so explicitly in the commit/PR notes.

## Code rules

- Strict TypeScript; no `any`, no unexplained suppressions.
- Money is integer centimes from `@managie/domain`; never use floating point for money.
- Use `@managie/domain` for TVA, ledger/CMUP, credit allocation, numbering, identifiers and Casablanca dates.
- Validate external input at boundaries (forms, API bodies, URL params).
- Keep UI accessible and localized in FR/AR/EN; Arabic is RTL. Blue is the only action colour.
- Never edit issued invoices in place; use a credit note (avoir) concept.
- Keep brand source logos unmodified.
- Update `docs/DATA_INVENTORY.md` when adding data collection, analytics, storage or third-party processing.

## Security

Report vulnerabilities privately (see `SECURITY.md`). Do not open public issues with exploit details.
