//! Billing persistence: plans, subscriptions, invoices, payments, refunds,
//! webhook events and platform audit.
//!
//! Billing tables are platform-level (no tenant RLS). Every customer-facing
//! query takes the business id from the authenticated tenant; admin queries are
//! gated in the API layer.

use chrono::{DateTime, NaiveDate, Utc};
use managie_billing::{evaluate, extend_paid_through, Entitlement, PaymentEventKind, PaymentStatus, WebhookEvent};
use sqlx::{FromRow, PgConnection, PgPool, Row};
use uuid::Uuid;

/// Billing plan row.
#[derive(Debug, Clone, FromRow, serde::Serialize, serde::Deserialize)]
pub struct PlanRow {
    /// Plan id.
    pub id: String,
    /// Display name (FR/Latin).
    pub name: String,
    /// Display name (Arabic), when set.
    pub name_ar: Option<String>,
    /// Description, when set.
    pub description: Option<String>,
    /// Price including tax, in centimes (MAD).
    pub price_cents: i64,
    /// Currency code.
    pub currency: String,
    /// Billing period in months.
    pub period_months: i32,
    /// Whether the plan can be bought.
    pub active: bool,
    /// Display order.
    pub sort_order: i32,
}

/// Subscription row joined with the business flags needed for entitlements.
#[derive(Debug, Clone, FromRow, serde::Serialize)]
pub struct SubscriptionRow {
    /// Business id.
    pub business_id: Uuid,
    /// Current plan id.
    pub plan_id: String,
    /// Last paid day (inclusive).
    pub paid_through: Option<NaiveDate>,
    /// Trial start date.
    pub trial_started_on: NaiveDate,
    /// Last trial day (inclusive).
    pub trial_ends: Option<NaiveDate>,
    /// Internal note.
    pub note: Option<String>,
    /// Last update time.
    pub updated_at: DateTime<Utc>,
    /// Demo tenant flag.
    pub is_demo: bool,
    /// Business name.
    pub business_name: String,
    /// Business email.
    pub business_email: Option<String>,
    /// Business phone.
    pub business_phone: Option<String>,
}

/// Billing invoice row.
#[derive(Debug, Clone, FromRow, serde::Serialize)]
pub struct InvoiceRow {
    /// Invoice id.
    pub id: Uuid,
    /// Business id.
    pub business_id: Uuid,
    /// Gapless invoice number (`MG-YYYY-NNNNNN`).
    pub number: String,
    /// Issue time.
    pub issued_at: DateTime<Utc>,
    /// Plan id.
    pub plan_id: String,
    /// Plan name at issue time.
    pub plan_name: String,
    /// Billed period in months.
    pub period_months: i32,
    /// Amount before tax, in centimes.
    pub price_ht: i64,
    /// TVA rate in basis points.
    pub tva_bp: i32,
    /// Tax amount, in centimes.
    pub price_tva: i64,
    /// Amount including tax, in centimes.
    pub price_ttc: i64,
    /// Currency code.
    pub currency: String,
    /// Seller legal identity snapshot.
    pub seller: serde_json::Value,
    /// Buyer legal identity snapshot.
    pub buyer: serde_json::Value,
    /// Invoice status: issued, paid or void.
    pub status: String,
}

/// Billing payment row.
#[derive(Debug, Clone, FromRow, serde::Serialize)]
pub struct PaymentRow {
    /// Payment id.
    pub id: Uuid,
    /// Business id.
    pub business_id: Uuid,
    /// Related invoice id.
    pub invoice_id: Uuid,
    /// Our payment reference (`MG-YYYY-NNNNNN`).
    pub reference: String,
    /// Provider id.
    pub provider: String,
    /// Payment method: transfer, cash_agency or card.
    pub method: String,
    /// Amount in centimes.
    pub amount: i64,
    /// Currency code.
    pub currency: String,
    /// Payment status.
    pub status: String,
    /// Provider-side reference, when any.
    pub provider_ref: Option<String>,
    /// Idempotency key, when supplied.
    pub idempotency_key: Option<String>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Last update time.
    pub updated_at: DateTime<Utc>,
    /// Admin who confirmed a manual payment.
    pub confirmed_by: Option<Uuid>,
    /// Confirmation time.
    pub confirmed_at: Option<DateTime<Utc>>,
}

/// Refund row.
#[derive(Debug, Clone, FromRow, serde::Serialize)]
pub struct RefundRow {
    /// Refund id.
    pub id: Uuid,
    /// Payment id.
    pub payment_id: Uuid,
    /// Business id.
    pub business_id: Uuid,
    /// Refund amount in centimes.
    pub amount: i64,
    /// Reason text.
    pub reason: Option<String>,
    /// Admin who recorded the refund.
    pub created_by: Option<Uuid>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
}

/// Input to insert an invoice (totals computed by the caller).
#[derive(Debug, Clone)]
pub struct NewInvoice {
    /// Business id.
    pub business_id: Uuid,
    /// Calendar year (Casablanca) used for the gapless series.
    pub year: i32,
    /// Plan id.
    pub plan_id: String,
    /// Plan name snapshot.
    pub plan_name: String,
    /// Billed period in months.
    pub period_months: i32,
    /// Amount before tax in centimes.
    pub price_ht: i64,
    /// TVA rate in basis points.
    pub tva_bp: i32,
    /// Tax amount in centimes.
    pub price_tva: i64,
    /// Amount including tax in centimes.
    pub price_ttc: i64,
    /// Currency.
    pub currency: String,
    /// Seller legal identity snapshot.
    pub seller: serde_json::Value,
    /// Buyer legal identity snapshot.
    pub buyer: serde_json::Value,
}

