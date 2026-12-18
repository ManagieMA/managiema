# Domain rules

These are the business rules of managie.ma: money, TVA, stock ledger, documents, numbering, payments, credit, cash register, legal identity, identifiers and permissions.
They live in the Rust `crates/domain` crate (with a TypeScript copy in `packages/domain-ts`, checked by conformance vectors) and in the API and database.
If you change a rule here, change the code and its tests in the same commit.

## Money and rounding

- Currency MAD. UI and fixtures use integer **centimes**; never floats. Rust: `Centimes(i64)` newtype, `QuantityMilli(i64)` (1000 = one unit, 3500 = 3.5 kg).
- Parsing user input: `"12 363,50"`, `"12363.5"` → 1236350 centimes; max 12 integer digits; 0–2 decimals; negative allowed; non-matching input is an error (`invalid_amount`, `out_of_range`).
- Rounding: nearest integer, half away from zero (`divideRoundHalfUp`). Used for line amounts (unitPrice × qtyMilli / 1000), TTC→HT extraction, tax amount (HT × bps / 10000), CMUP average, stock value (qty × avg / 1000).
- Formatting (one formatter all apps):
  - fr: `12 363,00 DH`
  - en: `MAD 12,363.00`
  - ar: `12 363,00 د.م.` with Western digits (space thousands, comma decimals)
  - Negative: leading `-`.

## TVA (tax)

- Rates are **data**: `{id, label, rate_basis_points (0..=10000), effective_from (YYYY-MM-DD inclusive), effective_to (optional, exclusive), exempt}`. Default dataset: tva20 2000, tva14 1400, tva10 1000, tva7 700, exempt 0 (all from 2000-01-01).
- Resolve by id + document date: `effective_from <= date < effective_to`.
- Modes: `ttc` (retail, price includes tax), `ht` (B2B, tax added), `exempt` (no tax, printed mention).
- Line math:
  - `lineAmount = round(unitPrice * qtyMilli / 1000)` (gross when TTC, net when HT).
  - exempt or rate 0 → net = gross = lineAmount, tax = 0, effective rate 0.
  - TTC: `net = round(gross * 10000 / (10000 + bps))`; `tax = gross − net`; `gross = lineAmount`.
  - HT: `tax = round(net * bps / 10000)`; `gross = net + tax`.
- Document totals: per-rate buckets for net and tax; total_net, total_tax, total_gross = sums of line values. Grouping key = effective rate bps.

## Stock ledger (append-only)

- Stock = sum of signed movements; product stock columns are never trusted. Kinds: opening, purchase, sale (−), return_in, return_out, adjustment, count, transfer_in, transfer_out.
- Dedupe by movement id, then by idempotency key (first occurrence wins). Sort by (at, id).
- Incoming kinds (opening, purchase, return_in, transfer_in) with qty > 0 update CMUP:
  - If incoming qty <= 0 → qty changes, avg unchanged.
  - If current qty <= 0 → avg becomes incoming unit cost.
  - Else `avg = round((curQty*curAvg + inQty*inCost) / (curQty + inQty))`.
  - If incoming movement has no unit cost → use current avg.
- Outgoing movements change qty only. Negative stock allowed by default (setting); if disallowed, a movement that would make stock < 0 is rejected.
- Stock value = `round(qty * avg / 1000)`. Total value = sum.
- Low stock when stock < min stock; reorder quantity stored per product.

## Documents and numbering

- Types: devis, commande, bl, facture, avoir, ticket. Prefixes: DV, BC, BL, FA, AV, TK (configurable per business).
- Number format `PREFIX-YYYY-NNNN` (4+ digits, up to 8 digits). Prefix regex `^[A-Z][A-Z0-9]{0,9}$`; year 2000–9999.
- Gapless sequence per business + type + year, reset each Casablanca year. In the Rust API the counter is a locked row updated in the same transaction as the document insert (never Postgres sequences).
- Issued documents (facture/avoir) are immutable once issued — enforced in DB (trigger) and API; corrections are new avoir documents.
- Invoice template validation: seller name required; seller ICE (15 digits, spaces/dashes stripped) required format when subject to TVA and present; at least one line; no zero-quantity line; no negative unit price.
- Payment status: paid <= 0 → unpaid; paid >= total → paid; else partial. Remaining = max(total − paid, 0).

