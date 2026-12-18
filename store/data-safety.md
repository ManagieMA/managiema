# Store compliance notes (Data safety, privacy, review)

These are working notes for the owner. Fill them in the consoles only after the
live privacy policy URL (section 4 of `docs/SHIPPING_GUIDE.md`) is published.

## Google Play — Data safety (draft)
Data collected (all linked to the business account, not used for advertising):
- Personal info: name, email address, phone number (account and shop profile).
- Financial info: sales and payment records entered by the shop (not card numbers;
  card payments happen on the payment gateway's hosted page).
- App activity: product, stock, customer and invoice records entered by the shop.
- Diagnostics: crash logs if Sentry is enabled.

Data is encrypted in transit (HTTPS). Users can request deletion in the app
(Settings → delete account; API `DELETE /v1/account`) and via the web page.
Data is not sold. Data is not shared with third parties except processors:
hosting/database provider, email provider, Sentry (if enabled), payment gateway
when the shop pays by card.

## Google Play — App access
Provide a review demo account:
- Demo path: "Ouvrir la démo" on the login screen (creates a fresh demo business).
- Or a dedicated review account: `store-review@managie.ma` with a password stored
  in the team password manager (never in the repository).

## Apple App Review — notes (draft)
- The iOS app is for existing managie.ma subscribers: login only.
- No prices, no purchase buttons, no links or wording that steer users to pay
  outside the app on iOS. The subscription is managed by the shop on the web
  back-office (a multi-platform service, used on web/desktop and mobile).
- Account deletion: Settings → delete account (also on the web).
- Encryption: standard HTTPS only (export compliance: exempt).

## Store accounts and URLs needed
- Privacy policy: `https://managie.ma/privacy` (owner's lawyer must validate).
- Terms (CGV): `https://managie.ma/terms`.
- Refund policy: `https://managie.ma/refunds`.
- Support: `https://managie.ma/contact` and WhatsApp number from `config/site.json`.
- Account deletion URL (Play requirement): `https://managie.ma/account-deletion`.

## Assets checklist (must be produced from the real app on real devices)
- Android icon 512×512 PNG (≤ 1 MB) and feature graphic 1024×500 PNG.
- Phone screenshots: minimum 2, maximum 8, 320–3840 px; capture FR, AR and EN,
  light and dark, from the demo business. Never show real customer data.
- iPhone screenshots at the required sizes; 13" iPad screenshots only if iPad
  support is enabled.
- No text-only splash, no fake ratings, no "best app" claims.
