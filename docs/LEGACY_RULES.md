# Legacy rules extracted from managie.ma (archive)

Legacy source is deleted from `main` and preserved at annotated tag `legacy-archive` (`2b9296f`) and in `/home/medrinnn/Projects/managiema-backup-20261216.bundle`. The rules below come from `docs/rewrite/AUDIT.md`, `docs/rewrite/FEATURE_PARITY.md` and the archived `legacy/` files.

## Product facts kept

- Product: stock, sales and invoices, customers and suppliers, and reports for Moroccan shops.
- Monthly prices: Essentiel 0 DH, Pro 299 DH, Business 799 DH. Annual prices were never defined in the repo, so the annual toggle was removed.
- Contact email: `contact@managie.ma`. Site: `https://managie.ma`.
- Demo catalogue: 12 products, 6 low-stock items, 4 customers, 4 suppliers, 4 sales and 4 invoices. These are sample data and must stay labelled as demo.
- Legacy mock identities (for example "Youssef B." / "Casablanca") and the six accent colours were demo/UI artifacts and are not production facts.

## Business rules to preserve

- Currency: Moroccan dirham (MAD), displayed with `fr-MA`/`ar-MA-u-nu-latn`/`en` formatting. New code stores integer centimes; legacy used JS numbers, which is the main reason for the domain rewrite.
- TVA: default rates 20%, 14%, 10%, 7%, 0% with configurable rates/mode (HT or TTC). Non-subject businesses issue documents without TVA.
- Documents: prefixes are letters/digits, numbers are `PREFIX-YYYY-0001`; sequence is gapless inside a year and resets each year. Credit sales create an invoice automatically.
- Stock: movements are signed; sales and adjustments reduce stock; purchases/openings increase it. Negative stock is allowed only when the business setting enables it. CMUP (weighted average cost) values stock.
- Sales: payment methods are cash, card, transfer and credit. Credit requires a customer. Customer payments allocate oldest invoices first (FIFO).
- Cash: an open session tracks opening float, cash sales, cash in/out and expected cash for closing.
- Credit: customer balance is the sum of unpaid invoice remainders; overdue uses the due date in Africa/Casablanca.
- Data model mapped to the legacy tables: products, movements, sales, invoices, clients, suppliers, top_sales, app_settings. Notes API from the Worker was preserved only as a legacy contract; it is not used by the new shop app.

## Rules deliberately broken or replaced

- Legacy Supabase `anon` RLS policies allowed every tenant to read/write all rows and the storage bucket was public. They must not be restored.
- Global `app_settings` row `id='default'` is removed; settings are local-first and must become owner-scoped when a backend is added.
- Google Fonts CDN is replaced by self-hosted fonts (`next/font` on marketing; system/Expo fonts in app).
- Sample/demo dashboard values are only shown in the isolated demo tenant (`?demo=1` at `/home`). The marketing site labels mockups as sample data.
- Placeholder legal facts (ICE, RC, IF, CNSS, address, social links, WhatsApp, annual price) are hidden or shown as honest draft text until the owner supplies real values.
