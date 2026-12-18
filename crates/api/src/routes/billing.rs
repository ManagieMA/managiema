//! Billing: plans, prepaid subscriptions, invoices, payments, refunds,
//! signed webhooks and the platform admin screens.
//!
//! The platform is prepaid: a subscription is a paid-through date and every
//! renewal is a new payment. Customer calls are scoped to the tenant from the
//! session; admin calls require an email listed in `PLATFORM_ADMIN_EMAILS`.

use crate::error::{ApiError, Problem};
use crate::extract::{AuthSession, Tenant};
use crate::state::AppState;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::response::Response;
use chrono::NaiveDate;
use managie_billing::{evaluate, provider_from_config, totals_from_ttc, EntitlementStatus, PaymentProvider};
use managie_db::billing::{self, NewInvoice, NewPayment};
use managie_db::models::Business;
use managie_domain::permissions::Permission;
use managie_domain::words::amount_in_words;
use managie_domain::Centimes;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use utoipa::ToSchema;
use uuid::Uuid;

fn today_casablanca() -> NaiveDate {
    let key = managie_domain::time::casablanca_date_key(managie_domain::time::now_utc());
    NaiveDate::parse_from_str(&key, "%Y-%m-%d").unwrap_or_else(|_| chrono::Utc::now().date_naive())
}

fn provider_of(state: &AppState, provider_id: Option<&str>) -> Box<dyn PaymentProvider> {
    let selected = provider_id.unwrap_or(&state.settings.billing_provider);
    provider_from_config(
        selected,
        state.settings.env.is_production(),
        &state.settings.public_api_url,
        state.settings.billing_webhook_secret.as_deref(),
        state.settings.billing_checkout_url.as_deref(),
    )
}

async fn require_admin(state: &AppState, session: &AuthSession) -> Result<(), ApiError> {
    if state.settings.platform_admin_emails.is_empty() {
        return Err(ApiError::forbidden("platform admin is not configured (PLATFORM_ADMIN_EMAILS)"));
    }
    let user = managie_db::auth::get_user(state.db.pool(), session.user_id)
        .await?
        .ok_or_else(|| ApiError::unauthorized("user not found"))?;
    if state
        .settings
        .platform_admin_emails
        .iter()
        .any(|email| email.eq_ignore_ascii_case(&user.email))
    {
        Ok(())
    } else {
        Err(ApiError::forbidden("platform admin access required"))
    }
}

fn seller_snapshot(state: &AppState) -> serde_json::Value {
    let s = &state.settings;
    let mut map = serde_json::Map::new();
    for (key, value) in [
        ("legal_name", &s.seller_legal_name),
        ("ice", &s.seller_ice),
        ("if_number", &s.seller_if),
        ("rc", &s.seller_rc),
        ("patente", &s.seller_patente),
        ("cnss", &s.seller_cnss),
        ("address", &s.seller_address),
        ("phone", &s.seller_phone),
        ("email", &s.seller_email),
        ("rib", &s.seller_rib),
    ] {
        if let Some(v) = value.as_ref().filter(|v| !v.trim().is_empty()) {
            map.insert(key.to_string(), serde_json::Value::String(v.clone()));
        }
    }
    serde_json::Value::Object(map)
}

fn buyer_snapshot(business: &Business) -> serde_json::Value {
    let mut map = serde_json::Map::new();
    map.insert("business_id".into(), serde_json::Value::String(business.id.to_string()));
    map.insert("name".into(), serde_json::Value::String(business.name.clone()));
    for (key, value) in [
        ("ice", &business.ice),
        ("if_number", &business.if_number),
        ("rc", &business.rc),
        ("address", &business.address),
        ("city", &business.city),
        ("phone", &business.phone),
        ("email", &business.email),
    ] {
        if let Some(v) = value.as_ref().filter(|v| !v.trim().is_empty()) {
            map.insert(key.to_string(), serde_json::Value::String(v.clone()));
        }
    }
    serde_json::Value::Object(map)
}

/// Plan view.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PlanView {
    /// Plan id.
    pub id: String,
    /// Display name.
    pub name: String,
    /// Arabic display name.
    pub name_ar: Option<String>,
    /// Description.
    pub description: Option<String>,
    /// Price including tax, in centimes.
    pub price_cents: i64,
    /// Currency.
    pub currency: String,
    /// Period in months.
    pub period_months: i32,
    /// Active flag.
    pub active: bool,
    /// Display order.
    pub sort_order: i32,
}

impl From<billing::PlanRow> for PlanView {
    fn from(p: billing::PlanRow) -> Self {
        Self {
            id: p.id,
            name: p.name,
            name_ar: p.name_ar,
            description: p.description,
            price_cents: p.price_cents,
            currency: p.currency,
            period_months: p.period_months,
            active: p.active,
            sort_order: p.sort_order,
        }
    }
}

/// Bank transfer instructions.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct BankInstructions {
    /// Bank name.
    pub bank_name: Option<String>,
    /// Account holder.
    pub beneficiary: Option<String>,
    /// RIB / IBAN.
    pub rib: Option<String>,
    /// True when all three fields are configured.
    pub configured: bool,
}

/// Subscription state for the current business.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct SubscriptionView {
    /// Business id.
    pub business_id: Uuid,
    /// Current plan id.
    pub plan_id: String,
    /// Current plan name.
    pub plan_name: String,
    /// Derived status: demo, trialing, active, grace or read_only.
    pub status: String,
    /// True when writes are allowed.
    pub can_write: bool,
    /// Last paid day.
    pub paid_through: Option<NaiveDate>,
    /// Last trial day.
    pub trial_ends: Option<NaiveDate>,
    /// Last grace day.
    pub grace_until: Option<NaiveDate>,
    /// Days left before expiry (negative once past).
    pub days_left: Option<i64>,
    /// Grace period used, in days.
    pub grace_days: i64,
    /// TVA rate used for billing invoices, in basis points.
    pub tva_bp: i64,
    /// Reminder bucket when a reminder is due (t-7, t-1, t+1, t+7).
    pub reminder: Option<String>,
    /// Configured payment provider id.
    pub provider: String,
    /// True when the card gateway is available.
    pub card_enabled: bool,
    /// Bank transfer instructions.
    pub bank: BankInstructions,
    /// Available plans.
    pub plans: Vec<PlanView>,
}