/// Input to insert a payment.
#[derive(Debug, Clone)]
pub struct NewPayment {
    /// Business id.
    pub business_id: Uuid,
    /// Related invoice id.
    pub invoice_id: Uuid,
    /// Provider id.
    pub provider: String,
    /// Method: transfer, cash_agency or card.
    pub method: String,
    /// Amount in centimes.
    pub amount: i64,
    /// Currency.
    pub currency: String,
    /// Optional idempotency key.
    pub idempotency_key: Option<String>,
}

const SUBSCRIPTION_BY_ID: &str = "SELECT s.business_id, s.plan_id, s.paid_through, s.trial_started_on, s.trial_ends, s.note, s.updated_at,
        b.is_demo, b.name AS business_name, b.email AS business_email, b.phone AS business_phone
 FROM billing_subscriptions s JOIN businesses b ON b.id = s.business_id WHERE s.business_id = $1";

const SUBSCRIPTION_ALL: &str = "SELECT s.business_id, s.plan_id, s.paid_through, s.trial_started_on, s.trial_ends, s.note, s.updated_at,
        b.is_demo, b.name AS business_name, b.email AS business_email, b.phone AS business_phone
 FROM billing_subscriptions s JOIN businesses b ON b.id = s.business_id ORDER BY s.updated_at DESC";

/// Ensure a subscription row exists for a business (lazy trial start) and return it.
pub async fn ensure_subscription(
    pool: &PgPool,
    business_id: Uuid,
    today: NaiveDate,
    trial_days: i64,
) -> Result<SubscriptionRow, sqlx::Error> {
    let trial_ends = today + chrono::Duration::days(trial_days.max(0));
    sqlx::query(
        "INSERT INTO billing_subscriptions (business_id, trial_started_on, trial_ends)
         SELECT $1, $2, CASE WHEN is_demo THEN NULL ELSE $3 END FROM businesses WHERE id = $1
         ON CONFLICT (business_id) DO NOTHING",
    )
    .bind(business_id)
    .bind(today)
    .bind(trial_ends)
    .execute(pool)
    .await?;
    sqlx::query_as::<_, SubscriptionRow>(SUBSCRIPTION_BY_ID)
        .bind(business_id)
        .fetch_one(pool)
        .await
}

/// Get a subscription row if it exists.
pub async fn get_subscription(pool: &PgPool, business_id: Uuid) -> Result<Option<SubscriptionRow>, sqlx::Error> {
    sqlx::query_as::<_, SubscriptionRow>(SUBSCRIPTION_BY_ID)
        .bind(business_id)
        .fetch_optional(pool)
        .await
}

/// Compute the entitlement for a business, creating its trial row on first access.
pub async fn entitlement(
    pool: &PgPool,
    business_id: Uuid,
    today: NaiveDate,
    trial_days: i64,
    grace_days: i64,
) -> Result<Entitlement, sqlx::Error> {
    let sub = ensure_subscription(pool, business_id, today, trial_days).await?;
    Ok(evaluate(today, sub.is_demo, sub.paid_through, sub.trial_ends, grace_days))
}

/// Entitlement status check by business id, for the write-guard middleware.
/// Returns `None` when the business has no subscription row yet (treated as writable).
pub async fn entitlement_status(
    pool: &PgPool,
    business_id: Uuid,
    today: NaiveDate,
    trial_days: i64,
    grace_days: i64,
) -> Result<Option<Entitlement>, sqlx::Error> {
    let sub = ensure_subscription(pool, business_id, today, trial_days).await?;
    Ok(Some(evaluate(today, sub.is_demo, sub.paid_through, sub.trial_ends, grace_days)))
}

/// Admin payment row joined with the business name.
#[derive(Debug, Clone, FromRow, serde::Serialize, utoipa::ToSchema)]
pub struct AdminPaymentRow {
    /// Payment id.
    pub id: Uuid,
    /// Business id.
    pub business_id: Uuid,
    /// Business name.
    pub business_name: String,
    /// Invoice id.
    pub invoice_id: Uuid,
    /// Invoice number.
    pub invoice_number: String,
    /// Payment reference.
    pub reference: String,
    /// Provider id.
    pub provider: String,
    /// Method.
    pub method: String,
    /// Amount in centimes.
    pub amount: i64,
    /// Currency.
    pub currency: String,
    /// Payment status.
    pub status: String,
    /// Provider reference.
    pub provider_ref: Option<String>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Confirmation time.
    pub confirmed_at: Option<DateTime<Utc>>,
}

/// List payments for the platform admin, joined with business name and invoice number.
pub async fn list_admin_payments(
    pool: &PgPool,
    status: Option<&str>,
    limit: i64,
) -> Result<Vec<AdminPaymentRow>, sqlx::Error> {
    match status {
        Some(status) => {
            sqlx::query_as::<_, AdminPaymentRow>(
                "SELECT p.id, p.business_id, b.name AS business_name, p.invoice_id, i.number AS invoice_number,
                        p.reference, p.provider, p.method, p.amount, p.currency, p.status, p.provider_ref,
                        p.created_at, p.confirmed_at
                 FROM billing_payments p
                 JOIN businesses b ON b.id = p.business_id
                 JOIN billing_invoices i ON i.id = p.invoice_id
                 WHERE p.status = $1 ORDER BY p.created_at DESC LIMIT $2",
            )
            .bind(status)
            .bind(limit.clamp(1, 500))
            .fetch_all(pool)
            .await
        }
        None => {
            sqlx::query_as::<_, AdminPaymentRow>(
                "SELECT p.id, p.business_id, b.name AS business_name, p.invoice_id, i.number AS invoice_number,
                        p.reference, p.provider, p.method, p.amount, p.currency, p.status, p.provider_ref,
                        p.created_at, p.confirmed_at
                 FROM billing_payments p
                 JOIN businesses b ON b.id = p.business_id
                 JOIN billing_invoices i ON i.id = p.invoice_id
                 ORDER BY p.created_at DESC LIMIT $1",
            )
            .bind(limit.clamp(1, 500))
            .fetch_all(pool)
            .await
        }
    }
}

