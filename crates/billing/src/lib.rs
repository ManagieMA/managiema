//! Provider-agnostic billing core for managie.ma.
//!
//! Billing is prepaid: a subscription is a paid-through date. Each renewal is a
//! new payment (bank transfer, cash agency or card through a hosted gateway).
//! Money is always integer centimes. TVA is data (basis points) so the owner's
//! accountant can confirm the rate without a code change.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

use chrono::{Days, Months, NaiveDate};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// One Moroccan dirham in centimes.
pub const DH: i64 = 100;

/// Default TVA rate for SaaS in basis points (20 %). Confirm with the accountant.
pub const DEFAULT_TVA_BP: i64 = 2_000;

/// Default grace period after expiry, in days.
pub const DEFAULT_GRACE_DAYS: i64 = 7;

/// Default free trial length, in days.
pub const DEFAULT_TRIAL_DAYS: i64 = 14;

/// Maximum accepted age of a signed webhook timestamp, in seconds.
pub const WEBHOOK_TOLERANCE_SECS: i64 = 300;

/// Invoice totals in centimes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Totals {
    /// Amount before tax.
    pub ht: i64,
    /// Tax amount.
    pub tva: i64,
    /// Amount including tax (what the customer pays).
    pub ttc: i64,
}

/// Split a tax-inclusive price into HT + TVA using integer half-up rounding.
///
/// The customer-facing price is TTC, so `ttc = ht + tva` always holds exactly.
#[must_use]
pub fn totals_from_ttc(ttc: i64, tva_bp: i64) -> Totals {
    let bp = tva_bp.clamp(0, 10_000);
    if ttc <= 0 {
        return Totals { ht: 0, tva: 0, ttc: 0 };
    }
    let divisor = 10_000 + bp;
    let ht = (ttc * 10_000 + divisor / 2) / divisor;
    Totals { ht, tva: ttc - ht, ttc }
}

/// Add whole months to a date, clamping to the last day of the target month.
#[must_use]
pub fn add_months(date: NaiveDate, months: u32) -> NaiveDate {
    date.checked_add_months(Months::new(months)).unwrap_or(date)
}

/// Renewal date: extend from the current paid-through date when it is still in the
/// future, otherwise from today (so an expired subscription never gets back-dated).
#[must_use]
pub fn extend_paid_through(paid_through: Option<NaiveDate>, today: NaiveDate, months: u32) -> NaiveDate {
    let base = match paid_through {
        Some(existing) if existing >= today => existing,
        _ => today,
    };
    add_months(base, months)
}

/// Amount in words for an invoice total (delegates to the domain crate caller).
/// This helper exists so the API can keep a single wording path.
#[must_use]
pub fn format_dh(cents: i64) -> String {
    let negative = cents < 0;
    let abs = cents.abs();
    let whole = abs / DH;
    let frac = abs % DH;
    let digits = whole.to_string();
    let mut grouped = String::new();
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            grouped.push(' ');
        }
        grouped.push(ch);
    }
    format!("{}{},{:02} DH", if negative { "-" } else { "" }, grouped, frac)
}

/// Subscription state derived from dates.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EntitlementStatus {
    /// Demo tenant: never restricted.
    Demo,
    /// Inside the free trial.
    Trialing,
    /// Paid and inside the paid period.
    Active,
    /// Expired but inside the grace window: full access with a warning.
    Grace,
    /// Grace is over: read-only access. Data stays visible and exportable.
    ReadOnly,
}

/// Computed entitlement for a business on a given day.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Entitlement {
    /// Current status.
    pub status: EntitlementStatus,
    /// Last paid day (inclusive), when known.
    pub paid_through: Option<NaiveDate>,
    /// Last trial day (inclusive), when known.
    pub trial_ends: Option<NaiveDate>,
    /// Last day of grace access, when the subscription is not active.
    pub grace_until: Option<NaiveDate>,
    /// Days left before expiry (negative once past), when known.
    pub days_left: Option<i64>,
    /// True when the business may write data.
    pub can_write: bool,
}