/// Invoice view.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct InvoiceView {
    /// Invoice id.
    pub id: Uuid,
    /// Gapless invoice number.
    pub number: String,
    /// Issue timestamp.
    pub issued_at: chrono::DateTime<chrono::Utc>,
    /// Plan id.
    pub plan_id: String,
    /// Plan name.
    pub plan_name: String,
    /// Period in months.
    pub period_months: i32,
    /// Amount before tax, in centimes.
    pub price_ht: i64,
    /// TVA rate in basis points.
    pub tva_bp: i32,
    /// Tax amount, in centimes.
    pub price_tva: i64,
    /// Amount including tax, in centimes.
    pub price_ttc: i64,
    /// Currency.
    pub currency: String,
    /// Status: issued, paid or void.
    pub status: String,
    /// Seller legal identity snapshot.
    #[schema(value_type = Object)]
    pub seller: serde_json::Value,
    /// Buyer legal identity snapshot.
    #[schema(value_type = Object)]
    pub buyer: serde_json::Value,
}

impl From<billing::InvoiceRow> for InvoiceView {
    fn from(i: billing::InvoiceRow) -> Self {
        Self {
            id: i.id,
            number: i.number,
            issued_at: i.issued_at,
            plan_id: i.plan_id,
            plan_name: i.plan_name,
            period_months: i.period_months,
            price_ht: i.price_ht,
            tva_bp: i.tva_bp,
            price_tva: i.price_tva,
            price_ttc: i.price_ttc,
            currency: i.currency,
            status: i.status,
            seller: i.seller,
            buyer: i.buyer,
        }
    }
}

/// Payment view.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PaymentView {
    /// Payment id.
    pub id: Uuid,
    /// Business id.
    pub business_id: Uuid,
    /// Invoice id.
    pub invoice_id: Uuid,
    /// Payment reference to include with a bank transfer.
    pub reference: String,
    /// Provider id.
    pub provider: String,
    /// Method: transfer, cash_agency or card.
    pub method: String,
    /// Amount in centimes.
    pub amount: i64,
    /// Currency.
    pub currency: String,
    /// Status.
    pub status: String,
    /// Provider reference.
    pub provider_ref: Option<String>,
    /// Creation time.
    pub created_at: chrono::DateTime<chrono::Utc>,
    /// Confirmation time.
    pub confirmed_at: Option<chrono::DateTime<chrono::Utc>>,
}

impl From<billing::PaymentRow> for PaymentView {
    fn from(p: billing::PaymentRow) -> Self {
        Self {
            id: p.id,
            business_id: p.business_id,
            invoice_id: p.invoice_id,
            reference: p.reference,
            provider: p.provider,
            method: p.method,
            amount: p.amount,
            currency: p.currency,
            status: p.status,
            provider_ref: p.provider_ref,
            created_at: p.created_at,
            confirmed_at: p.confirmed_at,
        }
    }
}

/// Refund view.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct RefundView {
    /// Refund id.
    pub id: Uuid,
    /// Payment id.
    pub payment_id: Uuid,
    /// Amount in centimes.
    pub amount: i64,
    /// Reason.
    pub reason: Option<String>,
    /// Creation time.
    pub created_at: chrono::DateTime<chrono::Utc>,
}

impl From<billing::RefundRow> for RefundView {
    fn from(r: billing::RefundRow) -> Self {
        Self { id: r.id, payment_id: r.payment_id, amount: r.amount, reason: r.reason, created_at: r.created_at }
    }
}

fn reminder_bucket(status: EntitlementStatus, days_left: Option<i64>) -> Option<String> {
    let days = days_left?;
    match status {
        EntitlementStatus::Trialing | EntitlementStatus::Active => match days {
            7 => Some("t-7".to_string()),
            1 => Some("t-1".to_string()),
            _ => None,
        },
        EntitlementStatus::Grace => match -days {
            1 => Some("t+1".to_string()),
            7 => Some("t+7".to_string()),
            _ => None,
        },
        _ => None,
    }
}

fn status_str(status: EntitlementStatus) -> &'static str {
    match status {
        EntitlementStatus::Demo => "demo",
        EntitlementStatus::Trialing => "trialing",
        EntitlementStatus::Active => "active",
        EntitlementStatus::Grace => "grace",
        EntitlementStatus::ReadOnly => "read_only",
    }
}

/// List active plans.
#[utoipa::path(get, path = "/v1/billing/plans", tag = "billing", responses((status = 200, body = Vec<PlanView>)), security(("bearer_auth" = [])))]
pub async fn plans(State(state): State<AppState>, _session: AuthSession) -> Result<Json<Vec<PlanView>>, ApiError> {
    let rows = billing::list_plans(state.db.pool(), true).await?;
    Ok(Json(rows.into_iter().map(PlanView::from).collect()))
}

/// Get the current business subscription, entitlement and plans.
#[utoipa::path(get, path = "/v1/billing/subscription", tag = "billing", responses((status = 200, body = SubscriptionView)), security(("bearer_auth" = [])))]
pub async fn subscription(State(state): State<AppState>, tenant: Tenant) -> Result<Json<SubscriptionView>, ApiError> {
    let today = today_casablanca();
    let row = billing::ensure_subscription(state.db.pool(), tenant.business_id, today, state.settings.billing_trial_days).await?;
    let entitlement = evaluate(today, row.is_demo, row.paid_through, row.trial_ends, state.settings.billing_grace_days);
    let plans = billing::list_plans(state.db.pool(), true).await?;
    let plan_name = plans
        .iter()
        .find(|p| p.id == row.plan_id)
        .map(|p| p.name.clone())
        .or_else(|| Some("Essentiel".to_string()))
        .unwrap_or_default();
    let bank = BankInstructions {
        bank_name: state.settings.billing_bank_name.clone(),
        beneficiary: state.settings.billing_bank_beneficiary.clone(),
        rib: state.settings.billing_bank_rib.clone(),
        configured: state.settings.billing_bank_name.is_some()
            && state.settings.billing_bank_beneficiary.is_some()
            && state.settings.billing_bank_rib.is_some(),
    };
    let provider = provider_of(&state, None);
    let card_enabled = provider.id() != "manual";
    Ok(Json(SubscriptionView {
        business_id: row.business_id,
        plan_id: row.plan_id,
        plan_name,
        status: status_str(entitlement.status).to_string(),
        can_write: entitlement.can_write,
        paid_through: entitlement.paid_through,
        trial_ends: entitlement.trial_ends,
        grace_until: entitlement.grace_until,
        days_left: entitlement.days_left,
        grace_days: state.settings.billing_grace_days,
        tva_bp: state.settings.billing_tva_bp,
        reminder: reminder_bucket(entitlement.status, entitlement.days_left),
        provider: provider.id().to_string(),
        card_enabled,
        bank,
        plans: plans.into_iter().map(PlanView::from).collect(),
    }))
}

/// Checkout input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct CheckoutInput {
    /// Plan id.
    pub plan_id: String,
    /// Method: transfer (default), cash_agency or card.
    #[serde(default)]
    pub method: Option<String>,
    /// Optional idempotency key to avoid double charges on retry.
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