/// List plans ordered for display.
pub async fn list_plans(pool: &PgPool, only_active: bool) -> Result<Vec<PlanRow>, sqlx::Error> {
    let sql = if only_active {
        "SELECT id, name, name_ar, description, price_cents, currency, period_months, active, sort_order
         FROM billing_plans WHERE active = true ORDER BY sort_order, price_cents"
    } else {
        "SELECT id, name, name_ar, description, price_cents, currency, period_months, active, sort_order
         FROM billing_plans ORDER BY sort_order, price_cents"
    };
    sqlx::query_as::<_, PlanRow>(sql).fetch_all(pool).await
}

/// Get one plan.
pub async fn get_plan(pool: &PgPool, id: &str) -> Result<Option<PlanRow>, sqlx::Error> {
    sqlx::query_as::<_, PlanRow>(
        "SELECT id, name, name_ar, description, price_cents, currency, period_months, active, sort_order
         FROM billing_plans WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Update a plan (price, names, period, active flag).
pub async fn update_plan(
    pool: &PgPool,
    id: &str,
    name: &str,
    name_ar: Option<&str>,
    description: Option<&str>,
    price_cents: i64,
    period_months: i32,
    active: bool,
) -> Result<Option<PlanRow>, sqlx::Error> {
    sqlx::query(
        "UPDATE billing_plans SET name = $2, name_ar = $3, description = $4, price_cents = $5,
             period_months = $6, active = $7, updated_at = now() WHERE id = $1",
    )
    .bind(id)
    .bind(name)
    .bind(name_ar)
    .bind(description)
    .bind(price_cents)
    .bind(period_months)
    .bind(active)
    .execute(pool)
    .await?;
    get_plan(pool, id).await
}

/// Append a platform audit row.
pub async fn audit(
    pool: &PgPool,
    actor_user_id: Option<Uuid>,
    business_id: Option<Uuid>,
    action: &str,
    payload: &serde_json::Value,
) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO billing_audit (actor_user_id, business_id, action, payload) VALUES ($1, $2, $3, $4)")
        .bind(actor_user_id)
        .bind(business_id)
        .bind(action)
        .bind(payload)
        .execute(pool)
        .await?;
    Ok(())
}

fn year_prefix(year: i32) -> String {
    format!("MG-{year}-")
}

/// Create an invoice with a gapless per-year number (`MG-YYYY-NNNNNN`).
/// The caller supplies totals computed by `managie_billing`.
pub async fn create_invoice(pool: &PgPool, input: &NewInvoice) -> Result<InvoiceRow, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let number = next_invoice_seq(&mut tx, input.year).await?;
    let number = format!("{}{:06}", year_prefix(input.year), number);
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO billing_invoices (id, business_id, number, plan_id, plan_name, period_months,
             price_ht, tva_bp, price_tva, price_ttc, currency, seller, buyer)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
    )
    .bind(id)
    .bind(input.business_id)
    .bind(&number)
    .bind(&input.plan_id)
    .bind(&input.plan_name)
    .bind(input.period_months)
    .bind(input.price_ht)
    .bind(input.tva_bp)
    .bind(input.price_tva)
    .bind(input.price_ttc)
    .bind(&input.currency)
    .bind(&input.seller)
    .bind(&input.buyer)
    .execute(&mut *tx)
    .await?;
    let row = sqlx::query_as::<_, InvoiceRow>(
        "SELECT id, business_id, number, issued_at, plan_id, plan_name, period_months, price_ht, tva_bp,
                price_tva, price_ttc, currency, seller, buyer, status
         FROM billing_invoices WHERE id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(row)
}

async fn next_invoice_seq(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>, year: i32) -> Result<i64, sqlx::Error> {
    sqlx::query("INSERT INTO billing_counters (year, last_number) VALUES ($1, 0) ON CONFLICT (year) DO NOTHING")
        .bind(year)
        .execute(&mut **tx)
        .await?;
    sqlx::query_scalar::<_, i64>("UPDATE billing_counters SET last_number = last_number + 1 WHERE year = $1 RETURNING last_number")
        .bind(year)
        .fetch_one(&mut **tx)
        .await
}

async fn next_payment_seq(tx: &mut sqlx::Transaction<'_, sqlx::Postgres>, year: i32) -> Result<i64, sqlx::Error> {
    sqlx::query("INSERT INTO billing_payment_counters (year, last_number) VALUES ($1, 0) ON CONFLICT (year) DO NOTHING")
        .bind(year)
        .execute(&mut **tx)
        .await?;
    sqlx::query_scalar::<_, i64>("UPDATE billing_payment_counters SET last_number = last_number + 1 WHERE year = $1 RETURNING last_number")
        .bind(year)
        .fetch_one(&mut **tx)
        .await
}

