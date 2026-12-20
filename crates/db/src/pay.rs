//! Pay-by-QR ticket links, payment attempts, online ticket payments and in-app notifications.
//!
//! Money rules:
//! - A ticket's due amount is always derived server-side: `sale.total - sale.paid - SUM(ticket_payments)`.
//! - Online payments (source = `online`) are stored only in `ticket_payments`, never in
//!   `sale_payments`, so cash totals and the Z report never include them as drawer cash.
//! - Nothing becomes "paid" without a verified gateway webhook or an explicit owner confirmation.

use crate::{audit, lock_business, record_sync_change};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection, PgPool, Row};
use utoipa::ToSchema;
use uuid::Uuid;

/// Upper bound for a manual transfer proof upload (decoded bytes).
pub const MAX_PROOF_BYTES: usize = 512 * 1024;

/// SHA-256 hex hash of a pay-link token. Only this hash is stored server-side.
#[must_use]
pub fn hash_token(token: &str) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(token.as_bytes());
    let mut out = String::with_capacity(64);
    for byte in digest {
        out.push_str(&format!("{byte:02x}"));
    }
    out
}

/// Minimum randomness of a pay-link token: 22 base62 characters (~131 bits).
pub const PAY_TOKEN_LEN: usize = 22;

/// Pay link row (tenant-scoped).
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct TicketPayLink {
    /// Business id.
    pub business_id: Uuid,
    /// Link id.
    pub id: Uuid,
    /// Sale id.
    pub sale_id: Uuid,
    /// `active` or `revoked`.
    pub status: String,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Revocation time.
    pub revoked_at: Option<DateTime<Utc>>,
}

/// Pay link returned to the owner (never includes the token hash).
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PayLinkView {
    /// Link id.
    pub id: Uuid,
    /// Sale id.
    pub sale_id: Uuid,
    /// `active` or `revoked`.
    pub status: String,
    /// Amount still due when the link was read.
    pub amount_due: i64,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Revocation time.
    pub revoked_at: Option<DateTime<Utc>>,
}

/// Payment received against a sale ticket (append-only ledger).
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct TicketPayment {
    /// Business id.
    pub business_id: Uuid,
    /// Payment id.
    pub id: Uuid,
    /// Sale id.
    pub sale_id: Uuid,
    /// Amount in centimes.
    pub amount: i64,
    /// `card`, `transfer`, ...
    pub method: String,
    /// `counter` or `online`.
    pub source: String,
    /// Provider id (`manual`, `mock`, ...).
    pub provider: Option<String>,
    /// Provider transaction reference.
    pub provider_ref: Option<String>,
    /// `gateway`, `owner` or `counter`.
    pub confirmed_by: String,
    /// Gateway fee in centimes (0 when unknown).
    pub fee: i64,
    /// Net amount after fees.
    pub net: i64,
    /// Related payment attempt.
    pub attempt_id: Option<Uuid>,
    /// Payment time.
    pub at: DateTime<Utc>,
    /// Actor user id (owner confirmation).
    pub created_by: Option<Uuid>,
    /// Row creation time.
    pub created_at: DateTime<Utc>,
}

/// Payment attempt view (never includes the proof bytes).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, FromRow, ToSchema)]
pub struct PaymentAttemptView {
    /// Business id.
    pub business_id: Uuid,
    /// Attempt id.
    pub id: Uuid,
    /// Pay link id.
    pub link_id: Uuid,
    /// Sale id.
    pub sale_id: Uuid,
    /// Provider (`manual` or `mock`).
    pub provider: String,
    /// Amount in centimes.
    pub amount: i64,
    /// Status.
    pub status: String,
    /// Idempotency key.
    pub idempotency_key: Option<String>,
    /// Provider reference.
    pub provider_ref: Option<String>,
    /// Bank transfer reference declared by the customer.
    pub declared_ref: Option<String>,
    /// True when the customer uploaded a proof image.
    pub has_proof: bool,
    /// Note.
    pub note: Option<String>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Update time.
    pub updated_at: DateTime<Utc>,
    /// Paid time.
    pub paid_at: Option<DateTime<Utc>>,
}

/// In-app notification for the business owner.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Notification {
    /// Business id.
    pub business_id: Uuid,
    /// Notification id.
    pub id: Uuid,
    /// Kind (`payment.received`, `payment.declared`, `payment.refund_due`, ...).
    pub kind: String,
    /// Short title.
    pub title: String,
    /// Body text.
    pub body: String,
    /// Structured payload.
    #[schema(value_type = Object)]
    pub data: serde_json::Value,
    /// Read time.
    pub read_at: Option<DateTime<Utc>>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
}