/// Checkout response.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct CheckoutResponse {
    /// Issued invoice.
    pub invoice: InvoiceView,
    /// Payment to complete, when the total is above zero.
    pub payment: Option<PaymentView>,
    /// Hosted gateway URL for card payments.
    pub redirect_url: Option<String>,
    /// Instructions for manual payments.
    pub instructions: Option<String>,
}

/// Start a prepaid subscription payment (creates an invoice and a payment).
#[utoipa::path(post, path = "/v1/billing/checkout", tag = "billing", request_body = CheckoutInput,
    responses((status = 200, body = CheckoutResponse), (status = 400, body = Problem), (status = 503, body = Problem)),
    security(("bearer_auth" = [])))]
pub async fn checkout(
    State(state): State<AppState>,
    tenant: Tenant,
    Json(input): Json<CheckoutInput>,
) -> Result<Json<CheckoutResponse>, ApiError> {
    tenant.require(Permission::SettingsManage)?;
    let method = input.method.clone().unwrap_or_else(|| "transfer".to_string());
    if !matches!(method.as_str(), "transfer" | "cash_agency" | "card") {
        return Err(ApiError::validation("method must be transfer, cash_agency or card"));
    }
    let plan = billing::get_plan(state.db.pool(), input.plan_id.trim())
        .await?
        .filter(|p| p.active)
        .ok_or_else(|| ApiError::validation("unknown or inactive plan"))?;
    if let Some(key) = input.idempotency_key.as_deref().filter(|k| !k.trim().is_empty()) {
        if key.len() > 120 {
            return Err(ApiError::validation("idempotency_key is too long"));
        }
        if let Some(existing) = billing::find_payment_by_idempotency(state.db.pool(), tenant.business_id, key).await? {
            let invoice = billing::get_invoice(state.db.pool(), tenant.business_id, existing.invoice_id)
                .await?
                .ok_or_else(|| ApiError::not_found("invoice not found"))?;
            return Ok(Json(CheckoutResponse {
                invoice: invoice.into(),
                payment: Some(existing.into()),
                redirect_url: None,
                instructions: None,
            }));
        }
    }
    let provider: Box<dyn PaymentProvider> = if method == "card" {
        let p = provider_of(&state, None);
        if p.id() == "manual" {
            return Err(ApiError::new(
                StatusCode::SERVICE_UNAVAILABLE,
                "billing_provider_not_configured",
                "card payment gateway is not configured; use bank transfer or contact support",
            ));
        }
        p
    } else {
        provider_of(&state, Some("manual"))
    };

    let totals = totals_from_ttc(plan.price_cents, state.settings.billing_tva_bp);
    let business = {
        let mut tx = state.db.begin_tenant(tenant.business_id).await?;
        let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
        tx.commit().await?;
        business
    };
    let today = today_casablanca();
    let invoice_row = billing::create_invoice(
        state.db.pool(),
        &NewInvoice {
            business_id: tenant.business_id,
            year: today.format("%Y").to_string().parse::<i32>().unwrap_or(2026),
            plan_id: plan.id.clone(),
            plan_name: plan.name.clone(),
            period_months: plan.period_months,
            price_ht: totals.ht,
            tva_bp: state.settings.billing_tva_bp as i32,
            price_tva: totals.tva,
            price_ttc: totals.ttc,
            currency: plan.currency.clone(),
            seller: seller_snapshot(&state),
            buyer: buyer_snapshot(&business),
        },
    )
    .await?;

    if totals.ttc == 0 {
        // Free plan: activate directly without a payment row.
        billing::adjust_subscription(
            state.db.pool(),
            tenant.business_id,
            Some(&plan.id),
            None,
            false,
            Some("free plan activation"),
            Some(tenant.user_id),
            today,
        )
        .await?;
        billing::audit(
            state.db.pool(),
            Some(tenant.user_id),
            Some(tenant.business_id),
            "checkout.free_plan",
            &serde_json::json!({ "plan_id": plan.id, "invoice_number": invoice_row.number }),
        )
        .await?;
        return Ok(Json(CheckoutResponse {
            invoice: invoice_row.into(),
            payment: None,
            redirect_url: None,
            instructions: Some("Free plan activated.".to_string()),
        }));
    }

    let payment = billing::create_payment(
        state.db.pool(),
        &NewPayment {
            business_id: tenant.business_id,
            invoice_id: invoice_row.id,
            provider: provider.id().to_string(),
            method: method.clone(),
            amount: totals.ttc,
            currency: plan.currency.clone(),
            idempotency_key: input.idempotency_key.clone().filter(|k| !k.trim().is_empty()),
        },
        today.format("%Y").to_string().parse::<i32>().unwrap_or(2026),
    )
    .await?;

    let web_base = std::env::var("PUBLIC_WEB_URL").unwrap_or_else(|_| "http://127.0.0.1:5173".to_string());
    let return_url = format!("{}/billing", web_base.trim_end_matches('/'));
    let checkout_request = managie_billing::CheckoutRequest {
        payment_reference: payment.reference.clone(),
        amount_cents: payment.amount,
        currency: payment.currency.clone(),
        description: format!("managie.ma {} — {} month(s)", plan.name, plan.period_months),
        return_url: return_url.clone(),
        cancel_url: return_url,
        business_name: business.name.clone(),
        customer_email: business.email.clone(),
    };
    let outcome = provider
        .create_checkout(&checkout_request)
        .map_err(|e| ApiError::new(StatusCode::SERVICE_UNAVAILABLE, "billing_provider_error", e.to_string()))?;
    billing::set_payment_provider_ref(state.db.pool(), payment.id, outcome.provider_ref.as_deref()).await?;
    billing::audit(
        state.db.pool(),
        Some(tenant.user_id),
        Some(tenant.business_id),
        "checkout.created",
        &serde_json::json!({
            "payment_id": payment.id,
            "reference": payment.reference,
            "invoice_number": invoice_row.number,
            "plan_id": plan.id,
            "method": method,
            "provider": provider.id(),
            "amount": payment.amount,
        }),
    )
    .await?;
    Ok(Json(CheckoutResponse {
        invoice: invoice_row.into(),
        payment: Some(payment.into()),
        redirect_url: outcome.redirect_url,
        instructions: outcome.instructions,
    }))
}