/// List a business's invoices, newest first.
pub async fn list_invoices(pool: &PgPool, business_id: Uuid) -> Result<Vec<InvoiceRow>, sqlx::Error> {
    sqlx::query_as::<_, InvoiceRow>(
        "SELECT id, business_id, number, issued_at, plan_id, plan_name, period_months, price_ht, tva_bp,
                price_tva, price_ttc, currency, seller, buyer, status
         FROM billing_invoices WHERE business_id = $1 ORDER BY issued_at DESC",
    )
    .bind(business_id)
    .fetch_all(pool)
    .await
}

/// Get an invoice for a business.
pub async fn get_invoice(pool: &PgPool, business_id: Uuid, id: Uuid) -> Result<Option<InvoiceRow>, sqlx::Error> {
    sqlx::query_as::<_, InvoiceRow>(
        "SELECT id, business_id, number, issued_at, plan_id, plan_name, period_months, price_ht, tva_bp,
                price_tva, price_ttc, currency, seller, buyer, status
         FROM billing_invoices WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Find an existing payment by idempotency key for a business.
pub async fn find_payment_by_idempotency(
    pool: &PgPool,
    business_id: Uuid,
    key: &str,
) -> Result<Option<PaymentRow>, sqlx::Error> {
    sqlx::query_as::<_, PaymentRow>(
        "SELECT * FROM billing_payments WHERE business_id = $1 AND idempotency_key = $2",
    )
    .bind(business_id)
    .bind(key)
    .fetch_optional(pool)
    .await
}

/// Insert a pending payment with a unique reference (`MG-YYYY-NNNNNN`).
pub async fn create_payment(
    pool: &PgPool,
    input: &NewPayment,
    year: i32,
) -> Result<PaymentRow, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let seq = next_payment_seq(&mut tx, year).await?;
    let reference = format!("{}{:06}", year_prefix(year), seq);
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO billing_payments (id, business_id, invoice_id, reference, provider, method, amount, currency, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    )
    .bind(id)
    .bind(input.business_id)
    .bind(input.invoice_id)
    .bind(&reference)
    .bind(&input.provider)
    .bind(&input.method)
    .bind(input.amount)
    .bind(&input.currency)
    .bind(&input.idempotency_key)
    .execute(&mut *tx)
    .await?;
    let row = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(row)
}

/// Update the stored provider reference / provider for a payment.
pub async fn set_payment_provider_ref(
    pool: &PgPool,
    payment_id: Uuid,
    provider_ref: Option<&str>,
) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE billing_payments SET provider_ref = COALESCE($2, provider_ref), updated_at = now() WHERE id = $1")
        .bind(payment_id)
        .bind(provider_ref)
        .execute(pool)
        .await?;
    Ok(())
}

/// List payments for a business, newest first.
pub async fn list_payments(pool: &PgPool, business_id: Uuid) -> Result<Vec<PaymentRow>, sqlx::Error> {
    sqlx::query_as::<_, PaymentRow>(
        "SELECT * FROM billing_payments WHERE business_id = $1 ORDER BY created_at DESC",
    )
    .bind(business_id)
    .fetch_all(pool)
    .await
}

/// List all payments (admin), optionally filtered by status, newest first.
pub async fn list_all_payments(
    pool: &PgPool,
    status: Option<&str>,
    limit: i64,
) -> Result<Vec<PaymentRow>, sqlx::Error> {
    match status {
        Some(status) => {
            sqlx::query_as::<_, PaymentRow>(
                "SELECT * FROM billing_payments WHERE status = $1 ORDER BY created_at DESC LIMIT $2",
            )
            .bind(status)
            .bind(limit.clamp(1, 500))
            .fetch_all(pool)
            .await
        }
        None => {
            sqlx::query_as::<_, PaymentRow>(
                "SELECT * FROM billing_payments ORDER BY created_at DESC LIMIT $1",
            )
            .bind(limit.clamp(1, 500))
            .fetch_all(pool)
            .await
        }
    }
}

/// Get a payment by id.
pub async fn get_payment(pool: &PgPool, id: Uuid) -> Result<Option<PaymentRow>, sqlx::Error> {
    sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await
}

/// Get a payment by our reference.
pub async fn get_payment_by_reference(pool: &PgPool, reference: &str) -> Result<Option<PaymentRow>, sqlx::Error> {
    sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE reference = $1")
        .bind(reference)
        .fetch_optional(pool)
        .await
}