/// Public pay page payload. Contains only what the customer needs to verify the
/// ticket and pay it: no customer identity, no phone, no purchase history.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PublicPayTicket {
    /// Store name (shown for QR-swap verification).
    pub business_name: String,
    /// Store legal ICE (shown for QR-swap verification).
    pub ice: Option<String>,
    /// Store phone.
    pub phone: Option<String>,
    /// Store RIB for manual transfers (only when configured).
    pub rib: Option<String>,
    /// Ticket reference.
    pub ticket_ref: String,
    /// Ticket date/time (UTC; the page formats Africa/Casablanca).
    pub ticket_at: DateTime<Utc>,
    /// Ticket total in centimes.
    pub total: i64,
    /// Amount already paid (at the counter or online).
    pub paid: i64,
    /// Amount still due in centimes (authoritative).
    pub amount_due: i64,
    /// Derived status: `active`, `partial`, `paid` or `cancelled`.
    pub status: String,
    /// True when a customer declaration is waiting for the owner.
    pub pending_declaration: bool,
    /// Configured provider (`manual` or `mock`).
    pub provider: String,
    /// Payment reference to put in a bank transfer motive.
    pub payment_reference: String,
    /// Payment deadline in days (informational).
    pub deadline_days: i32,
    /// Unique link id (for the page receipt state).
    pub link_id: Uuid,
}

fn validate_proof(proof: &(String, Vec<u8>)) -> Result<(), String> {
    let (mime, data) = proof;
    if data.is_empty() {
        return Err("proof file is empty".to_string());
    }
    if data.len() > MAX_PROOF_BYTES {
        return Err("proof file is too large (max 512 KB)".to_string());
    }
    let valid = match mime.as_str() {
        "image/png" => data.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]),
        "image/jpeg" => data.starts_with(&[0xFF, 0xD8, 0xFF]),
        "image/webp" => data.len() > 12 && &data[0..4] == b"RIFF" && &data[8..12] == b"WEBP",
        _ => false,
    };
    if !valid {
        return Err("proof must be a PNG, JPEG or WebP image".to_string());
    }
    Ok(())
}

/// Amount still due on a sale ticket.
pub async fn sale_due(
    conn: &mut PgConnection,
    business_id: Uuid,
    sale_id: Uuid,
) -> Result<Option<i64>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT s.total, s.paid,
                COALESCE((SELECT SUM(tp.amount) FROM ticket_payments tp
                    WHERE tp.business_id = s.business_id AND tp.sale_id = s.id), 0)::bigint AS paid_online
         FROM sales s WHERE s.business_id = $1 AND s.id = $2",
    )
    .bind(business_id)
    .bind(sale_id)
    .fetch_optional(&mut *conn)
    .await?;
    Ok(row.map(|r| {
        let total: i64 = r.get("total");
        let paid: i64 = r.get("paid");
        let paid_online: i64 = r.get("paid_online");
        (total - paid - paid_online).max(0)
    }))
}

/// Active pay link for a sale, if any.
pub async fn active_link(
    conn: &mut PgConnection,
    business_id: Uuid,
    sale_id: Uuid,
) -> Result<Option<TicketPayLink>, sqlx::Error> {
    sqlx::query_as::<_, TicketPayLink>(
        "SELECT business_id, id, sale_id, status, created_at, revoked_at
         FROM ticket_pay_links WHERE business_id = $1 AND sale_id = $2 AND status = 'active'
         ORDER BY created_at DESC LIMIT 1",
    )
    .bind(business_id)
    .bind(sale_id)
    .fetch_optional(&mut *conn)
    .await
}

/// Register a client-generated token (offline sale sync) without revoking anything.
/// Idempotent: replaying the same sale with the same token keeps one link.
pub async fn register_link_for_new_sale(
    conn: &mut PgConnection,
    business_id: Uuid,
    sale_id: Uuid,
    token_hash: &str,
) -> Result<(), sqlx::Error> {
    let existing = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM ticket_pay_links WHERE business_id = $1 AND sale_id = $2 AND token_hash = $3",
    )
    .bind(business_id)
    .bind(sale_id)
    .bind(token_hash)
    .fetch_optional(&mut *conn)
    .await?;
    if existing.is_some() {
        return Ok(());
    }
    let link_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ticket_pay_links (business_id, id, sale_id, token_hash) VALUES ($1,$2,$3,$4)",
    )
    .bind(business_id)
    .bind(link_id)
    .bind(sale_id)
    .bind(token_hash)
    .execute(&mut *conn)
    .await?;
    sqlx::query(
        "INSERT INTO pay_link_tokens (token_hash, business_id, link_id) VALUES ($1,$2,$3)
         ON CONFLICT (token_hash) DO NOTHING",
    )
    .bind(token_hash)
    .bind(business_id)
    .bind(link_id)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// Create (or regenerate) the active pay link for a sale. Revokes the previous link