/// List invoices for the current business.
#[utoipa::path(get, path = "/v1/billing/invoices", tag = "billing", responses((status = 200, body = Vec<InvoiceView>)), security(("bearer_auth" = [])))]
pub async fn invoices(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<InvoiceView>>, ApiError> {
    let rows = billing::list_invoices(state.db.pool(), tenant.business_id).await?;
    Ok(Json(rows.into_iter().map(InvoiceView::from).collect()))
}

/// List payments for the current business.
#[utoipa::path(get, path = "/v1/billing/payments", tag = "billing", responses((status = 200, body = Vec<PaymentView>)), security(("bearer_auth" = [])))]
pub async fn payments(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<PaymentView>>, ApiError> {
    let rows = billing::list_payments(state.db.pool(), tenant.business_id).await?;
    Ok(Json(rows.into_iter().map(PaymentView::from).collect()))
}

/// List refunds for the current business.
#[utoipa::path(get, path = "/v1/billing/refunds", tag = "billing", responses((status = 200, body = Vec<RefundView>)), security(("bearer_auth" = [])))]
pub async fn refunds(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<RefundView>>, ApiError> {
    let rows = billing::list_refunds(state.db.pool(), tenant.business_id).await?;
    Ok(Json(rows.into_iter().map(RefundView::from).collect()))
}

fn html_escape(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

fn field(map: &serde_json::Value, key: &str) -> Option<String> {
    map.get(key).and_then(|v| v.as_str()).map(|s| s.to_string()).filter(|s| !s.is_empty())
}

/// Printable HTML invoice (open in a browser and print to PDF).
#[utoipa::path(get, path = "/v1/billing/invoices/{id}/print", tag = "billing",
    params(("id" = String, Path, description = "Invoice id")),
    responses((status = 200, description = "Printable HTML invoice", body = String), (status = 404, body = Problem)),
    security(("bearer_auth" = [])))]
pub async fn invoice_print(
    State(state): State<AppState>,
    tenant: Tenant,
    Path(id): Path<Uuid>,
    Query(params): Query<HashMap<String, String>>,
) -> Result<Response, ApiError> {
    let invoice = billing::get_invoice(state.db.pool(), tenant.business_id, id)
        .await?
        .ok_or_else(|| ApiError::not_found("invoice not found"))?;
    let lang = params.get("lang").map(|s| s.as_str()).unwrap_or("fr");
    let lang = if matches!(lang, "fr" | "ar" | "en") { lang } else { "fr" };
    let seller = &invoice.seller;
    let buyer = &invoice.buyer;
    let dh = |cents: i64| managie_billing::format_dh(cents);
    let words = amount_in_words(lang, Centimes(invoice.price_ttc));
    let dir = if lang == "ar" { "rtl" } else { "ltr" };
    let seller_lines: Vec<String> = [
        ("Nom", field(seller, "legal_name")),
        ("ICE", field(seller, "ice")),
        ("IF", field(seller, "if_number")),
        ("RC", field(seller, "rc")),
        ("Patente", field(seller, "patente")),
        ("CNSS", field(seller, "cnss")),
        ("Adresse", field(seller, "address")),
        ("Téléphone", field(seller, "phone")),
        ("Email", field(seller, "email")),
        ("RIB", field(seller, "rib")),
    ]
    .into_iter()
    .filter_map(|(label, value)| value.map(|v| format!("<div>{} : {}</div>", html_escape(label), html_escape(&v))))
    .collect();
    let buyer_lines: Vec<String> = [
        ("Client", field(buyer, "name")),
        ("ICE", field(buyer, "ice")),
        ("IF", field(buyer, "if_number")),
        ("RC", field(buyer, "rc")),
        ("Adresse", field(buyer, "address")),
        ("Téléphone", field(buyer, "phone")),
        ("Email", field(buyer, "email")),
    ]
    .into_iter()
    .filter_map(|(label, value)| value.map(|v| format!("<div>{} : {}</div>", html_escape(label), html_escape(&v))))
    .collect();
    let html = format!(
        "<!doctype html><html lang=\"{lang}\" dir=\"{dir}\"><head><meta charset=\"utf-8\"><title>Facture {number}</title>\
         <style>body{{font-family:Inter,Arial,sans-serif;color:#0E1330;margin:32px}}h1{{color:#3A3FE4}}.row{{display:flex;gap:32px;flex-wrap:wrap;margin:16px 0}}.box{{flex:1;min-width:240px}}.box h2{{font-size:14px;text-transform:uppercase;color:#4A4F6E}}table{{width:100%;border-collapse:collapse;margin:16px 0}}th,td{{border-bottom:1px solid #C9CCF8;padding:8px;text-align:start}}.total{{font-size:20px;font-weight:700}}.muted{{color:#6B7090;font-size:12px}}</style></head><body>\
         <h1>managie.ma — Facture {number}</h1>\
         <div class=\"muted\">Date d'émission : {date} · Statut : {status}</div>\
         <div class=\"row\"><div class=\"box\"><h2>Émetteur</h2>{seller}</div><div class=\"box\"><h2>Client</h2>{buyer}</div></div>\
         <table><thead><tr><th>Désignation</th><th>Période</th><th>Montant HT</th><th>TVA</th><th>Montant TTC</th></tr></thead>\
         <tbody><tr><td>Abonnement managie.ma — {plan}</td><td>{months} mois</td><td>{ht}</td><td>{tva} ({rate} %)</td><td>{ttc}</td></tr></tbody></table>\
         <div>Total HT : {ht} · TVA : {tva} · <span class=\"total\">Total TTC : {ttc}</span></div>\
         <p>Arrêtée la présente facture à la somme de : <strong>{words}</strong></p>\
         <p class=\"muted\">Facture émise par {seller_name}. Les mentions légales (ICE, IF, RC, patente, CNSS) sont à confirmer par votre expert-comptable.</p>\
         </body></html>",
        number = html_escape(&invoice.number),
        date = managie_domain::time::format_casablanca_date(invoice.issued_at),
        status = html_escape(&invoice.status),
        seller = seller_lines.join(""),
        buyer = buyer_lines.join(""),
        plan = html_escape(&invoice.plan_name),
        months = invoice.period_months,
        ht = dh(invoice.price_ht),
        tva = dh(invoice.price_tva),
        rate = invoice.tva_bp as f64 / 100.0,
        ttc = dh(invoice.price_ttc),
        words = html_escape(&words),
        seller_name = html_escape(&field(seller, "legal_name").unwrap_or_else(|| "managie.ma".to_string())),
    );
    let mut response = Response::new(axum::body::Body::from(html));
    response.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8"));
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    Ok(response)
}

/// Mock hosted payment page (sandbox only; `BILLING_PROVIDER=mock`, never production).
#[utoipa::path(get, path = "/v1/billing/mock/pay/{reference}", tag = "billing",
    params(("reference" = String, Path, description = "Payment reference")),
    responses((status = 200, description = "Sandbox checkout page"), (status = 404, body = Problem)))]