/// Confirm a payment (manual confirmation or verified provider success).
///
/// Idempotent: confirming an already succeeded payment changes nothing and returns
/// the payment with `applied = false`. Inside one transaction: lock payment,
/// mark succeeded, mark invoice paid, extend the subscription's paid-through date.
pub async fn confirm_payment(
    pool: &PgPool,
    payment_id: Uuid,
    provider_ref: Option<&str>,
    confirmed_by: Option<Uuid>,
    today: NaiveDate,
) -> Result<(PaymentRow, bool), sqlx::Error> {
    let mut tx = pool.begin().await?;
    let row = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1 FOR UPDATE")
        .bind(payment_id)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(payment) = row else {
        return Err(sqlx::Error::RowNotFound);
    };
    if payment.status == PaymentStatus::Succeeded.as_str() {
        tx.commit().await?;
        return Ok((payment, false));
    }
    if matches!(payment.status.as_str(), "failed" | "cancelled" | "refunded" | "partially_refunded") {
        return Ok((payment, false));
    }
    sqlx::query(
        "UPDATE billing_payments SET status = 'succeeded', provider_ref = COALESCE($2, provider_ref),
             confirmed_by = COALESCE($3, confirmed_by), confirmed_at = now(), updated_at = now()
         WHERE id = $1",
    )
    .bind(payment_id)
    .bind(provider_ref)
    .bind(confirmed_by)
    .execute(&mut *tx)
    .await?;

    let invoice = sqlx::query_as::<_, InvoiceRow>(
        "SELECT id, business_id, number, issued_at, plan_id, plan_name, period_months, price_ht, tva_bp,
                price_tva, price_ttc, currency, seller, buyer, status
         FROM billing_invoices WHERE id = $1",
    )
    .bind(payment.invoice_id)
    .fetch_one(&mut *tx)
    .await?;
    if invoice.status == "issued" {
        sqlx::query("UPDATE billing_invoices SET status = 'paid' WHERE id = $1")
            .bind(invoice.id)
            .execute(&mut *tx)
            .await?;
    }
    // Extend the subscription from the invoice's plan and period.
    ensure_subscription_tx(&mut tx, payment.business_id, today).await?;
    let current: Option<NaiveDate> = sqlx::query_scalar(
        "SELECT paid_through FROM billing_subscriptions WHERE business_id = $1 FOR UPDATE",
    )
    .bind(payment.business_id)
    .fetch_one(&mut *tx)
    .await?;
    let new_through = extend_paid_through(current, today, invoice.period_months.max(1) as u32);
    sqlx::query(
        "UPDATE billing_subscriptions SET paid_through = $2, plan_id = $3, updated_at = now() WHERE business_id = $1",
    )
    .bind(payment.business_id)
    .bind(new_through)
    .bind(&invoice.plan_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO billing_audit (actor_user_id, business_id, action, payload) VALUES ($1, $2, 'payment.confirmed', $3)",
    )
    .bind(confirmed_by)
    .bind(payment.business_id)
    .bind(serde_json::json!({
        "payment_id": payment.id,
        "reference": payment.reference,
        "invoice_number": invoice.number,
        "amount": payment.amount,
        "plan_id": invoice.plan_id,
        "paid_through": new_through,
    }))
    .execute(&mut *tx)
    .await?;
    let updated = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1")
        .bind(payment_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok((updated, true))
}

async fn ensure_subscription_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    business_id: Uuid,
    today: NaiveDate,
) -> Result<(), sqlx::Error> {
    // Rows created here (payment or admin adjustment) have no trial: only paid_through governs.
    sqlx::query(
        "INSERT INTO billing_subscriptions (business_id, trial_started_on, trial_ends)
         SELECT $1, $2, NULL FROM businesses WHERE id = $1
         ON CONFLICT (business_id) DO NOTHING",
    )
    .bind(business_id)
    .bind(today)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

/// Record a failed or cancelled payment (only pending payments change).
pub async fn mark_payment_failed(
    pool: &PgPool,
    payment_id: Uuid,
    status: PaymentStatus,
    provider_ref: Option<&str>,
) -> Result<(PaymentRow, bool), sqlx::Error> {
    let mut tx = pool.begin().await?;
    let row = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1 FOR UPDATE")
        .bind(payment_id)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(payment) = row else {
        return Err(sqlx::Error::RowNotFound);
    };
    if payment.status != PaymentStatus::Pending.as_str() {
        tx.commit().await?;
        return Ok((payment, false));
    }
    sqlx::query(
        "UPDATE billing_payments SET status = $2, provider_ref = COALESCE($3, provider_ref), updated_at = now() WHERE id = $1",
    )
    .bind(payment_id)
    .bind(status.as_str())
    .bind(provider_ref)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO billing_audit (business_id, action, payload) VALUES ($1, $2, $3)",
    )
    .bind(payment.business_id)
    .bind(format!("payment.{}", status.as_str()))
    .bind(serde_json::json!({ "payment_id": payment.id, "reference": payment.reference }))
    .execute(&mut *tx)
    .await?;
    let updated = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1")
        .bind(payment_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok((updated, true))
}

/// Total refunded amount for a payment.
pub async fn refunded_total(pool: &PgPool, payment_id: Uuid) -> Result<i64, sqlx::Error> {
    let total: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(amount), 0)::bigint FROM billing_refunds WHERE payment_id = $1",
    )
    .bind(payment_id)
    .fetch_one(pool)
    .await?;
    Ok(total)
}