/// so an old printed QR stops working immediately.
pub async fn create_link(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    sale_id: Uuid,
    token_hash: &str,
) -> Result<Result<PayLinkView, String>, sqlx::Error> {
    let _business = lock_business(conn, business_id).await?;
    let Some(due) = sale_due(conn, business_id, sale_id).await? else {
        return Ok(Err("sale not found".to_string()));
    };
    if due <= 0 {
        return Ok(Err("this ticket has nothing left to pay".to_string()));
    }
    let old: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT id, token_hash FROM ticket_pay_links
         WHERE business_id = $1 AND sale_id = $2 AND status = 'active'",
    )
    .bind(business_id)
    .bind(sale_id)
    .fetch_all(&mut *conn)
    .await?;
    for (old_id, old_hash) in &old {
        sqlx::query("UPDATE ticket_pay_links SET status = 'revoked', revoked_at = now() WHERE business_id = $1 AND id = $2")
            .bind(business_id)
            .bind(old_id)
            .execute(&mut *conn)
            .await?;
        // Keep the token hash row: the old QR must resolve to a "cancelled" page and
        // in-flight gateway payments must still reach the refund-due path.
        let _ = old_hash;
    }
    let link_id = Uuid::now_v7();
    sqlx::query("INSERT INTO ticket_pay_links (business_id, id, sale_id, token_hash) VALUES ($1,$2,$3,$4)")
        .bind(business_id)
        .bind(link_id)
        .bind(sale_id)
        .bind(token_hash)
        .execute(&mut *conn)
        .await?;
    sqlx::query("INSERT INTO pay_link_tokens (token_hash, business_id, link_id) VALUES ($1,$2,$3)")
        .bind(token_hash)
        .bind(business_id)
        .bind(link_id)
        .execute(&mut *conn)
        .await?;
    audit(
        conn,
        business_id,
        actor,
        "pay_link.created",
        "ticket_pay_link",
        Some(&link_id.to_string()),
        &serde_json::json!({"sale_id": sale_id, "regenerated": !old.is_empty()}),
    )
    .await?;
    Ok(Ok(PayLinkView { id: link_id, sale_id, status: "active".to_string(), amount_due: due, created_at: Utc::now(), revoked_at: None }))
}

/// Revoke the active pay link of a sale (old QR dies).
pub async fn revoke_link(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    sale_id: Uuid,
) -> Result<bool, sqlx::Error> {
    let old: Vec<(Uuid, String)> = sqlx::query_as(
        "SELECT id, token_hash FROM ticket_pay_links
         WHERE business_id = $1 AND sale_id = $2 AND status = 'active'",
    )
    .bind(business_id)
    .bind(sale_id)
    .fetch_all(&mut *conn)
    .await?;
    if old.is_empty() {
        return Ok(false);
    }
    for (old_id, old_hash) in &old {
        sqlx::query("UPDATE ticket_pay_links SET status = 'revoked', revoked_at = now() WHERE business_id = $1 AND id = $2")
            .bind(business_id)
            .bind(old_id)
            .execute(&mut *conn)
            .await?;
        // Token hashes are kept (never plaintext): the revoked QR resolves to the
        // "cancelled" page and signed webhooks for in-flight attempts become refund tasks.
        let _ = old_hash;
    }
    audit(conn, business_id, actor, "pay_link.revoked", "ticket_pay_link", Some(&sale_id.to_string()), &serde_json::json!({"sale_id": sale_id})).await?;
    Ok(true)
}

/// Resolve a token hash to (business_id, link_id) using the global lookup table.
pub async fn lookup_token(pool: &PgPool, token_hash: &str) -> Result<Option<(Uuid, Uuid)>, sqlx::Error> {
    let row = sqlx::query("SELECT business_id, link_id FROM pay_link_tokens WHERE token_hash = $1")
        .bind(token_hash)
        .fetch_optional(pool)
        .await?;
    Ok(row.map(|r| (r.get::<Uuid, _>("business_id"), r.get::<Uuid, _>("link_id"))))
}

async fn load_public_ticket(
    conn: &mut PgConnection,
    business_id: Uuid,
    link_id: Uuid,
) -> Result<Option<PublicPayTicket>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT b.name AS business_name, b.ice, b.phone, b.rib, b.pay_provider, b.pay_deadline_days,
                s.id AS sale_id, s.ref, s.at AS sale_at, s.total, s.paid,
                l.status AS link_status, l.id AS link_id,
                COALESCE((SELECT SUM(tp.amount) FROM ticket_payments tp
                    WHERE tp.business_id = s.business_id AND tp.sale_id = s.id), 0)::bigint AS paid_online,
                EXISTS(SELECT 1 FROM payment_attempts pa
                    WHERE pa.business_id = l.business_id AND pa.link_id = l.id AND pa.status = 'declared') AS pending_declaration
         FROM ticket_pay_links l
         JOIN sales s ON s.business_id = l.business_id AND s.id = l.sale_id
         JOIN businesses b ON b.id = l.business_id
         WHERE l.business_id = $1 AND l.id = $2",
    )
    .bind(business_id)
    .bind(link_id)
    .fetch_optional(&mut *conn)
    .await?;
    let Some(r) = row else { return Ok(None) };
    let total: i64 = r.get("total");
    let paid_here: i64 = r.get("paid");
    let paid_online: i64 = r.get("paid_online");
    let due = (total - paid_here - paid_online).max(0);
    let link_status: String = r.get("link_status");
    let status = if link_status != "active" {
        "cancelled".to_string()
    } else if due == 0 {
        "paid".to_string()
    } else if paid_here + paid_online > 0 {
        "partial".to_string()
    } else {
        "active".to_string()
    };
    let ticket_ref: String = r.get("ref");
    let link_uuid: Uuid = r.get("link_id");
    let short = ticket_ref.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>();
    let payment_reference = format!("PAY-{short}-{}", &link_uuid.simple().to_string()[..6].to_uppercase());
    Ok(Some(PublicPayTicket {
        business_name: r.get("business_name"),
        ice: r.get("ice"),
        phone: r.get("phone"),
        rib: r.get("rib"),
        ticket_ref,
        ticket_at: r.get("sale_at"),
        total,
        paid: paid_here + paid_online,
        amount_due: due,
        status,
        pending_declaration: r.get("pending_declaration"),
        provider: r.get("pay_provider"),
        payment_reference,
        deadline_days: r.get("pay_deadline_days"),
        link_id,
    }))
}