pub async fn mock_pay_page(
    State(state): State<AppState>,
    Path(reference): Path<String>,
) -> Result<Response, ApiError> {
    if state.settings.billing_provider != "mock" || state.settings.env.is_production() {
        return Err(ApiError::not_found("not found"));
    }
    let payment = billing::get_payment_by_reference(state.db.pool(), &reference)
        .await?
        .ok_or_else(|| ApiError::not_found("payment not found"))?;
    let html = format!(
        "<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\"><title>Paiement sandbox {ref_}</title>\
         <style>body{{font-family:Inter,Arial,sans-serif;max-width:520px;margin:48px auto;color:#0E1330}}h1{{color:#3A3FE4}}.tag{{display:inline-block;background:#FFB020;color:#0E1330;padding:2px 8px;border-radius:8px;font-weight:700}}</style></head>\
         <body><span class=\"tag\">SANDBOX</span><h1>Paiement de démonstration</h1>\
         <p>Référence : <strong>{ref_}</strong></p><p>Montant : <strong>{amount}</strong></p>\
         <p>Page de test uniquement. Aucun paiement réel n'est débité. Les webhooks signés sont envoyés par l'outil de test (<code>bun run test:billing</code>).</p></body></html>",
        ref_ = html_escape(&payment.reference),
        amount = managie_billing::format_dh(payment.amount),
    );
    let mut response = Response::new(axum::body::Body::from(html));
    response.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("text/html; charset=utf-8"));
    Ok(response)
}

/// Webhook acknowledgement.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct WebhookAck {
    /// Processing outcome: applied, duplicate, recorded, ignored, stale, amount_mismatch, unknown_reference.
    pub status: String,
}

/// Signed payment webhook endpoint (no bearer auth; HMAC signature required).
#[utoipa::path(post, path = "/v1/billing/webhooks/{provider}", tag = "billing",
    params(("provider" = String, Path, description = "Provider id")),
    request_body = String,
    responses((status = 200, body = WebhookAck), (status = 400, body = Problem), (status = 401, body = Problem), (status = 404, body = Problem)))]
pub async fn webhook(
    State(state): State<AppState>,
    Path(provider_id): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<WebhookAck>, ApiError> {
    if provider_id != "mock" && provider_id != "payzone" && provider_id != "cmi" {
        return Err(ApiError::not_found("unknown provider"));
    }
    if provider_id != state.settings.billing_provider {
        return Err(ApiError::not_found("provider not enabled"));
    }
    if provider_id == "mock" && state.settings.env.is_production() {
        return Err(ApiError::not_found("provider not enabled"));
    }
    let provider = provider_of(&state, Some(&provider_id));
    let signature = headers.get("x-managie-signature").and_then(|v| v.to_str().ok());
    let now = chrono::Utc::now().timestamp();
    let event = provider.verify_webhook(signature, &body, now).map_err(|err| match err {
        managie_billing::BillingError::SignatureInvalid => ApiError::unauthorized("invalid webhook signature"),
        managie_billing::BillingError::NotConfigured(detail) => {
            ApiError::new(StatusCode::SERVICE_UNAVAILABLE, "billing_provider_not_configured", detail)
        }
        managie_billing::BillingError::Malformed(detail) | managie_billing::BillingError::Validation(detail) => {
            ApiError::validation(detail)
        }
    })?;
    let raw: serde_json::Value = serde_json::from_slice(&body).unwrap_or(serde_json::Value::Null);
    let event_type = raw.get("type").and_then(|v| v.as_str()).unwrap_or("unknown").to_string();
    let outcome = billing::apply_webhook_event(
        state.db.pool(),
        &provider_id,
        &event,
        &event_type,
        &raw,
        today_casablanca(),
    )
    .await?;
    Ok(Json(WebhookAck { status: outcome.as_str().to_string() }))
}

/// Admin overview.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AdminOverview {
    /// Revenue by month (confirmed payments minus refunds).
    pub revenue_by_month: Vec<billing::MonthlyRevenue>,
    /// Pending manual payments waiting for confirmation.
    pub pending_payments: Vec<billing::AdminPaymentRow>,
    /// Most recent payments.
    pub recent_payments: Vec<billing::AdminPaymentRow>,
    /// Subscriptions with reminders or expiring soon.
    pub subscriptions: Vec<SubscriptionDue>,
    /// Total confirmed revenue in centimes.
    pub total_net: i64,
}

/// Subscription row for admin screens.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct SubscriptionDue {
    /// Business id.
    pub business_id: Uuid,
    /// Business name.
    pub business_name: String,
    /// Business email.
    pub email: Option<String>,
    /// Business phone.
    pub phone: Option<String>,
    /// Plan id.
    pub plan_id: String,
    /// Derived status.
    pub status: String,
    /// Last paid day.
    pub paid_through: Option<NaiveDate>,
    /// Last trial day.
    pub trial_ends: Option<NaiveDate>,
    /// Days left.
    pub days_left: Option<i64>,
    /// Reminder bucket (t-7, t-1, t+1, t+7) when due.
    pub reminder: Option<String>,
    /// WhatsApp share link with a polite reminder, when a phone is known.
    pub whatsapp_url: Option<String>,
}

fn whatsapp_url(phone: &str, business_name: &str, amount_hint: Option<i64>, bucket: &str) -> Option<String> {
    let normalized = managie_domain::identifiers::normalize_moroccan_phone(phone).ok()?;
    let digits: String = normalized.chars().filter(|c| c.is_ascii_digit()).collect();
    let message = match bucket {
        "t-7" | "t-1" => format!(
            "Bonjour {}, votre abonnement managie.ma arrive à échéance. Montant : {}. Merci de préparer le renouvellement. Bonne journée.",
            business_name,
            amount_hint.map(managie_billing::format_dh).unwrap_or_else(|| "voir facture".to_string())
        ),
        _ => format!(
            "Bonjour {}, votre abonnement managie.ma est arrivé à échéance. Montant : {}. Merci de régler dès que possible. Bonne journée.",
            business_name,
            amount_hint.map(managie_billing::format_dh).unwrap_or_else(|| "voir facture".to_string())
        ),
    };
    let encoded = percent_encode(&message);
    Some(format!("https://wa.me/{digits}?text={encoded}"))
}

fn percent_encode(input: &str) -> String {
    let mut out = String::new();
    for byte in input.as_bytes() {
        match *byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(*byte as char),
            _ => {
                use std::fmt::Write as _;
                let _ = write!(out, "%{byte:02X}");
            }
        }
    }
    out
}

/// Admin billing overview: revenue, pending transfers, recent payments, reminders.
#[utoipa::path(get, path = "/v1/admin/billing/overview", tag = "billing",
    responses((status = 200, body = AdminOverview), (status = 403, body = Problem)), security(("bearer_auth" = [])))]