/// Record a refund. Returns `Ok(None)` when the amount exceeds the refundable balance.
pub async fn create_refund(
    pool: &PgPool,
    payment_id: Uuid,
    amount: i64,
    reason: Option<&str>,
    created_by: Option<Uuid>,
) -> Result<Option<(RefundRow, PaymentRow)>, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let row = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1 FOR UPDATE")
        .bind(payment_id)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(payment) = row else {
        return Err(sqlx::Error::RowNotFound);
    };
    if !matches!(payment.status.as_str(), "succeeded" | "partially_refunded") {
        return Ok(None);
    }
    let already: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(amount), 0)::bigint FROM billing_refunds WHERE payment_id = $1",
    )
    .bind(payment_id)
    .fetch_one(&mut *tx)
    .await?;
    if amount <= 0 || already + amount > payment.amount {
        return Ok(None);
    }
    let refund_id = Uuid::now_v7();
    sqlx::query("INSERT INTO billing_refunds (id, payment_id, business_id, amount, reason, created_by) VALUES ($1,$2,$3,$4,$5,$6)")
        .bind(refund_id)
        .bind(payment_id)
        .bind(payment.business_id)
        .bind(amount)
        .bind(reason)
        .bind(created_by)
        .execute(&mut *tx)
        .await?;
    let new_status = if already + amount == payment.amount { "refunded" } else { "partially_refunded" };
    sqlx::query("UPDATE billing_payments SET status = $2, updated_at = now() WHERE id = $1")
        .bind(payment_id)
        .bind(new_status)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO billing_audit (actor_user_id, business_id, action, payload) VALUES ($1,$2,'payment.refunded',$3)")
        .bind(created_by)
        .bind(payment.business_id)
        .bind(serde_json::json!({ "payment_id": payment_id, "amount": amount, "reason": reason, "status": new_status }))
        .execute(&mut *tx)
        .await?;
    let refund = sqlx::query_as::<_, RefundRow>("SELECT * FROM billing_refunds WHERE id = $1")
        .bind(refund_id)
        .fetch_one(&mut *tx)
        .await?;
    let updated = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE id = $1")
        .bind(payment_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Some((refund, updated)))
}

/// List refunds for a business.
pub async fn list_refunds(pool: &PgPool, business_id: Uuid) -> Result<Vec<RefundRow>, sqlx::Error> {
    sqlx::query_as::<_, RefundRow>("SELECT * FROM billing_refunds WHERE business_id = $1 ORDER BY created_at DESC")
        .bind(business_id)
        .fetch_all(pool)
        .await
}

/// Outcome of processing a webhook event.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WebhookOutcome {
    /// Payment confirmed and subscription extended.
    Applied,
    /// Same event id already processed.
    Duplicate,
    /// Payment status or refund recorded.
    Recorded,
    /// Unknown payment reference.
    UnknownReference,
    /// Event amount does not match the payment.
    AmountMismatch,
    /// Event is older than the last update (out-of-order).
    Stale,
    /// Payment is already in a final state (for example failed after succeeded).
    Ignored,
}

impl WebhookOutcome {
    /// Stable wire text.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Applied => "applied",
            Self::Duplicate => "duplicate",
            Self::Recorded => "recorded",
            Self::UnknownReference => "unknown_reference",
            Self::AmountMismatch => "amount_mismatch",
            Self::Stale => "stale",
            Self::Ignored => "ignored",
        }
    }
}

/// Verify, deduplicate and apply a signed provider webhook event.
///
/// Idempotency: `(provider, event_id)` is unique; duplicates return `Duplicate`
/// with no side effect. Out-of-order: an event older than the payment's last
/// update or targeting a payment already succeeded/failed is ignored.
pub async fn apply_webhook_event(
    pool: &PgPool,
    provider: &str,
    event: &WebhookEvent,
    event_type: &str,
    raw_payload: &serde_json::Value,
    today: NaiveDate,
) -> Result<WebhookOutcome, sqlx::Error> {
    let mut tx = pool.begin().await?;
    // Claim the event id first. If it already exists, roll back and report duplicate.
    let claimed = sqlx::query(
        "INSERT INTO billing_webhook_events (provider, event_id, event_type, payment_reference, outcome, payload)
         VALUES ($1,$2,$3,$4,'processing',$5)
         ON CONFLICT (provider, event_id) DO NOTHING",
    )
    .bind(provider)
    .bind(&event.event_id)
    .bind(event_type)
    .bind(&event.payment_reference)
    .bind(raw_payload)
    .execute(&mut *tx)
    .await?;
    if claimed.rows_affected() == 0 {
        tx.rollback().await?;
        return Ok(WebhookOutcome::Duplicate);
    }
    let payment = sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE reference = $1 FOR UPDATE")
        .bind(&event.payment_reference)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(payment) = payment else {
        finalize_event(&mut tx, provider, &event.event_id, WebhookOutcome::UnknownReference).await?;
        tx.commit().await?;
        return Ok(WebhookOutcome::UnknownReference);
    };
    let outcome = match event.kind {
        PaymentEventKind::Succeeded | PaymentEventKind::Failed | PaymentEventKind::Cancelled => {
            if event.occurred_at > 0 && event.occurred_at < payment.updated_at.timestamp() {
                WebhookOutcome::Stale
            } else if event.kind == PaymentEventKind::Succeeded {
                if event.amount_cents != payment.amount {
                    WebhookOutcome::AmountMismatch
                } else if payment.status == PaymentStatus::Pending.as_str() {
                    confirm_payment_tx(&mut tx, &payment, today).await?;
                    WebhookOutcome::Applied
                } else if payment.status == PaymentStatus::Succeeded.as_str() {
                    WebhookOutcome::Ignored
                } else {
                    WebhookOutcome::Ignored
                }
            } else if payment.status == PaymentStatus::Pending.as_str() {
                let new_status = if event.kind == PaymentEventKind::Failed {
                    PaymentStatus::Failed
                } else {
                    PaymentStatus::Cancelled
                };
                sqlx::query("UPDATE billing_payments SET status = $2, updated_at = now() WHERE id = $1")
                    .bind(payment.id)
                    .bind(new_status.as_str())
                    .execute(&mut *tx)
                    .await?;
                WebhookOutcome::Recorded
            } else {
                WebhookOutcome::Ignored
            }
        }
        PaymentEventKind::Refunded => {
            if !matches!(payment.status.as_str(), "succeeded" | "partially_refunded") {
                WebhookOutcome::Ignored
            } else {
                let already: i64 = sqlx::query_scalar(
                    "SELECT COALESCE(SUM(amount), 0)::bigint FROM billing_refunds WHERE payment_id = $1",
                )
                .bind(payment.id)
                .fetch_one(&mut *tx)
                .await?;
                if event.amount_cents <= 0 || already + event.amount_cents > payment.amount {
                    WebhookOutcome::AmountMismatch
                } else {
                    let new_status = if already + event.amount_cents == payment.amount { "refunded" } else { "partially_refunded" };
                    sqlx::query("INSERT INTO billing_refunds (id, payment_id, business_id, amount, reason) VALUES ($1,$2,$3,$4,'webhook refund')")
                        .bind(Uuid::now_v7())
                        .bind(payment.id)
                        .bind(payment.business_id)
                        .bind(event.amount_cents)
                        .execute(&mut *tx)
                        .await?;
                    sqlx::query("UPDATE billing_payments SET status = $2, updated_at = now() WHERE id = $1")
                        .bind(payment.id)
                        .bind(new_status)
                        .execute(&mut *tx)
                        .await?;
                    WebhookOutcome::Recorded
                }
            }
        }
    };
    finalize_event(&mut tx, provider, &event.event_id, outcome).await?;
    tx.commit().await?;
    Ok(outcome)
}