/// Public ticket view resolved from a token lookup.
pub async fn public_ticket(
    conn: &mut PgConnection,
    business_id: Uuid,
    link_id: Uuid,
) -> Result<Option<PublicPayTicket>, sqlx::Error> {
    load_public_ticket(conn, business_id, link_id).await
}

/// Public store logo for the pay page: (mime, bytes).
pub async fn public_logo(
    conn: &mut PgConnection,
    business_id: Uuid,
    link_id: Uuid,
) -> Result<Option<(String, Vec<u8>)>, sqlx::Error> {
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM ticket_pay_links WHERE business_id = $1 AND id = $2)",
    )
    .bind(business_id)
    .bind(link_id)
    .fetch_one(&mut *conn)
    .await?;
    if !exists {
        return Ok(None);
    }
    crate::auth::get_business_logo(conn, business_id).await
}

fn attempt_columns() -> &'static str {
    "business_id, id, link_id, sale_id, provider, amount, status, idempotency_key, provider_ref, declared_ref, (proof_data IS NOT NULL) AS has_proof, note, created_at, updated_at, paid_at"
}

async fn get_attempt(
    conn: &mut PgConnection,
    business_id: Uuid,
    attempt_id: Uuid,
) -> Result<Option<PaymentAttemptView>, sqlx::Error> {
    let sql = format!("SELECT {} FROM payment_attempts WHERE business_id = $1 AND id = $2", attempt_columns());
    sqlx::query_as::<_, PaymentAttemptView>(sqlx::AssertSqlSafe(sql))
        .bind(business_id)
        .bind(attempt_id)
        .fetch_optional(&mut *conn)
        .await
}

async fn push_notification(
    conn: &mut PgConnection,
    business_id: Uuid,
    kind: &str,
    title: &str,
    body: &str,
    data: &serde_json::Value,
) -> Result<Notification, sqlx::Error> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO notifications (business_id, id, kind, title, body, data) VALUES ($1,$2,$3,$4,$5,$6)",
    )
    .bind(business_id)
    .bind(id)
    .bind(kind)
    .bind(title)
    .bind(body)
    .bind(data)
    .execute(&mut *conn)
    .await?;
    record_sync_change(conn, business_id, "notification", Some(id), "create", &serde_json::json!({"kind": kind, "title": title, "body": body, "data": data})).await?;
    Ok(Notification {
        business_id,
        id,
        kind: kind.to_string(),
        title: title.to_string(),
        body: body.to_string(),
        data: data.clone(),
        read_at: None,
        created_at: Utc::now(),
    })
}

async fn insert_ticket_payment(
    conn: &mut PgConnection,
    business_id: Uuid,
    sale_id: Uuid,
    amount: i64,
    method: &str,
    provider: &str,
    provider_ref: Option<&str>,
    confirmed_by: &str,
    attempt_id: Uuid,
    at: DateTime<Utc>,
    actor: Option<Uuid>,
) -> Result<TicketPayment, sqlx::Error> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ticket_payments (business_id, id, sale_id, amount, method, source, provider, provider_ref,
             confirmed_by, fee, net, attempt_id, at, created_by)
         VALUES ($1,$2,$3,$4,$5,'online',$6,$7,$8,0,$4,$9,$10,$11)",
    )
    .bind(business_id)
    .bind(id)
    .bind(sale_id)
    .bind(amount)
    .bind(method)
    .bind(provider)
    .bind(provider_ref)
    .bind(confirmed_by)
    .bind(attempt_id)
    .bind(at)
    .bind(actor)
    .execute(&mut *conn)
    .await?;
    record_sync_change(conn, business_id, "ticket_payment", Some(id), "create", &serde_json::json!({
        "sale_id": sale_id, "amount": amount, "method": method, "source": "online",
        "provider": provider, "confirmed_by": confirmed_by, "attempt_id": attempt_id
    }))
    .await?;
    Ok(TicketPayment {
        business_id,
        id,
        sale_id,
        amount,
        method: method.to_string(),
        source: "online".to_string(),
        provider: Some(provider.to_string()),
        provider_ref: provider_ref.map(str::to_string),
        confirmed_by: confirmed_by.to_string(),
        fee: 0,
        net: amount,
        attempt_id: Some(attempt_id),
        at,
        created_by: actor,
        created_at: Utc::now(),
    })
}