pub async fn admin_overview(State(state): State<AppState>, session: AuthSession) -> Result<Json<AdminOverview>, ApiError> {
    require_admin(&state, &session).await?;
    let today = today_casablanca();
    let revenue = billing::revenue_by_month(state.db.pool()).await?;
    let pending = billing::list_admin_payments(state.db.pool(), Some("pending"), 200).await?;
    let recent = billing::list_admin_payments(state.db.pool(), None, 50).await?;
    let subs = billing::list_subscriptions(state.db.pool()).await?;
    let plans = billing::list_plans(state.db.pool(), false).await?;
    let mut out_subs = Vec::new();
    for sub in subs {
        let ent = evaluate(today, sub.is_demo, sub.paid_through, sub.trial_ends, state.settings.billing_grace_days);
        let bucket = reminder_bucket(ent.status, ent.days_left);
        let due_soon = bucket.is_some()
            || matches!(ent.status, EntitlementStatus::Grace | EntitlementStatus::ReadOnly)
            || (matches!(ent.status, EntitlementStatus::Active | EntitlementStatus::Trialing) && ent.days_left.unwrap_or(99) <= 7);
        if !due_soon {
            continue;
        }
        let plan_price = plans.iter().find(|p| p.id == sub.plan_id).map(|p| p.price_cents);
        let wa = sub
            .business_phone
            .as_deref()
            .and_then(|phone| whatsapp_url(phone, &sub.business_name, plan_price, bucket.as_deref().unwrap_or("t+1")));
        out_subs.push(SubscriptionDue {
            business_id: sub.business_id,
            business_name: sub.business_name,
            email: sub.business_email,
            phone: sub.business_phone,
            plan_id: sub.plan_id,
            status: status_str(ent.status).to_string(),
            paid_through: sub.paid_through,
            trial_ends: sub.trial_ends,
            days_left: ent.days_left,
            reminder: bucket,
            whatsapp_url: wa,
        });
    }
    let total_net = revenue.iter().map(|r| r.net).sum();
    Ok(Json(AdminOverview { revenue_by_month: revenue, pending_payments: pending, recent_payments: recent, subscriptions: out_subs, total_net }))
}

/// Admin payment list query.
#[derive(Debug, Clone, Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub struct AdminPaymentsQuery {
    /// Filter by status (pending, succeeded, failed, ...).
    pub status: Option<String>,
}

/// Admin payment list.
#[utoipa::path(get, path = "/v1/admin/billing/payments", tag = "billing", params(AdminPaymentsQuery),
    responses((status = 200, body = Vec<billing::AdminPaymentRow>), (status = 403, body = Problem)), security(("bearer_auth" = [])))]
pub async fn admin_payments(
    State(state): State<AppState>,
    session: AuthSession,
    Query(query): Query<AdminPaymentsQuery>,
) -> Result<Json<Vec<billing::AdminPaymentRow>>, ApiError> {
    require_admin(&state, &session).await?;
    let rows = billing::list_admin_payments(state.db.pool(), query.status.as_deref(), 300).await?;
    Ok(Json(rows))
}

/// Confirm manual payment input.
#[derive(Debug, Clone, Default, Deserialize, ToSchema)]
pub struct ConfirmPaymentInput {
    /// Optional bank or agency reference.
    #[serde(default)]
    pub provider_ref: Option<String>,
}

/// Confirm a pending payment (bank transfer or cash agency receipt).
#[utoipa::path(post, path = "/v1/admin/billing/payments/{id}/confirm", tag = "billing",
    params(("id" = String, Path, description = "Payment id")),
    request_body = ConfirmPaymentInput,
    responses((status = 200, body = PaymentView), (status = 400, body = Problem), (status = 404, body = Problem)),
    security(("bearer_auth" = [])))]
pub async fn admin_confirm_payment(
    State(state): State<AppState>,
    session: AuthSession,
    Path(id): Path<Uuid>,
    Json(input): Json<ConfirmPaymentInput>,
) -> Result<Json<PaymentView>, ApiError> {
    require_admin(&state, &session).await?;
    let payment = billing::get_payment(state.db.pool(), id).await?.ok_or_else(|| ApiError::not_found("payment not found"))?;
    let invoice = billing::get_invoice(state.db.pool(), payment.business_id, payment.invoice_id)
        .await?
        .ok_or_else(|| ApiError::not_found("invoice not found"))?;
    if payment.amount != invoice.price_ttc {
        return Err(ApiError::validation(format!(
            "amount mismatch: payment {} cents does not match invoice {} cents",
            payment.amount, invoice.price_ttc
        )));
    }
    if matches!(payment.status.as_str(), "failed" | "cancelled" | "refunded" | "partially_refunded") {
        return Err(ApiError::conflict(format!("payment is {}", payment.status)));
    }
    let (updated, applied) = billing::confirm_payment(
        state.db.pool(),
        payment.id,
        input.provider_ref.as_deref(),
        Some(session.user_id),
        today_casablanca(),
    )
    .await?;
    if applied {
        billing::audit(
            state.db.pool(),
            Some(session.user_id),
            Some(payment.business_id),
            "payment.admin_confirmed",
            &serde_json::json!({ "payment_id": payment.id, "reference": payment.reference, "provider_ref": input.provider_ref }),
        )
        .await?;
    }
    Ok(Json(updated.into()))
}

/// Refund input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct RefundInput {
    /// Refund amount in centimes.
    pub amount: i64,
    /// Reason.
    #[serde(default)]
    pub reason: Option<String>,
}

/// Record a full or partial refund on a paid payment.
#[utoipa::path(post, path = "/v1/admin/billing/payments/{id}/refund", tag = "billing",
    params(("id" = String, Path, description = "Payment id")),
    request_body = RefundInput,
    responses((status = 200, body = RefundView), (status = 400, body = Problem), (status = 404, body = Problem)),
    security(("bearer_auth" = [])))]
pub async fn admin_refund(
    State(state): State<AppState>,
    session: AuthSession,
    Path(id): Path<Uuid>,
    Json(input): Json<RefundInput>,
) -> Result<Json<RefundView>, ApiError> {
    require_admin(&state, &session).await?;
    if input.amount <= 0 {
        return Err(ApiError::validation("refund amount must be positive"));
    }
    let payment = billing::get_payment(state.db.pool(), id).await?.ok_or_else(|| ApiError::not_found("payment not found"))?;
    let Some((refund, _updated)) = billing::create_refund(
        state.db.pool(),
        payment.id,
        input.amount,
        input.reason.as_deref(),
        Some(session.user_id),
    )
    .await?
    else {
        return Err(ApiError::validation("refund exceeds the refundable balance or the payment is not paid"));
    };
    Ok(Json(refund.into()))
}