/// Evaluate a subscription on `today` (Casablanca calendar date).
///
/// Order: demo > active paid period > trial > grace > read-only.
#[must_use]
pub fn evaluate(
    today: NaiveDate,
    is_demo: bool,
    paid_through: Option<NaiveDate>,
    trial_ends: Option<NaiveDate>,
    grace_days: i64,
) -> Entitlement {
    if is_demo {
        return Entitlement {
            status: EntitlementStatus::Demo,
            paid_through,
            trial_ends,
            grace_until: None,
            days_left: None,
            can_write: true,
        };
    }
    // A paid period always supersedes the trial: once a subscription has a
    // paid_through date, only that date decides active / grace / read-only.
    if paid_through.is_none() {
        if let Some(trial) = trial_ends {
            if trial >= today {
                return Entitlement {
                    status: EntitlementStatus::Trialing,
                    paid_through,
                    trial_ends,
                    grace_until: None,
                    days_left: Some((trial - today).num_days()),
                    can_write: true,
                };
            }
        }
    }
    if let Some(through) = paid_through {
        if through >= today {
            return Entitlement {
                status: EntitlementStatus::Active,
                paid_through,
                trial_ends,
                grace_until: None,
                days_left: Some((through - today).num_days()),
                can_write: true,
            };
        }
    }
    let anchor = if paid_through.is_some() { paid_through } else { trial_ends };
    match anchor {
        None => Entitlement {
            status: EntitlementStatus::ReadOnly,
            paid_through,
            trial_ends,
            grace_until: None,
            days_left: None,
            can_write: false,
        },
        Some(last) => {
            let grace_until = last.checked_add_days(Days::new(grace_days.max(0) as u64)).unwrap_or(last);
            let can_write = today <= grace_until;
            Entitlement {
                status: if can_write { EntitlementStatus::Grace } else { EntitlementStatus::ReadOnly },
                paid_through,
                trial_ends,
                grace_until: Some(grace_until),
                days_left: Some((last - today).num_days()),
                can_write,
            }
        }
    }
}

/// Payment status values stored in the database.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentStatus {
    /// Waiting for transfer, cash payment or gateway callback.
    Pending,
    /// Money received.
    Succeeded,
    /// Payment failed (declined card, 3DS failure, amount mismatch).
    Failed,
    /// Customer abandoned checkout.
    Cancelled,
    /// Some money was refunded.
    PartiallyRefunded,
    /// Fully refunded.
    Refunded,
}

impl PaymentStatus {
    /// Wire text.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Pending => "pending",
            Self::Succeeded => "succeeded",
            Self::Failed => "failed",
            Self::Cancelled => "cancelled",
            Self::PartiallyRefunded => "partially_refunded",
            Self::Refunded => "refunded",
        }
    }

    /// Parse wire text.
    #[must_use]
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "pending" => Some(Self::Pending),
            "succeeded" => Some(Self::Succeeded),
            "failed" => Some(Self::Failed),
            "cancelled" => Some(Self::Cancelled),
            "partially_refunded" => Some(Self::PartiallyRefunded),
            "refunded" => Some(Self::Refunded),
            _ => None,
        }
    }
}

/// Provider-agnostic payment lifecycle events.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentEventKind {
    /// Money received.
    Succeeded,
    /// Payment failed or was declined.
    Failed,
    /// Checkout was abandoned / cancelled.
    Cancelled,
    /// A refund was recorded by the provider.
    Refunded,
}

/// Parsed and signature-verified webhook event.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WebhookEvent {
    /// Provider event id, used for idempotency.
    pub event_id: String,
    /// Event kind.
    pub kind: PaymentEventKind,
    /// Our payment reference (`MG-...`).
    pub payment_reference: String,
    /// Event amount in centimes (paid amount or refund amount).
    pub amount_cents: i64,
    /// Provider-side event time (unix seconds).
    pub occurred_at: i64,
}

/// Billing errors surfaced to the API layer.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum BillingError {
    /// Invalid input.
    #[error("validation: {0}")]
    Validation(String),
    /// Provider is not configured yet.
    #[error("not configured: {0}")]
    NotConfigured(String),
    /// Webhook signature or timestamp is invalid.
    #[error("invalid webhook signature")]
    SignatureInvalid,
    /// Event body is malformed.
    #[error("malformed webhook: {0}")]
    Malformed(String),
}

/// Checkout creation request passed to a provider adapter.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckoutRequest {
    /// Our unique payment reference.
    pub payment_reference: String,
    /// Amount in centimes (MAD).
    pub amount_cents: i64,
    /// Currency code.
    pub currency: String,
    /// Human description shown on the payment page.
    pub description: String,
    /// URL to return to after payment.
    pub return_url: String,
    /// URL to return to after cancellation.
    pub cancel_url: String,
    /// Customer business name.
    pub business_name: String,
    /// Customer contact email.
    pub customer_email: Option<String>,
}