## Payments and credit (ardoise)

- Methods: cash, card, cheque, transfer, bill_of_exchange, mobile_wallet, credit.
- Credit sale requires a customer and creates a facture.
- Payment allocation FIFO by (due_date, issued_at, id); allocation cannot exceed remaining; overflow returned as unallocated.
- Customer balance = sum of invoice remainders. Credit available = max(limit − balance, 0).
- Overdue: remaining > 0 and due_date < as-of date (Africa/Casablanca).

## Cash register

- Cash session: opening float, cash sales, cash in/out, expected cash at closing, counted cash, difference; closing produces a Z report (totals by payment method, cash movements, sales count).

## Legal identity and documents

- Business identity fields: name, legal_form, capital, address, city, ice (15 digits), if_number, rc, rc_tribunal, patente, cnss, rib, phone, email, subject_to_tva.
- Buyer: name, ice, if, rc, address, phone, email.
- Document shows HT, TVA by rate, TTC, amount in words (FR + AR), payment terms, due date, mandatory mentions (flagged for accountant).
- Amount in words: French (dirham/centimes, `et un`, `quatre-vingts`, `mille` invariable) and Arabic (Modern Standard Arabic, dual/plural rules). Exact algorithm preserved from TS `words.ts` and ported to Rust with identical output vectors.

## Identifiers and CSV

- ICE: strip spaces and dashes; must be exactly 15 digits.
- Moroccan phone → E.164 `+212[5-7]XXXXXXXX`; display `06 12 34 56 78`.
- CSV export: neutralize cells whose trimmed value starts with `= + - @ \t \r` by prefixing `'`; quote cells containing `, " CR LF`; rows joined with CRLF.

## Time

- Business timezone `Africa/Casablanca`; store UTC; display dates `dd/MM/yyyy`; date keys `YYYY-MM-DD` in Casablanca. Ramadan offset changes must follow IANA tz data.

## Roles and permissions

- owner: all; manager: everything except business.manage/users.manage/settings.manage; cashier: pos.sell, sales.create, cash.open, payments.receive, invoices.issue; accountant: reports.read, reports.export, audit.read.

## Product facts kept

- Prices: Essentiel 0 DH, Pro 299 DH, Business 799 DH monthly (annual never defined in repo).
- Contact email `contact@managie.ma`; site `https://managie.ma`.
- Demo catalogue: 12 products, 6 low-stock, 4 customers, 4 suppliers, 4 sales, 4 invoices — sample data only, demo tenant labelled.

## Business types and presets

- Business presets: épicerie, supérette, boutique, quincaillerie, grossiste, distributeur. A preset enables modules (catalogue, stock, pos, sales, purchases, clients, reports, cash, settings, team, billing) and flags like credit, wholesale documents (BL), lots/expiry. Defaults: retail presets enable credit + POS; wholesale enables BL/devis and credit; all can toggle optional modules.

## Billing (managie.ma subscriptions)

- Prices: Essentiel 0 DH, Pro 299,00 DH, Business 799,00 DH per month, TTC. Seeded in `crates/db/migrations/0003_billing.sql` from the owner prices.
- Billing invoice totals: `totals_from_ttc` splits TTC into HT and TVA in integer centimes (TVA rate default 2000 bp = 20 %; owner's accountant must confirm).
- Invoice numbers: `MG-YYYY-NNNNNN`, gapless per year, immutable by Postgres trigger. Corrections use credit notes or refunds.
- Subscription: trial 14 days (one per business), then paid period, then grace 7 days, then read-only. A paid period supersedes the trial.
- Read-only blocks mutating `/v1/*` with `402 subscription_read_only`; reads, exports, billing, admin, auth, account and businesses stay open. Data is never deleted.
- Webhooks: HMAC-SHA256 signature `t=<unix>,v1=<hex>` over `"{t}.{body}"`, ±300 s tolerance, unique (provider, event_id), amount and reference checks. A paid payment is never downgraded.

## Brand and contact facts

- Contact email `contact@managie.ma`; site `https://managie.ma`.
- Demo catalogue: 12 products, 6 low-stock, 4 customers, 4 suppliers, 4 sales, 4 invoices — sample data only, demo tenant labelled and reset daily.
- Brand logos are used unmodified. Blue is the only action colour.