/// Subscription adjustment input.
#[derive(Debug, Clone, Default, Deserialize, ToSchema)]
pub struct AdjustSubscriptionInput {
    /// New plan id.
    #[serde(default)]
    pub plan_id: Option<String>,
    /// New paid-through date (`YYYY-MM-DD`).
    #[serde(default)]
    pub paid_through: Option<NaiveDate>,
    /// Set to true to clear the paid-through date (return to trial/read-only).
    #[serde(default)]
    pub clear_paid_through: bool,
    /// Required note explaining the manual adjustment.
    #[serde(default)]
    pub note: Option<String>,
}

/// Manually adjust a subscription (plan and/or paid-through date), audited.
#[utoipa::path(post, path = "/v1/admin/billing/subscriptions/{business_id}/adjust", tag = "billing",
    params(("business_id" = String, Path, description = "Business id")),
    request_body = AdjustSubscriptionInput,
    responses((status = 200, body = SubscriptionDue), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn admin_adjust_subscription(
    State(state): State<AppState>,
    session: AuthSession,
    Path(business_id): Path<Uuid>,
    Json(input): Json<AdjustSubscriptionInput>,
) -> Result<Json<SubscriptionDue>, ApiError> {
    require_admin(&state, &session).await?;
    if let Some(plan_id) = input.plan_id.as_deref() {
        billing::get_plan(state.db.pool(), plan_id)
            .await?
            .filter(|p| p.active)
            .ok_or_else(|| ApiError::validation("unknown or inactive plan"))?;
    }
    if let Some(note) = input.note.as_deref() {
        if note.len() > 500 {
            return Err(ApiError::validation("note is too long"));
        }
    }
    let row = billing::adjust_subscription(
        state.db.pool(),
        business_id,
        input.plan_id.as_deref(),
        input.paid_through,
        input.clear_paid_through,
        input.note.as_deref(),
        Some(session.user_id),
        today_casablanca(),
    )
    .await?;
    let entitlement = evaluate(
        today_casablanca(),
        row.is_demo,
        row.paid_through,
        row.trial_ends,
        state.settings.billing_grace_days,
    );
    Ok(Json(SubscriptionDue {
        business_id: row.business_id,
        business_name: row.business_name,
        email: row.business_email,
        phone: row.business_phone,
        plan_id: row.plan_id,
        status: status_str(entitlement.status).to_string(),
        paid_through: row.paid_through,
        trial_ends: row.trial_ends,
        days_left: entitlement.days_left,
        reminder: reminder_bucket(entitlement.status, entitlement.days_left),
        whatsapp_url: None,
    }))
}

/// Bank statement import input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct ImportTransfersInput {
    /// CSV text: one line per transfer `reference,amount[,date]` (amount in DH with 2 decimals).
    pub csv: String,
}

/// One line result of a bank statement import.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ImportLineResult {
    /// Payment reference from the statement.
    pub reference: String,
    /// Result: confirmed, mismatch, unknown, skipped.
    pub result: String,
    /// Detail when not confirmed.
    pub detail: Option<String>,
}

/// Bank statement import summary.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ImportTransfersResult {
    /// Lines confirmed.
    pub confirmed: usize,
    /// Known references with a wrong amount.
    pub mismatched: usize,
    /// References that do not exist.
    pub unknown: usize,
    /// Lines skipped (already paid, not a transfer, bad format).
    pub skipped: usize,
    /// Per-line results.
    pub lines: Vec<ImportLineResult>,
}

/// Parse a DH amount ("299.00", "299,00", "1 299,50") into centimes.
fn parse_dh_to_cents(raw: &str) -> Option<i64> {
    let cleaned: String = raw
        .trim()
        .replace(' ', "")
        .replace('\u{00A0}', "")
        .replace(',', ".");
    if cleaned.is_empty() {
        return None;
    }
    let (whole, frac) = match cleaned.split_once('.') {
        Some((w, f)) => (w, f),
        None => (cleaned.as_str(), ""),
    };
    let whole_val: i64 = if whole.is_empty() { 0 } else { whole.parse().ok()? };
    if whole_val < 0 {
        return None;
    }
    if frac.len() > 2 || !frac.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let frac_val: i64 = match frac.len() {
        0 => 0,
        1 => frac.parse::<i64>().ok()? * 10,
        _ => frac.parse::<i64>().ok()?,
    };
    whole_val.checked_mul(100)?.checked_add(frac_val)
}

/// Import a bank statement CSV, match pending transfers on the reference and confirm exact amounts.
#[utoipa::path(post, path = "/v1/admin/billing/transfers/import", tag = "billing",
    request_body = ImportTransfersInput,
    responses((status = 200, body = ImportTransfersResult), (status = 403, body = Problem)), security(("bearer_auth" = [])))]
pub async fn admin_import_transfers(
    State(state): State<AppState>,
    session: AuthSession,
    Json(input): Json<ImportTransfersInput>,
) -> Result<Json<ImportTransfersResult>, ApiError> {
    require_admin(&state, &session).await?;
    let today = today_casablanca();
    let mut result = ImportTransfersResult { confirmed: 0, mismatched: 0, unknown: 0, skipped: 0, lines: Vec::new() };
    for (index, line) in input.csv.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if index == 0 && trimmed.to_lowercase().starts_with("reference") {
            continue;
        }
        let parts: Vec<&str> = trimmed.split(',').map(|p| p.trim()).collect();
        if parts.len() < 2 || parts[0].is_empty() {
            result.skipped += 1;
            result.lines.push(ImportLineResult { reference: parts.first().copied().unwrap_or("").to_string(), result: "skipped".into(), detail: Some("expected reference,amount".into()) });
            continue;
        }
        let reference = parts[0].to_string();
        let Some(amount) = parse_dh_to_cents(parts[1]) else {
            result.skipped += 1;
            result.lines.push(ImportLineResult { reference, result: "skipped".into(), detail: Some("invalid amount".into()) });
            continue;
        };
        let Some(payment) = billing::get_payment_by_reference(state.db.pool(), &reference).await? else {
            result.unknown += 1;
            result.lines.push(ImportLineResult { reference, result: "unknown".into(), detail: Some("no payment with this reference".into()) });
            continue;
        };
        let invoice = billing::get_invoice(state.db.pool(), payment.business_id, payment.invoice_id)
            .await?
            .ok_or_else(|| ApiError::not_found("invoice not found"))?;
        if !matches!(payment.method.as_str(), "transfer" | "cash_agency") {
            result.skipped += 1;
            result.lines.push(ImportLineResult { reference, result: "skipped".into(), detail: Some("not a manual payment".into()) });
            continue;
        }
        if payment.status != "pending" {
            result.skipped += 1;
            result.lines.push(ImportLineResult { reference, result: "skipped".into(), detail: Some(format!("already {}", payment.status)) });
            continue;
        }
        if amount != payment.amount || payment.amount != invoice.price_ttc {
            result.mismatched += 1;
            billing::audit(
                state.db.pool(),
                Some(session.user_id),
                Some(payment.business_id),
                "transfer.mismatch",
                &serde_json::json!({ "reference": payment.reference, "expected": payment.amount, "received": amount }),
            )
            .await?;
            result.lines.push(ImportLineResult {
                reference,
                result: "mismatch".into(),
                detail: Some(format!("expected {} cents, got {} cents", payment.amount, amount)),
            });
            continue;
        }
        billing::confirm_payment(state.db.pool(), payment.id, Some("bank statement import"), Some(session.user_id), today).await?;
        result.confirmed += 1;
        result.lines.push(ImportLineResult { reference, result: "confirmed".into(), detail: None });
    }
    Ok(Json(result))
}

