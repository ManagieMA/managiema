# UX principles

These rules guide every screen in the app and the marketing site.

1. **One clear action per screen.** Blue is the only action colour. Status uses colour, glyph and text so colour-blind users can read it.
2. **Shopkeeper first.** POS is reachable in one tap, has large touch targets, shows low stock before selling and offers cash quick-amounts with change.
3. **No invented facts.** Demo data is labelled as demo and isolated from real data. Empty company, WhatsApp or social facts are hidden, not faked. No testimonials, fake metrics or invented annual price.
4. **Numbers are trustworthy.** Money is stored and calculated in integer centimes on the server. Stock value uses the ledger (CMUP). Dates use Africa/Casablanca.
5. **Words for money.** Invoices show totals in French/Arabic/English words, alongside legal identity fields when supplied.
6. **Reversible mistakes, irreversible documents.** Stock adjustments and counts are ledger entries. Issued invoices have no edit path. Deleting data requires confirmation and explains the result.
7. **Three languages, right-to-left.** FR/AR/EN with locale-aware formatting. Arabic is RTL. Latin numbers stay readable in RTL through formatting.
8. **Honest states.** Loading, empty, negative-stock and validation errors are visible. The demo banner appears only in demo mode. Offline queued sales say "pending", not "synced".
9. **Accessibility.** Labels on inputs, semantic headings, focus-visible styles, keyboard command palette (Ctrl/Cmd+K), skip link on marketing, contrast token tests.
10. **Simple navigation.** Mobile: five tabs with POS prominent. Wide screens: sidebar + top bar. Settings live under "More"; reports are one tap from More.
11. **Self-hosted assets.** Brand logos are used unmodified. Marketing fonts are served by `next/font`; no third-party font CDN at runtime.
12. **Tell the truth in handoff.** Features that need a backend, device or provider are marked as such in the UI or docs. They are not shown as working.
13. **No in-app selling on mobile or desktop.** They show plan status only: no prices, no buy buttons, no link to a payment page. The shop renews from `/billing` in the web app.
14. **Read-only is not locked out.** After grace, the shop can still read all data and export it. Tell the user how to renew.
