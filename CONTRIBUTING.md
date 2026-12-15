# Contributing

## Branching / commits

- Work on `rewrite/universal` or short-lived branches from it.
- Small atomic commits. Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`).
- Do not push, force-push, or delete legacy code without owner approval.
- Never commit secrets, `.env` files, tokens, or private keys.

## Before opening/handing off changes

```sh
pnpm check
pnpm build
```

If you cannot run a required verification (Android/iOS/scanners), say so explicitly.

## Code rules

- Strict TypeScript; no `any`, no unexplained `@ts-ignore`.
- Validate external input with zod at boundaries.
- Keep UI accessible (labels, focus, keyboard, RTL, contrast).
- Keep changes minimal and consistent with existing patterns.
- Add/update tests for behavior/security changes.

## Security

- Report vulnerabilities privately (see `SECURITY.md`).
- Do not add telemetry/trackers without updating privacy/data inventory docs.