/// CSV accountant export (amounts in DH with 2 decimals).
#[utoipa::path(get, path = "/v1/admin/billing/export.csv", tag = "billing",
    responses((status = 200, description = "CSV export", body = String), (status = 403, body = Problem)), security(("bearer_auth" = [])))]
pub async fn admin_export_csv(State(state): State<AppState>, session: AuthSession) -> Result<Response, ApiError> {
    require_admin(&state, &session).await?;
    let rows = billing::accountant_rows(state.db.pool()).await?;
    let dh = |cents: i64| format!("{}.{:02}", cents / 100, (cents % 100).abs());
    let mut out = String::from("invoice_number,issued_on,reference,business_name,plan_id,method,status,confirmed_on,price_ht,tva_bp,price_tva,price_ttc,currency\n");
    for row in rows {
        let csv_escape = |value: &str| -> String {
            if value.contains(',') || value.contains('"') || value.contains('\n') {
                format!("\"{}\"", value.replace('"', "\"\""))
            } else {
                value.to_string()
            }
        };
        out.push_str(&format!(
            "{},{},{},{},{},{},{},{},{},{},{},{},MAD\n",
            csv_escape(&row.invoice_number),
            csv_escape(&row.issued_on),
            csv_escape(&row.reference),
            csv_escape(&row.business_name),
            csv_escape(&row.plan_id),
            csv_escape(&row.method),
            csv_escape(&row.status),
            row.confirmed_on.as_deref().map(csv_escape).unwrap_or_default(),
            dh(row.price_ht),
            row.tva_bp as f64 / 100.0,
            dh(row.price_tva),
            dh(row.price_ttc),
        ));
    }
    let mut response = Response::new(axum::body::Body::from(out));
    response.headers_mut().insert(header::CONTENT_TYPE, HeaderValue::from_static("text/csv; charset=utf-8"));
    response.headers_mut().insert(header::CONTENT_DISPOSITION, HeaderValue::from_static("attachment; filename=\"managie-billing.csv\""));
    Ok(response)
}

/// Plan update input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct UpdatePlanInput {
    /// Display name.
    pub name: String,
    /// Arabic display name.
    #[serde(default)]
    pub name_ar: Option<String>,
    /// Description.
    #[serde(default)]
    pub description: Option<String>,
    /// Price including tax, in centimes.
    pub price_cents: i64,
    /// Period in months.
    pub period_months: i32,
    /// Active flag.
    #[serde(default = "default_true")]
    pub active: bool,
}

fn default_true() -> bool {
    true
}

/// Update a plan (price, names, period, active flag).
#[utoipa::path(put, path = "/v1/admin/billing/plans/{id}", tag = "billing",
    params(("id" = String, Path, description = "Plan id")),
    request_body = UpdatePlanInput,
    responses((status = 200, body = PlanView), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn admin_update_plan(
    State(state): State<AppState>,
    session: AuthSession,
    Path(id): Path<String>,
    Json(input): Json<UpdatePlanInput>,
) -> Result<Json<PlanView>, ApiError> {
    require_admin(&state, &session).await?;
    if input.name.trim().is_empty() || input.name.len() > 80 {
        return Err(ApiError::validation("name is required (max 80 characters)"));
    }
    if input.price_cents < 0 || input.price_cents > 100_000_000 {
        return Err(ApiError::validation("price_cents must be between 0 and 100000000"));
    }
    if !(1..=36).contains(&input.period_months) {
        return Err(ApiError::validation("period_months must be between 1 and 36"));
    }
    let Some(plan) = billing::update_plan(
        state.db.pool(),
        id.trim(),
        input.name.trim(),
        input.name_ar.as_deref(),
        input.description.as_deref(),
        input.price_cents,
        input.period_months,
        input.active,
    )
    .await?
    else {
        return Err(ApiError::not_found("plan not found"));
    };
    billing::audit(
        state.db.pool(),
        Some(session.user_id),
        None,
        "plan.updated",
        &serde_json::json!({ "plan_id": plan.id, "price_cents": plan.price_cents, "period_months": plan.period_months, "active": plan.active }),
    )
    .await?;
    Ok(Json(plan.into()))
}

/// Health of the billing provider config for the owner (never returns secrets).
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct BillingConfigView {
    /// Provider id.
    pub provider: String,
    /// True when the card gateway can create checkouts.
    pub card_enabled: bool,
    /// True when the webhook secret is set.
    pub webhook_secret_configured: bool,
    /// True when bank transfer instructions are configured.
    pub bank_configured: bool,
    /// True when seller legal identity is configured.
    pub seller_configured: bool,
}

/// Billing configuration status (provider, webhook secret presence, bank, seller identity).
#[utoipa::path(get, path = "/v1/admin/billing/config", tag = "billing",
    responses((status = 200, body = BillingConfigView), (status = 403, body = Problem)), security(("bearer_auth" = [])))]
pub async fn admin_config(State(state): State<AppState>, session: AuthSession) -> Result<Json<BillingConfigView>, ApiError> {
    require_admin(&state, &session).await?;
    let provider = provider_of(&state, None);
    Ok(Json(BillingConfigView {
        provider: provider.id().to_string(),
        card_enabled: provider.id() != "manual",
        webhook_secret_configured: state.settings.billing_webhook_secret.as_deref().is_some_and(|s| !s.is_empty()),
        bank_configured: state.settings.billing_bank_name.is_some()
            && state.settings.billing_bank_beneficiary.is_some()
            && state.settings.billing_bank_rib.is_some(),
        seller_configured: state.settings.seller_legal_name.is_some()
            && state.settings.seller_ice.is_some()
            && state.settings.seller_if.is_some(),
    }))
}