async fn finalize_event(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    provider: &str,
    event_id: &str,
    outcome: WebhookOutcome,
) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE billing_webhook_events SET outcome = $3 WHERE provider = $1 AND event_id = $2")
        .bind(provider)
        .bind(event_id)
        .bind(outcome.as_str())
        .execute(&mut **tx)
        .await?;
    Ok(())
}

/// Confirm a payment inside an existing transaction (used by webhook processing).
async fn confirm_payment_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    payment: &PaymentRow,
    today: NaiveDate,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE billing_payments SET status = 'succeeded', confirmed_at = now(), updated_at = now() WHERE id = $1",
    )
    .bind(payment.id)
    .execute(&mut **tx)
    .await?;
    let invoice = sqlx::query_as::<_, InvoiceRow>(
        "SELECT id, business_id, number, issued_at, plan_id, plan_name, period_months, price_ht, tva_bp,
                price_tva, price_ttc, currency, seller, buyer, status
         FROM billing_invoices WHERE id = $1",
    )
    .bind(payment.invoice_id)
    .fetch_one(&mut **tx)
    .await?;
    if invoice.status == "issued" {
        sqlx::query("UPDATE billing_invoices SET status = 'paid' WHERE id = $1")
            .bind(invoice.id)
            .execute(&mut **tx)
            .await?;
    }
    ensure_subscription_tx(tx, payment.business_id, today).await?;
    let current: Option<NaiveDate> = sqlx::query_scalar(
        "SELECT paid_through FROM billing_subscriptions WHERE business_id = $1 FOR UPDATE",
    )
    .bind(payment.business_id)
    .fetch_one(&mut **tx)
    .await?;
    let new_through = extend_paid_through(current, today, invoice.period_months.max(1) as u32);
    sqlx::query(
        "UPDATE billing_subscriptions SET paid_through = $2, plan_id = $3, updated_at = now() WHERE business_id = $1",
    )
    .bind(payment.business_id)
    .bind(new_through)
    .bind(&invoice.plan_id)
    .execute(&mut **tx)
    .await?;
    sqlx::query(
        "INSERT INTO billing_audit (business_id, action, payload) VALUES ($1, 'payment.confirmed', $2)",
    )
    .bind(payment.business_id)
    .bind(serde_json::json!({
        "payment_id": payment.id,
        "reference": payment.reference,
        "invoice_number": invoice.number,
        "amount": payment.amount,
        "plan_id": invoice.plan_id,
        "paid_through": new_through,
        "source": "webhook",
    }))
    .execute(&mut **tx)
    .await?;
    Ok(())
}

