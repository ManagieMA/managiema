# ADR 012 — Gapless per-year invoice numbers in the local workspace

Status: accepted (2026-12-16).

## Context

Moroccan invoices need stable sequential numbers that do not restart unexpectedly and do not leave gaps. The local-first store has no transactional database yet.

## Decision

- Numbers use `PREFIX-YYYY-NNNN` through `formatDocumentNumber`.
- On invoice creation, the app finds the highest sequence already used in the current Casablanca year, calls `nextSequence`, and increments in the same synchronous state update that appends the invoice. Failed validation returns before incrementing, so no gap is created.
- Sequence resets to 1 when the year changes and no invoice exists for that year.
- Issued invoice rows are treated as immutable: there is no update/delete action in the workspace or UI.

## Consequences

- Correct on a single device with synchronous local writes.
- Not safe for concurrent devices; a server-side transactional counter per business/year is required before cloud sync. That backend must also issue credit notes as separate numbered documents rather than editing invoices.
