# ADR 005 — Next.js App Router marketing site

- Status: Accepted
- Context: Legacy marketing is a client-routed Vite SPA with hand-written SEO meta updates. Requirements include SSG/SSR SEO, i18n, blog-readiness and shared tokens.
- Decision: Build `apps/marketing` with Next.js App Router, TypeScript, Tailwind using the brand preset, `next-intl`, and self-hosted `next/font` fonts. Share tokens, zod schemas and i18n keys; do not import React Native components.
- Consequences: Better SEO/performance baseline; separate web build and security-header configuration; contact form uses a server route with validation/rate limit.