/// Manually adjust a subscription (plan and/or paid-through date), audited.
pub async fn adjust_subscription(
    pool: &PgPool,
    business_id: Uuid,
    plan_id: Option<&str>,
    paid_through: Option<NaiveDate>,
    clear_paid_through: bool,
    note: Option<&str>,
    actor_user_id: Option<Uuid>,
    today: NaiveDate,
) -> Result<SubscriptionRow, sqlx::Error> {
    let mut tx = pool.begin().await?;
    ensure_subscription_tx(&mut tx, business_id, today).await?;
    let current = sqlx::query_as::<_, SubscriptionRow>(SUBSCRIPTION_BY_ID)
        .bind(business_id)
        .fetch_one(&mut *tx)
        .await?;
    let new_plan = plan_id.unwrap_or(&current.plan_id);
    let new_paid = if clear_paid_through {
        None
    } else {
        paid_through.or(current.paid_through)
    };
    sqlx::query(
        "UPDATE billing_subscriptions SET plan_id = $2, paid_through = $3, note = COALESCE($4, note), updated_at = now() WHERE business_id = $1",
    )
    .bind(business_id)
    .bind(new_plan)
    .bind(new_paid)
    .bind(note)
    .execute(&mut *tx)
    .await?;
    sqlx::query("INSERT INTO billing_audit (actor_user_id, business_id, action, payload) VALUES ($1,$2,'subscription.adjusted',$3)")
        .bind(actor_user_id)
        .bind(business_id)
        .bind(serde_json::json!({
            "plan_id": new_plan,
            "paid_through": new_paid,
            "previous_paid_through": current.paid_through,
            "note": note,
        }))
        .execute(&mut *tx)
        .await?;
    let updated = sqlx::query_as::<_, SubscriptionRow>(SUBSCRIPTION_BY_ID)
        .bind(business_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(updated)
}

/// Monthly revenue summary (gross confirmed payments minus refunds), Casablanca months.
#[derive(Debug, Clone, FromRow, serde::Serialize, utoipa::ToSchema)]
pub struct MonthlyRevenue {
    /// Month (`YYYY-MM`).
    pub month: String,
    /// Confirmed payments in centimes.
    pub gross: i64,
    /// Refunds in centimes.
    pub refunds: i64,
    /// Net revenue in centimes.
    pub net: i64,
    /// Number of confirmed payments.
    pub payments: i64,
}

/// Revenue by month (newest first).
pub async fn revenue_by_month(pool: &PgPool) -> Result<Vec<MonthlyRevenue>, sqlx::Error> {
    sqlx::query_as::<_, MonthlyRevenue>(
        "WITH p AS (
           SELECT to_char(date_trunc('month', confirmed_at AT TIME ZONE 'Africa/Casablanca'), 'YYYY-MM') AS month,
                  COALESCE(SUM(amount), 0)::bigint AS gross, COUNT(*)::bigint AS payments
           FROM billing_payments
           WHERE confirmed_at IS NOT NULL AND status IN ('succeeded','partially_refunded','refunded')
           GROUP BY 1
         ), r AS (
           SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'Africa/Casablanca'), 'YYYY-MM') AS month,
                  COALESCE(SUM(amount), 0)::bigint AS refunds
           FROM billing_refunds GROUP BY 1
         )
         SELECT p.month, p.gross, COALESCE(r.refunds, 0)::bigint AS refunds, (p.gross - COALESCE(r.refunds, 0))::bigint AS net, p.payments
         FROM p LEFT JOIN r ON r.month = p.month
         ORDER BY p.month DESC",
    )
    .fetch_all(pool)
    .await
}

/// Accountant export rows (one per confirmed payment, with invoice amounts).
#[derive(Debug, Clone, FromRow, serde::Serialize)]
pub struct AccountantRow {
    /// Invoice number.
    pub invoice_number: String,
    /// Invoice issue date (Casablanca `YYYY-MM-DD`).
    pub issued_on: String,
    /// Payment reference.
    pub reference: String,
    /// Business name.
    pub business_name: String,
    /// Plan id.
    pub plan_id: String,
    /// Payment method.
    pub method: String,
    /// Payment status.
    pub status: String,
    /// Confirmed date (`YYYY-MM-DD`), when confirmed.
    pub confirmed_on: Option<String>,
    /// Amount before tax, in centimes.
    pub price_ht: i64,
    /// TVA rate in basis points.
    pub tva_bp: i32,
    /// Tax amount, in centimes.
    pub price_tva: i64,
    /// Amount including tax, in centimes.
    pub price_ttc: i64,
}

/// Rows for the accountant CSV export.
pub async fn accountant_rows(pool: &PgPool) -> Result<Vec<AccountantRow>, sqlx::Error> {
    sqlx::query_as::<_, AccountantRow>(
        "SELECT i.number AS invoice_number,
                to_char(i.issued_at AT TIME ZONE 'Africa/Casablanca', 'YYYY-MM-DD') AS issued_on,
                p.reference, b.name AS business_name, i.plan_id, p.method, p.status,
                to_char(p.confirmed_at AT TIME ZONE 'Africa/Casablanca', 'YYYY-MM-DD') AS confirmed_on,
                i.price_ht, i.tva_bp, i.price_tva, i.price_ttc
         FROM billing_payments p
         JOIN billing_invoices i ON i.id = p.invoice_id
         JOIN businesses b ON b.id = p.business_id
         ORDER BY p.created_at DESC",
    )
    .fetch_all(pool)
    .await
}

/// List subscriptions with their dates, for admin overview and reminders.
pub async fn list_subscriptions(pool: &PgPool) -> Result<Vec<SubscriptionRow>, sqlx::Error> {
    sqlx::query_as::<_, SubscriptionRow>(SUBSCRIPTION_ALL)
        .fetch_all(pool)
        .await
}

/// Find invoices that have no confirmed payment for their exact amount (mismatch/diagnostic helper).
pub async fn payment_for_invoice(pool: &PgPool, invoice_id: Uuid) -> Result<Option<PaymentRow>, sqlx::Error> {
    sqlx::query_as::<_, PaymentRow>("SELECT * FROM billing_payments WHERE invoice_id = $1 ORDER BY created_at DESC LIMIT 1")
        .bind(invoice_id)
        .fetch_optional(pool)
        .await
}

/// Count a webhook's rows for diagnostics.
pub async fn webhook_event_count(pool: &PgPool, provider: &str) -> Result<i64, sqlx::Error> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*)::bigint FROM billing_webhook_events WHERE provider = $1")
        .bind(provider)
        .fetch_one(pool)
        .await?;
    Ok(count)
}

/// Read a single column of a payment row (helper for tests/tools).
pub async fn payment_reference_exists(pool: &PgPool, reference: &str) -> Result<bool, sqlx::Error> {
    let row = sqlx::query("SELECT 1 FROM billing_payments WHERE reference = $1").bind(reference).fetch_optional(pool).await?;
    Ok(row.is_some_and(|r| r.try_get::<i32, _>(0).is_ok()))
}

/// Helper so callers can use a connection type uniformly.
pub type Conn<'a> = &'a mut PgConnection;