/// Customer declares a manual bank transfer ("J'ai payé"): status stays `declared`
/// until the owner confirms it. Never marks the ticket as paid.
#[allow(clippy::too_many_arguments)]
pub async fn declare_manual(
    conn: &mut PgConnection,
    business_id: Uuid,
    link_id: Uuid,
    amount: i64,
    reference: &str,
    proof: Option<(String, Vec<u8>)>,
    idempotency_key: Option<&str>,
) -> Result<Result<PaymentAttemptView, String>, sqlx::Error> {
    let _business = lock_business(conn, business_id).await?;
    if amount <= 0 {
        return Ok(Err("amount must be positive".to_string()));
    }
    let reference = reference.trim();
    if reference.is_empty() || reference.len() > 80 {
        return Ok(Err("a transfer reference is required (max 80 characters)".to_string()));
    }
    if let Some(p) = &proof {
        if let Err(message) = validate_proof(p) {
            return Ok(Err(message));
        }
    }
    let row = sqlx::query(
        "SELECT l.sale_id, l.status, s.ref, s.total, s.paid,
                COALESCE((SELECT SUM(tp.amount) FROM ticket_payments tp
                    WHERE tp.business_id = l.business_id AND tp.sale_id = l.sale_id), 0)::bigint AS paid_online
         FROM ticket_pay_links l JOIN sales s ON s.business_id = l.business_id AND s.id = l.sale_id
         WHERE l.business_id = $1 AND l.id = $2",
    )
    .bind(business_id)
    .bind(link_id)
    .fetch_optional(&mut *conn)
    .await?;
    let Some(r) = row else { return Ok(Err("ticket not found".to_string())) };
    let link_status: String = r.get("status");
    if link_status != "active" {
        return Ok(Err("this payment link is no longer active".to_string()));
    }
    let sale_id: Uuid = r.get("sale_id");
    let total: i64 = r.get("total");
    let paid: i64 = r.get("paid");
    let paid_online: i64 = r.get("paid_online");
    let due = (total - paid - paid_online).max(0);
    if due <= 0 {
        return Ok(Err("this ticket has nothing left to pay".to_string()));
    }
    if amount > due {
        return Ok(Err("amount exceeds the amount still due".to_string()));
    }
    if let Some(key) = idempotency_key {
        let existing: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM payment_attempts WHERE business_id = $1 AND idempotency_key = $2",
        )
        .bind(business_id)
        .bind(key)
        .fetch_optional(&mut *conn)
        .await?;
        if let Some(id) = existing {
            if let Some(view) = get_attempt(conn, business_id, id).await? {
                return Ok(Ok(view));
            }
        }
    }
    let attempt_id = Uuid::now_v7();
    let (mime, data) = match proof {
        Some((mime, data)) => (Some(mime), Some(data)),
        None => (None, None),
    };
    sqlx::query(
        "INSERT INTO payment_attempts (business_id, id, link_id, sale_id, provider, amount, status, idempotency_key, declared_ref, proof_mime, proof_data)
         VALUES ($1,$2,$3,$4,'manual',$5,'declared',$6,$7,$8,$9)",
    )
    .bind(business_id)
    .bind(attempt_id)
    .bind(link_id)
    .bind(sale_id)
    .bind(amount)
    .bind(idempotency_key)
    .bind(reference)
    .bind(&mime)
    .bind(&data)
    .execute(&mut *conn)
    .await?;
    let ticket_ref: String = r.get("ref");
    let payload = serde_json::json!({
        "attempt_id": attempt_id, "sale_id": sale_id, "amount": amount,
        "ticket_ref": ticket_ref, "reference": reference
    });
    audit(conn, business_id, None, "payment.declared", "payment_attempt", Some(&attempt_id.to_string()), &payload).await?;
    let _ = push_notification(
        conn,
        business_id,
        "payment.declared",
        "Paiement déclaré par le client — à confirmer",
        &format!("Ticket {ticket_ref} : le client déclare un virement de {} centimes. Confirmez après réception.", amount),
        &payload,
    )
    .await?;
    let view = get_attempt(conn, business_id, attempt_id).await?.expect("inserted attempt");
    Ok(Ok(view))
}