/// Checkout creation response.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CheckoutResponse {
    /// Provider id.
    pub provider: String,
    /// Provider-side reference, when any.
    pub provider_ref: Option<String>,
    /// Hosted page URL to open, when any.
    pub redirect_url: Option<String>,
    /// Payment instructions shown to the customer (bank details, reference).
    pub instructions: Option<String>,
}

/// Provider-agnostic payment adapter.
pub trait PaymentProvider: Send + Sync {
    /// Stable provider id.
    fn id(&self) -> &'static str;
    /// Create a hosted checkout or return manual payment instructions.
    fn create_checkout(&self, req: &CheckoutRequest) -> Result<CheckoutResponse, BillingError>;
    /// Verify a webhook signature and parse the event.
    fn verify_webhook(&self, signature: Option<&str>, body: &[u8], now_unix: i64) -> Result<WebhookEvent, BillingError>;
}

/// Compute lowercase hex.
fn hex(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        use std::fmt::Write as _;
        let _ = write!(out, "{byte:02x}");
    }
    out
}

/// Constant-time byte comparison.
fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// HMAC-SHA256 (RFC 2104) returning lowercase hex.
#[must_use]
pub fn hmac_sha256_hex(secret: &[u8], message: &[u8]) -> String {
    const BLOCK: usize = 64;
    let mut key_block = [0u8; BLOCK];
    if secret.len() > BLOCK {
        let hashed = Sha256::digest(secret);
        key_block[..hashed.len()].copy_from_slice(&hashed);
    } else {
        key_block[..secret.len()].copy_from_slice(secret);
    }
    let mut inner_pad = [0x36u8; BLOCK];
    let mut outer_pad = [0x5cu8; BLOCK];
    for i in 0..BLOCK {
        inner_pad[i] ^= key_block[i];
        outer_pad[i] ^= key_block[i];
    }
    let mut inner = Sha256::new();
    inner.update(inner_pad);
    inner.update(message);
    let inner_digest = inner.finalize();
    let mut outer = Sha256::new();
    outer.update(outer_pad);
    outer.update(inner_digest);
    hex(&outer.finalize())
}

/// Build the `X-Managie-Signature` header value for a timestamp and raw body.
#[must_use]
pub fn sign_webhook(secret: &str, timestamp: i64, body: &[u8]) -> String {
    let mut message = format!("{timestamp}.").into_bytes();
    message.extend_from_slice(body);
    format!("t={timestamp},v1={}", hmac_sha256_hex(secret.as_bytes(), &message))
}

/// Verify the `X-Managie-Signature` header and parse the event JSON.
///
/// Rejects missing/malformed headers, bad signatures and timestamps outside
/// `±WEBHOOK_TOLERANCE_SECS` (replay protection).
pub fn verify_webhook_signature(
    secret: &str,
    header: Option<&str>,
    body: &[u8],
    now_unix: i64,
) -> Result<WebhookEvent, BillingError> {
    if secret.is_empty() {
        return Err(BillingError::NotConfigured("BILLING_WEBHOOK_SECRET is empty".to_string()));
    }
    let header = header.ok_or(BillingError::SignatureInvalid)?;
    let mut timestamp: Option<i64> = None;
    let mut signature: Option<&str> = None;
    for part in header.split(',') {
        let part = part.trim();
        if let Some(value) = part.strip_prefix("t=") {
            timestamp = value.parse::<i64>().ok();
        } else if let Some(value) = part.strip_prefix("v1=") {
            signature = Some(value);
        }
    }
    let (Some(ts), Some(sig)) = (timestamp, signature) else {
        return Err(BillingError::SignatureInvalid);
    };
    if (now_unix - ts).abs() > WEBHOOK_TOLERANCE_SECS {
        return Err(BillingError::SignatureInvalid);
    }
    let mut message = format!("{ts}.").into_bytes();
    message.extend_from_slice(body);
    let expected = hmac_sha256_hex(secret.as_bytes(), &message);
    if !constant_time_eq(expected.as_bytes(), sig.as_bytes()) {
        return Err(BillingError::SignatureInvalid);
    }
    parse_event_body(body)
}

