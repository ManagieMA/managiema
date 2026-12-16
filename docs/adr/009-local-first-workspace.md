# ADR 009 — Local-first workspace for the current release

Status: accepted (2026-12-16).

## Context

The rewrite had no production backend, auth or RLS. Shipping a UI that read/wrote Supabase with public policies was unsafe, and pretending a backend existed would break offline shops.

## Decision

The app stores a versioned workspace in AsyncStorage/localStorage via Zustand. Real data (`managie.business.v2`) and demo data (`managie.demo.v2`) are separate keys; the demo resets daily in Africa/Casablanca. Every mutation appends a queued outbox command, but the outbox is not replayed yet. The API Worker remains only a legacy notes scaffold.

## Consequences

- The app works offline on one device and can be tested without cloud accounts.
- No multi-device sync, roles enforcement or server-side tamper resistance.
- Data is unencrypted device storage and can be lost if the browser/device storage is cleared; export exists, cloud backup does not.
- A future backend must replace the outbox record with idempotent replay and server-side validation.
