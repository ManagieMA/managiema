# UX principles

These rules guide every screen in the app and the marketing site.

1. **One clear action per screen.** Blue is the only action colour; status uses colour + glyph + text so colour-blind users can read it.
2. **Shopkeeper first.** POS is reachable in one tap, usable with large touch targets, shows low stock before selling and offers cash quick-amounts with change.
3. **No invented facts.** Demo data is labelled as demo and isolated from the real workspace. Empty company/WhatsApp/social facts are hidden, not faked. No testimonials, fake metrics or annual price.
4. **Numbers are trustworthy.** Money is stored and calculated in integer centimes; prices and totals use shared domain logic; stock value uses the ledger (CMUP); dates use Africa/Casablanca.
5. **Words for money.** Invoices show totals in French/Arabic/English words using the shared domain helper, alongside legal identity fields when supplied.
6. **Reversible mistakes, irreversible documents.** Stock adjustments and counts are recorded as ledger entries; issued invoices have no edit path. Deletion of local data requires confirmation and explains the result.
7. **Three languages, right-to-left.** FR/AR/EN with locale-aware formatting; Arabic document direction is RTL. Latin numbers remain readable in RTL through formatting.
8. **Honest states.** Loading, empty, negative-stock and validation errors are visible. The demo banner appears only in demo mode. The outbox count is shown as pending-local, not as "synced".
9. **Accessibility.** Labels on inputs, semantic headings, focus-visible styles, keyboard command palette (Ctrl/Cmd+K), skip link on marketing, contrast token tests.
10. **Simple navigation.** Mobile: five tabs with POS prominent. Wide screens: sidebar + top bar. Settings live under "More"; reports remain one tap from More.
11. **Self-hosted assets.** Brand logos are used unmodified. Marketing fonts are served via `next/font`; no third-party font CDN calls at runtime.
12. **Tell the truth in handoff.** Features that need a backend, device or provider are marked as such in the UI copy or docs; they are not presented as working.