/// Parse the canonical webhook JSON body.
pub fn parse_event_body(body: &[u8]) -> Result<WebhookEvent, BillingError> {
    let value: serde_json::Value = serde_json::from_slice(body).map_err(|e| BillingError::Malformed(e.to_string()))?;
    let event_id = value
        .get("id")
        .and_then(|v| v.as_str())
        .filter(|v| !v.is_empty())
        .ok_or_else(|| BillingError::Malformed("missing id".to_string()))?
        .to_string();
    let kind = match value.get("type").and_then(|v| v.as_str()) {
        Some("payment.succeeded") => PaymentEventKind::Succeeded,
        Some("payment.failed") => PaymentEventKind::Failed,
        Some("payment.cancelled") => PaymentEventKind::Cancelled,
        Some("refund.created") => PaymentEventKind::Refunded,
        other => return Err(BillingError::Malformed(format!("unknown type {other:?}"))),
    };
    let data = value.get("data").ok_or_else(|| BillingError::Malformed("missing data".to_string()))?;
    let payment_reference = data
        .get("reference")
        .and_then(|v| v.as_str())
        .filter(|v| !v.is_empty())
        .ok_or_else(|| BillingError::Malformed("missing data.reference".to_string()))?
        .to_string();
    let amount_cents = data
        .get("amount")
        .and_then(|v| v.as_i64())
        .filter(|v| *v > 0)
        .ok_or_else(|| BillingError::Malformed("missing or invalid data.amount".to_string()))?;
    let occurred_at = data
        .get("occurred_at")
        .and_then(|v| v.as_i64())
        .unwrap_or(0);
    Ok(WebhookEvent { event_id, kind, payment_reference, amount_cents, occurred_at })
}

/// Manual payment provider: bank transfer or cash agency. The owner confirms
/// receipt in the admin screen or by importing a bank statement CSV.
pub struct ManualProvider;

impl PaymentProvider for ManualProvider {
    fn id(&self) -> &'static str {
        "manual"
    }

    fn create_checkout(&self, req: &CheckoutRequest) -> Result<CheckoutResponse, BillingError> {
        Ok(CheckoutResponse {
            provider: "manual".to_string(),
            provider_ref: None,
            redirect_url: None,
            instructions: Some(format!(
                "Use payment reference {} for {} ({}).",
                req.payment_reference,
                format_dh(req.amount_cents),
                req.currency
            )),
        })
    }

    fn verify_webhook(&self, _signature: Option<&str>, _body: &[u8], _now_unix: i64) -> Result<WebhookEvent, BillingError> {
        // Manual providers have no webhooks; cash/transfer is confirmed by an admin.
        Err(BillingError::SignatureInvalid)
    }
}

/// Sandbox card gateway used for automated tests and local demos. It never runs
/// in production (the API refuses it when `APP_ENV=production`).
pub struct MockGatewayProvider {
    /// Webhook signing secret.
    pub webhook_secret: String,
    /// Public API base URL used to build the mock hosted page URL.
    pub public_api_url: String,
}

impl PaymentProvider for MockGatewayProvider {
    fn id(&self) -> &'static str {
        "mock"
    }

    fn create_checkout(&self, req: &CheckoutRequest) -> Result<CheckoutResponse, BillingError> {
        Ok(CheckoutResponse {
            provider: "mock".to_string(),
            provider_ref: Some(format!("mock-{}", req.payment_reference)),
            redirect_url: Some(format!(
                "{}/v1/billing/mock/pay/{}",
                self.public_api_url.trim_end_matches('/'),
                req.payment_reference
            )),
            instructions: None,
        })
    }

    fn verify_webhook(&self, signature: Option<&str>, body: &[u8], now_unix: i64) -> Result<WebhookEvent, BillingError> {
        verify_webhook_signature(&self.webhook_secret, signature, body, now_unix)
    }
}

/// Generic hosted-card gateway contract with HMAC-signed webhooks.
///
/// Use this once your gateway's real request fields and signature scheme are
/// confirmed from its merchant documentation (Payzone / CMI). It is not verified
/// against a live gateway in this repository.
pub struct HostedGatewayProvider {
    /// Provider id (for example `payzone` or `cmi`).
    pub id: &'static str,
    /// Base hosted checkout page URL from the gateway.
    pub checkout_url: String,
    /// Webhook signing secret.
    pub webhook_secret: String,
}

impl PaymentProvider for HostedGatewayProvider {
    fn id(&self) -> &'static str {
        self.id
    }

    fn create_checkout(&self, req: &CheckoutRequest) -> Result<CheckoutResponse, BillingError> {
        if self.checkout_url.is_empty() {
            return Err(BillingError::NotConfigured(format!("{} checkout URL is empty", self.id)));
        }
        let separator = if self.checkout_url.contains('?') { '&' } else { '?' };
        Ok(CheckoutResponse {
            provider: self.id.to_string(),
            provider_ref: None,
            redirect_url: Some(format!(
                "{}{separator}reference={}&amount={}&currency={}&return_url={}&cancel_url={}",
                self.checkout_url, req.payment_reference, req.amount_cents, req.currency, req.return_url, req.cancel_url
            )),
            instructions: None,
        })
    }

    fn verify_webhook(&self, signature: Option<&str>, body: &[u8], now_unix: i64) -> Result<WebhookEvent, BillingError> {
        verify_webhook_signature(&self.webhook_secret, signature, body, now_unix)
    }
}

