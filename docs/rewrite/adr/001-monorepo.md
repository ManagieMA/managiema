# ADR 001 — pnpm workspaces + Turborepo monorepo

- Status: Accepted
- Context: One TypeScript codebase must ship Expo app, Next.js marketing site, hardened API and shared packages. Legacy uses Bun/Vite with one package.
- Decision: Use pnpm workspaces with a committed frozen lockfile, exact pins, and Turborepo for task orchestration.
- Consequences: Fast reproducible installs, shared configs/packages, CI caching; migration off `bun.lock`; requires user-level pnpm install because Node 26 no longer bundles Corepack.
