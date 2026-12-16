# ADR 010 — Shared domain and canonical fixtures

Status: accepted (2026-12-16).

## Context

Legacy money used JS numbers; marketing and the dashboard had separate sample figures; TVA and stock math were not shared.

## Decision

`@managie/domain` holds pure strict-TypeScript rules: centimes parsing/formatting, TVA document totals, ledger/CMUP, FIFO credit allocation, identifiers, amount-in-words, CSV and Casablanca time. `@managie/fixtures` holds one canonical demo dataset (12 products, 6 low-stock, 4 customers, 4 suppliers, 4 sales, 4 invoices) and demo identity. Both the Expo app and the Next marketing site consume these packages.

## Consequences

- One source of truth for calculations and sample numbers; marketing mockups match app demo.
- Money is integer centimes; floats are rejected at boundaries.
- Fixture changes require updating domain/fixture/i18n tests and the marketing mockups.