/// Build a provider from configuration values.
#[must_use]
pub fn provider_from_config(
    provider: &str,
    is_production: bool,
    public_api_url: &str,
    webhook_secret: Option<&str>,
    checkout_url: Option<&str>,
) -> Box<dyn PaymentProvider> {
    match provider {
        "mock" if !is_production => Box::new(MockGatewayProvider {
            webhook_secret: webhook_secret.unwrap_or("").to_string(),
            public_api_url: public_api_url.to_string(),
        }),
        "payzone" | "cmi" => Box::new(HostedGatewayProvider {
            id: if provider == "payzone" { "payzone" } else { "cmi" },
            checkout_url: checkout_url.unwrap_or("").to_string(),
            webhook_secret: webhook_secret.unwrap_or("").to_string(),
        }),
        _ => Box::new(ManualProvider),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(y: i32, m: u32, day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(y, m, day).expect("valid date")
    }

    #[test]
    fn ttc_split_is_exact_for_common_prices() {
        for (ttc, bp) in [(29900, 2000), (79900, 2000), (100, 2000), (12345, 2000), (999, 700), (500, 0)] {
            let t = totals_from_ttc(ttc, bp);
            assert_eq!(t.ht + t.tva, t.ttc);
            assert_eq!(t.ttc, ttc);
        }
        let t = totals_from_ttc(29900, 2000);
        assert_eq!((t.ht, t.tva), (24917, 4983));
        assert_eq!(totals_from_ttc(0, 2000), Totals { ht: 0, tva: 0, ttc: 0 });
    }

    #[test]
    fn money_format_groups_thousands() {
        assert_eq!(format_dh(1_236_300), "12 363,00 DH");
        assert_eq!(format_dh(5), "0,05 DH");
        assert_eq!(format_dh(29900), "299,00 DH");
    }

    #[test]
    fn months_are_added_calendar_wise_and_clamped() {
        assert_eq!(add_months(d(2026, 1, 31), 1), d(2026, 2, 28));
        assert_eq!(add_months(d(2026, 12, 15), 12), d(2027, 12, 15));
        assert_eq!(add_months(d(2026, 11, 30), 3), d(2027, 2, 28));
        assert_eq!(extend_paid_through(Some(d(2027, 1, 10)), d(2026, 12, 18), 1), d(2027, 2, 10));
        // Expired subscription renews from today, not from the old date.
        assert_eq!(extend_paid_through(Some(d(2026, 11, 1)), d(2026, 12, 18), 1), d(2027, 1, 18));
    }

    #[test]
    fn entitlement_lifecycle() {
        let today = d(2026, 12, 18);
        // Trial
        let e = evaluate(today, false, None, Some(d(2026, 12, 20)), 7);
        assert_eq!(e.status, EntitlementStatus::Trialing);
        assert_eq!(e.days_left, Some(2));
        assert!(e.can_write);
        // Active
        let e = evaluate(today, false, Some(d(2027, 1, 18)), Some(d(2026, 1, 1)), 7);
        assert_eq!(e.status, EntitlementStatus::Active);
        assert!(e.can_write);
        // Grace window inclusive
        let e = evaluate(d(2026, 12, 25), false, Some(d(2026, 12, 18)), None, 7);
        assert_eq!(e.status, EntitlementStatus::Grace);
        assert_eq!(e.grace_until, Some(d(2026, 12, 25)));
        assert!(e.can_write);
        // Read-only after grace, data still readable
        let e = evaluate(d(2026, 12, 26), false, Some(d(2026, 12, 18)), None, 7);
        assert_eq!(e.status, EntitlementStatus::ReadOnly);
        assert!(!e.can_write);
        assert_eq!(e.paid_through, Some(d(2026, 12, 18)));
        // Trial expiry also enters grace then read-only
        let e = evaluate(d(2027, 1, 8), false, None, Some(d(2026, 12, 31)), 7);
        assert_eq!(e.status, EntitlementStatus::ReadOnly);
        // Demo is never restricted
        let e = evaluate(d(2030, 1, 1), true, None, None, 7);
        assert_eq!(e.status, EntitlementStatus::Demo);
        assert!(e.can_write);
    }

    #[test]
    fn paid_period_supersedes_trial() {
        let today = d(2026, 12, 18);
        // Paid through is past, trial ends today: the subscription is in grace, not trialing.
        let e = evaluate(today, false, Some(d(2026, 12, 17)), Some(d(2026, 12, 18)), 7);
        assert_eq!(e.status, EntitlementStatus::Grace);
        assert_eq!(e.grace_until, Some(d(2026, 12, 24)));
        let e = evaluate(d(2026, 12, 25), false, Some(d(2026, 12, 17)), Some(d(2027, 1, 1)), 7);
        assert_eq!(e.status, EntitlementStatus::ReadOnly);
        assert!(!e.can_write);
    }

    #[test]
    fn hmac_matches_rfc4231_test_case_2() {
        // RFC 4231 Test Case 2: key "Jefe", data "what do ya want for nothing?"
        let mac = hmac_sha256_hex(b"Jefe", b"what do ya want for nothing?");
        assert_eq!(mac, "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    }

    #[test]
    fn webhook_signature_verify_and_reject() {
        let secret = "whsec_test_secret";
        let body = br#"{"id":"evt_1","type":"payment.succeeded","data":{"reference":"MG-2026-000001","amount":29900,"occurred_at":1766000000}}"#;
        let now = 1_766_000_100;
        let header = sign_webhook(secret, now, body);
        let event = verify_webhook_signature(secret, Some(&header), body, now).expect("valid signature");
        assert_eq!(event.event_id, "evt_1");
        assert_eq!(event.kind, PaymentEventKind::Succeeded);
        assert_eq!(event.payment_reference, "MG-2026-000001");
        assert_eq!(event.amount_cents, 29900);
        // Forged signature
        let forged = header.replace("v1=", "v1=00");
        assert_eq!(verify_webhook_signature(secret, Some(&forged), body, now), Err(BillingError::SignatureInvalid));
        // Wrong secret
        assert_eq!(verify_webhook_signature("other", Some(&header), body, now), Err(BillingError::SignatureInvalid));
        // Missing header
        assert_eq!(verify_webhook_signature(secret, None, body, now), Err(BillingError::SignatureInvalid));
        // Replayed old timestamp
        assert_eq!(verify_webhook_signature(secret, Some(&header), body, now + 301), Err(BillingError::SignatureInvalid));
        // Tampered body
        let tampered = String::from_utf8_lossy(body).replace("29900", "1");
        assert_eq!(
            verify_webhook_signature(secret, Some(&header), tampered.as_bytes(), now),
            Err(BillingError::SignatureInvalid)
        );
        // Malformed event JSON with a valid signature
        let bad = b"{\"id\":\"x\"}";
        let h2 = sign_webhook(secret, now, bad);
        assert!(matches!(verify_webhook_signature(secret, Some(&h2), bad, now), Err(BillingError::Malformed(_))));
    }

    #[test]
    fn providers_build_checkout() {
        let req = CheckoutRequest {
            payment_reference: "MG-2026-000001".to_string(),
            amount_cents: 29900,
            currency: "MAD".to_string(),
            description: "Pro monthly".to_string(),
            return_url: "https://app.managie.ma/billing".to_string(),
            cancel_url: "https://app.managie.ma/billing".to_string(),
            business_name: "Test".to_string(),
            customer_email: None,
        };
        let manual = ManualProvider.create_checkout(&req).expect("manual checkout");
        assert!(manual.redirect_url.is_none());
        assert!(manual.instructions.unwrap_or_default().contains("MG-2026-000001"));
        let mock = MockGatewayProvider { webhook_secret: "s".into(), public_api_url: "http://127.0.0.1:8080/".into() };
        let out = mock.create_checkout(&req).expect("mock checkout");
        assert_eq!(out.redirect_url.as_deref(), Some("http://127.0.0.1:8080/v1/billing/mock/pay/MG-2026-000001"));
        let empty = HostedGatewayProvider { id: "payzone", checkout_url: String::new(), webhook_secret: "s".into() };
        assert!(matches!(empty.create_checkout(&req), Err(BillingError::NotConfigured(_))));
        // Mock provider never enabled in production
        let prod = provider_from_config("mock", true, "https://api.managie.ma", Some("s"), None);
        assert_eq!(prod.id(), "manual");
    }
}
