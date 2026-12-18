# Contributing

## Branching and commits

- Work on `main` or short-lived branches created from `main`. Do not rewrite pushed history or force-push.
- Use small commits with Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`).
- Never commit secrets, `.env` files, tokens, private keys or personal data.

## Before committing

```sh
bun run check          # cargo check, TypeScript typecheck, OpenAPI freshness
cargo test --workspace # Rust tests
bun run build          # build + PLACEHOLDER scan + secret scan
```

For changes that touch the API, web or billing, also run the matching test (local API must be on port 8080):

```sh
bun run test:api
bun run test:e2e:web      # needs API and web running
bun run test:billing      # needs API with BILLING_PROVIDER=mock
bun run test:desktop      # desktop shell tests
```

If a check cannot run here (device build, Docker, cloud deploy, gateway sandbox), say so in the commit or PR notes.

## Code rules

- Strict TypeScript; no `any`, no unexplained suppressions.
- `#![forbid(unsafe_code)]` in Rust crates.
- Money is integer centimes from `@managie/domain` / `crates/domain`; never use floating point for money.
- Use the domain crate for TVA, ledger/CMUP, credit allocation, numbering, identifiers and Casablanca dates.
- Validate external input at boundaries (forms, API bodies, URL params).
- Keep UI accessible and localized in FR/AR/EN; Arabic is RTL. Blue is the only action colour.
- Never edit issued invoices in place; use a credit note (avoir). The database trigger enforces this for billing invoices too.
- Never delete customer data for non-payment. After grace the shop is read-only; export stays open.
- Mobile and desktop show plan status only. No prices, no buy buttons, no link to a payment page.
- Keep brand source logos unmodified.
- Update `docs/DATA_INVENTORY.md` when you add data collection, analytics, storage or third-party processing.
- New environment key? Add it to `config/env.manifest.json`, then run `bun run gen` and `bun run doctor`.
- Changed an API route? Run `bun run gen` to refresh OpenAPI and the client schema, then `bun run check`.

## Security

Report vulnerabilities privately (see `SECURITY.md`). Do not open public issues with exploit details.