/// Start a gateway checkout attempt (status `pending`) for the mock provider.
/// Amount is validated against the current due under the business lock.
pub async fn start_gateway_attempt(
    conn: &mut PgConnection,
    business_id: Uuid,
    link_id: Uuid,
    provider: &str,
    amount: i64,
    idempotency_key: Option<&str>,
) -> Result<Result<PaymentAttemptView, String>, sqlx::Error> {
    if !matches!(provider, "mock") {
        return Ok(Err("this payment provider is not enabled".to_string()));
    }
    let _business = lock_business(conn, business_id).await?;
    if amount <= 0 {
        return Ok(Err("amount must be positive".to_string()));
    }
    let row = sqlx::query(
        "SELECT l.sale_id, l.status, s.total, s.paid,
                COALESCE((SELECT SUM(tp.amount) FROM ticket_payments tp
                    WHERE tp.business_id = l.business_id AND tp.sale_id = l.sale_id), 0)::bigint AS paid_online
         FROM ticket_pay_links l JOIN sales s ON s.business_id = l.business_id AND s.id = l.sale_id
         WHERE l.business_id = $1 AND l.id = $2",
    )
    .bind(business_id)
    .bind(link_id)
    .fetch_optional(&mut *conn)
    .await?;
    let Some(r) = row else { return Ok(Err("ticket not found".to_string())) };
    let link_status: String = r.get("status");
    if link_status != "active" {
        return Ok(Err("this payment link is no longer active".to_string()));
    }
    let sale_id: Uuid = r.get("sale_id");
    let due = (r.get::<i64, _>("total") - r.get::<i64, _>("paid") - r.get::<i64, _>("paid_online")).max(0);
    if due <= 0 {
        return Ok(Err("this ticket has nothing left to pay".to_string()));
    }
    if amount > due {
        return Ok(Err("amount exceeds the amount still due".to_string()));
    }
    let provider_check: String = sqlx::query_scalar("SELECT pay_provider FROM businesses WHERE id = $1")
        .bind(business_id)
        .fetch_one(&mut *conn)
        .await?;
    if provider_check != provider {
        return Ok(Err("this payment provider is not enabled for this store".to_string()));
    }
    if let Some(key) = idempotency_key {
        let existing: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM payment_attempts WHERE business_id = $1 AND idempotency_key = $2",
        )
        .bind(business_id)
        .bind(key)
        .fetch_optional(&mut *conn)
        .await?;
        if let Some(id) = existing {
            if let Some(view) = get_attempt(conn, business_id, id).await? {
                return Ok(Ok(view));
            }
        }
    }
    let attempt_id = Uuid::now_v7();
    // The provider reference is opaque to the customer; the mock page signs the
    // webhook body with the platform secret.
    let provider_ref = format!("MOCK-{}", &attempt_id.simple().to_string()[..12].to_uppercase());
    sqlx::query(
        "INSERT INTO payment_attempts (business_id, id, link_id, sale_id, provider, amount, status, idempotency_key, provider_ref)
         VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8)",
    )
    .bind(business_id)
    .bind(attempt_id)
    .bind(link_id)
    .bind(sale_id)
    .bind(provider)
    .bind(amount)
    .bind(idempotency_key)
    .bind(&provider_ref)
    .execute(&mut *conn)
    .await?;
    audit(conn, business_id, None, "payment.initiated", "payment_attempt", Some(&attempt_id.to_string()), &serde_json::json!({"sale_id": sale_id, "amount": amount, "provider": provider})).await?;
    let view = get_attempt(conn, business_id, attempt_id).await?.expect("inserted attempt");
    Ok(Ok(view))
}

/// Outcome of applying a gateway-confirmed payment.
#[derive(Debug, Clone, PartialEq)]
pub enum SettleOutcome {
    /// Payment applied to the ticket.
    Applied(PaymentAttemptView),
    /// Event already processed (idempotent replay).
    Duplicate(PaymentAttemptView),
    /// Event arrived for an attempt in a final non-paid state (out of order).
    Ignored(String),
    /// Money arrived for a cancelled/revoked ticket or after the due dropped: a refund is owed.
    RefundDue(PaymentAttemptView),
}

/// Apply a gateway-verified payment event to a ticket attempt. Caller has verified
/// the webhook signature and replay window. Amount must equal the attempt amount.
pub async fn settle_gateway_attempt(
    conn: &mut PgConnection,
    business_id: Uuid,
    attempt_id: Uuid,
    provider: &str,
    provider_ref: &str,
    amount: i64,
    event_id: &str,
) -> Result<Result<SettleOutcome, String>, sqlx::Error> {
    let _business = lock_business(conn, business_id).await?;
    let row = sqlx::query(
        "SELECT id, link_id, sale_id, provider, amount, status, provider_ref
         FROM payment_attempts WHERE business_id = $1 AND id = $2 FOR UPDATE",
    )
    .bind(business_id)
    .bind(attempt_id)
    .fetch_optional(&mut *conn)
    .await?;
    let Some(r) = row else { return Ok(Err("unknown payment attempt".to_string())) };
    let attempt_provider: String = r.get("provider");
    if attempt_provider != provider {
        return Ok(Err("provider mismatch".to_string()));
    }
    let expected_amount: i64 = r.get("amount");
    if amount != expected_amount {
        return Ok(Err("amount does not match the payment attempt".to_string()));
    }
    let status: String = r.get("status");
    if status == "paid" {
        let view = get_attempt(conn, business_id, attempt_id).await?.expect("attempt");
        return Ok(Ok(SettleOutcome::Duplicate(view)));
    }
    if !matches!(status.as_str(), "pending" | "initiated") {
        return Ok(Ok(SettleOutcome::Ignored(format!("attempt is in status '{status}'"))));
    }
    let link_id: Uuid = r.get("link_id");
    let sale_id: Uuid = r.get("sale_id");
    let link_status: Option<String> = sqlx::query_scalar(
        "SELECT status FROM ticket_pay_links WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(link_id)
    .fetch_optional(&mut *conn)
    .await?;
    let due = sale_due(conn, business_id, sale_id).await?.unwrap_or(0);
    let ticket_ref: String = sqlx::query_scalar("SELECT ref FROM sales WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(sale_id)
        .fetch_optional(&mut *conn)
        .await?
        .unwrap_or_default();
    let now = Utc::now();
    if link_status.as_deref() != Some("active") || due < amount {
        sqlx::query("UPDATE payment_attempts SET status = 'refund_due', provider_ref = $3, note = $4, updated_at = now() WHERE business_id = $1 AND id = $2")
            .bind(business_id)
            .bind(attempt_id)
            .bind(provider_ref)
            .bind(format!("event:{event_id}"))
            .execute(&mut *conn)
            .await?;
        let payload = serde_json::json!({"attempt_id": attempt_id, "sale_id": sale_id, "amount": amount, "ticket_ref": ticket_ref, "provider": provider});
        audit(conn, business_id, None, "payment.refund_due", "payment_attempt", Some(&attempt_id.to_string()), &payload).await?;
        let _ = push_notification(
            conn,
            business_id,
            "payment.refund_due",
            "Paiement reçu sur un ticket annulé — remboursement requis",
            &format!("Ticket {ticket_ref} : un paiement en ligne a été reçu alors que le lien n'est plus actif ou que le solde a changé. Remboursez le client."),
            &payload,
        )
        .await?;
        let view = get_attempt(conn, business_id, attempt_id).await?.expect("attempt");
        return Ok(Ok(SettleOutcome::RefundDue(view)));
    }
    let method = match provider {
        "manual" => "transfer",
        _ => "card",
    };
    insert_ticket_payment(conn, business_id, sale_id, amount, method, provider, Some(provider_ref), "gateway", attempt_id, now, None).await?;
    sqlx::query(
        "UPDATE payment_attempts SET status = 'paid', provider_ref = $3, paid_at = $4, updated_at = now(), note = $5 WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(attempt_id)
    .bind(provider_ref)
    .bind(now)
    .bind(format!("event:{event_id}"))
    .execute(&mut *conn)
    .await?;
    let payload = serde_json::json!({"attempt_id": attempt_id, "sale_id": sale_id, "amount": amount, "ticket_ref": ticket_ref, "provider": provider});
    audit(conn, business_id, None, "payment.received", "ticket_payment", Some(&attempt_id.to_string()), &payload).await?;
    let remaining = (due - amount).max(0);
    let _ = push_notification(
        conn,
        business_id,
        "payment.received",
        if remaining == 0 { "Ticket payé en ligne" } else { "Paiement partiel reçu en ligne" },
        &format!("Ticket {ticket_ref} : paiement en ligne de {amount} centimes confirmé par la passerelle. Reste dû : {remaining} centimes."),
        &payload,
    )
    .await?;
    let view = get_attempt(conn, business_id, attempt_id).await?.expect("attempt");
    Ok(Ok(SettleOutcome::Applied(view)))
}

/// Owner confirms or rejects a customer-declared manual transfer.
/// On approval the payment is recorded as online/owner-confirmed. Never via gateway.
pub async fn review_declared_attempt(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Uuid,
    attempt_id: Uuid,
    approve: bool,
) -> Result<Result<PaymentAttemptView, String>, sqlx::Error> {
    let _business = lock_business(conn, business_id).await?;
    let row = sqlx::query(
        "SELECT id, link_id, sale_id, provider, amount, status FROM payment_attempts
         WHERE business_id = $1 AND id = $2 FOR UPDATE",
    )
    .bind(business_id)
    .bind(attempt_id)
    .fetch_optional(&mut *conn)
    .await?;
    let Some(r) = row else { return Ok(Err("payment attempt not found".to_string())) };
    let status: String = r.get("status");
    let provider: String = r.get("provider");
    if status != "declared" || provider != "manual" {
        return Ok(Err("this payment attempt is not awaiting confirmation".to_string()));
    }
    let sale_id: Uuid = r.get("sale_id");
    let amount: i64 = r.get("amount");
    let ticket_ref: String = sqlx::query_scalar("SELECT ref FROM sales WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(sale_id)
        .fetch_optional(&mut *conn)
        .await?
        .unwrap_or_default();
    if !approve {
        sqlx::query("UPDATE payment_attempts SET status = 'rejected', updated_at = now() WHERE business_id = $1 AND id = $2")
            .bind(business_id)
            .bind(attempt_id)
            .execute(&mut *conn)
            .await?;
        audit(conn, business_id, Some(actor), "payment.rejected", "payment_attempt", Some(&attempt_id.to_string()), &serde_json::json!({"sale_id": sale_id, "amount": amount})).await?;
        let _ = push_notification(
            conn,
            business_id,
            "payment.rejected",
            "Paiement déclaré rejeté",
            &format!("Ticket {ticket_ref} : la déclaration de paiement a été rejetée."),
            &serde_json::json!({"attempt_id": attempt_id, "sale_id": sale_id}),
        )
        .await?;
        let view = get_attempt(conn, business_id, attempt_id).await?.expect("attempt");
        return Ok(Ok(view));
    }
    let due = sale_due(conn, business_id, sale_id).await?.unwrap_or(0);
    if due < amount {
        return Ok(Err("the amount due changed since the customer declared this payment; reject it".to_string()));
    }
    let now = Utc::now();
    let reference: Option<String> = sqlx::query_scalar("SELECT declared_ref FROM payment_attempts WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(attempt_id)
        .fetch_one(&mut *conn)
        .await?;
    insert_ticket_payment(conn, business_id, sale_id, amount, "transfer", "manual", reference.as_deref(), "owner", attempt_id, now, Some(actor)).await?;
    sqlx::query("UPDATE payment_attempts SET status = 'paid', paid_at = $3, updated_at = now() WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(attempt_id)
        .bind(now)
        .execute(&mut *conn)
        .await?;
    let remaining = (due - amount).max(0);
    let payload = serde_json::json!({"attempt_id": attempt_id, "sale_id": sale_id, "amount": amount, "ticket_ref": ticket_ref, "remaining": remaining});
    audit(conn, business_id, Some(actor), "payment.confirmed", "payment_attempt", Some(&attempt_id.to_string()), &payload).await?;
    let _ = push_notification(
        conn,
        business_id,
        "payment.confirmed",
        if remaining == 0 { "Ticket payé" } else { "Paiement partiel confirmé" },
        &format!("Ticket {ticket_ref} : paiement de {amount} centimes confirmé. Reste dû : {remaining} centimes."),
        &payload,
    )
    .await?;
    let view = get_attempt(conn, business_id, attempt_id).await?.expect("attempt");
    Ok(Ok(view))
}

/// Proof image for an attempt: (mime, bytes).
pub async fn attempt_proof(
    conn: &mut PgConnection,
    business_id: Uuid,
    attempt_id: Uuid,
) -> Result<Option<(String, Vec<u8>)>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT proof_mime, proof_data FROM payment_attempts WHERE business_id = $1 AND id = $2 AND proof_data IS NOT NULL",
    )
    .bind(business_id)
    .bind(attempt_id)
    .fetch_optional(&mut *conn)
    .await?;
    Ok(row.and_then(|r| {
        let mime: Option<String> = r.get("proof_mime");
        let data: Option<Vec<u8>> = r.get("proof_data");
        match (mime, data) {
            (Some(m), Some(d)) => Some((m, d)),
            _ => None,
        }
    }))
}

/// List payment attempts for the owner (newest first), optionally by status.
pub async fn list_attempts(
    conn: &mut PgConnection,
    business_id: Uuid,
    status: Option<&str>,
    limit: i64,
) -> Result<Vec<PaymentAttemptView>, sqlx::Error> {
    let sql = format!(
        "SELECT {} FROM payment_attempts
         WHERE business_id = $1 AND ($2::text IS NULL OR status = $2)
         ORDER BY created_at DESC, id DESC LIMIT $3",
        attempt_columns()
    );
    sqlx::query_as::<_, PaymentAttemptView>(sqlx::AssertSqlSafe(sql))
        .bind(business_id)
        .bind(status)
        .bind(limit.clamp(1, 200))
        .fetch_all(&mut *conn)
        .await
}

/// List ticket payments (append-only ledger), optionally by sale and source.
pub async fn list_ticket_payments(
    conn: &mut PgConnection,
    business_id: Uuid,
    sale_id: Option<Uuid>,
    source: Option<&str>,
    limit: i64,
) -> Result<Vec<TicketPayment>, sqlx::Error> {
    sqlx::query_as::<_, TicketPayment>(
        "SELECT business_id, id, sale_id, amount, method, source, provider, provider_ref, confirmed_by,
                fee, net, attempt_id, at, created_by, created_at
         FROM ticket_payments
         WHERE business_id = $1 AND ($2::uuid IS NULL OR sale_id = $2) AND ($3::text IS NULL OR source = $3)
         ORDER BY at DESC, id DESC LIMIT $4",
    )
    .bind(business_id)
    .bind(sale_id)
    .bind(source)
    .bind(limit.clamp(1, 500))
    .fetch_all(&mut *conn)
    .await
}

/// List notifications (newest first).
pub async fn list_notifications(
    conn: &mut PgConnection,
    business_id: Uuid,
    limit: i64,
) -> Result<Vec<Notification>, sqlx::Error> {
    sqlx::query_as::<_, Notification>(
        "SELECT business_id, id, kind, title, body, data, read_at, created_at
         FROM notifications WHERE business_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2",
    )
    .bind(business_id)
    .bind(limit.clamp(1, 100))
    .fetch_all(&mut *conn)
    .await
}

/// Mark every unread notification as read. Returns the updated count.
pub async fn mark_notifications_read(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<u64, sqlx::Error> {
    let result = sqlx::query(
        "UPDATE notifications SET read_at = now() WHERE business_id = $1 AND read_at IS NULL",
    )
    .bind(business_id)
    .execute(&mut *conn)
    .await?;
    Ok(result.rows_affected())
}

/// Record that a ticket was reprinted (audit trail + sync change).
pub async fn log_reprint(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    sale_id: Uuid,
    format: &str,
    templ: &str,
) -> Result<(), sqlx::Error> {
    let format: String = format.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(24).collect();
    let templ: String = templ.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(24).collect();
    audit(
        conn,
        business_id,
        actor,
        "ticket.reprinted",
        "sale",
        Some(&sale_id.to_string()),
        &serde_json::json!({"sale_id": sale_id, "format": format, "template": templ}),
    )
    .await
}
