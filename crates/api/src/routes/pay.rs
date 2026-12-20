//! Pay-by-QR ticket links: public customer endpoints, signed gateway webhooks,
//! owner confirmation of manual transfers, and realtime notifications.

use crate::error::{ApiError, Problem};
use crate::extract::{Tenant, resolve_client_ip};
use crate::state::AppState;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{ConnectInfo, Path, Query, State};
use axum::http::{HeaderMap, HeaderName, HeaderValue, StatusCode, header};
use axum::response::{Html, IntoResponse, Redirect, Response};
use base64::Engine as _;
use chrono::Utc;
use managie_db::pay::{self, Notification, PaymentAttemptView, PublicPayTicket, SettleOutcome, TicketPayment};
use managie_domain::permissions::Permission;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::net::SocketAddr;
use std::time::Duration;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;
use utoipa::ToSchema;
use uuid::Uuid;

const MAX_BODY_LIMIT_PAY: usize = 900_000;
const WEBHOOK_TOLERANCE_SECS: i64 = 300;

fn too_many() -> ApiError {
    ApiError::too_many("too many requests; slow down")
}

fn check_rate(state: &AppState, headers: &HeaderMap, addr: &SocketAddr, scope: &str, limit: u32, window: u64) -> Result<(), ApiError> {
    let ip = resolve_client_ip(headers, Some(addr.ip()), state.settings.trust_proxy_hops);
    if state.limiter.check(&format!("pay:{scope}:{ip}"), limit, window) {
        Ok(())
    } else {
        Err(too_many())
    }
}

fn valid_token_shape(token: &str) -> bool {
    token.len() == pay::PAY_TOKEN_LEN && token.chars().all(|c| c.is_ascii_alphanumeric())
}

async fn resolve_token(state: &AppState, token: &str) -> Result<Option<(Uuid, Uuid)>, ApiError> {
    if !valid_token_shape(token) {
        return Ok(None);
    }
    let hash = pay::hash_token(token);
    Ok(pay::lookup_token(state.db.pool(), &hash).await?)
}

fn pay_url(state: &AppState, token: &str) -> String {
    format!("{}/p/{}", state.settings.public_pay_url.trim_end_matches('/'), token)
}

/// Public configuration needed by the POS to print QR links (pay domain + provider availability).
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PayConfig {
    /// Base URL of the public pay page (QR links are `<pay_url>/p/<token>`).
    pub pay_url: String,
    /// True when the hosted test gateway is available (development/tests only).
    pub mock_enabled: bool,
}

/// Public pay configuration (rate-limited, no secrets).
#[utoipa::path(get, path = "/v1/pay-config", tag = "pay", responses((status = 200, body = PayConfig)))]
pub async fn pay_config(State(state): State<AppState>, headers: HeaderMap, ConnectInfo(addr): ConnectInfo<SocketAddr>) -> Result<Json<PayConfig>, ApiError> {
    check_rate(&state, &headers, &addr, "read", 120, 60)?;
    let mock_enabled = !state.settings.env.is_production() && !state.settings.pay_mock_webhook_secret.as_deref().unwrap_or("").is_empty();
    Ok(Json(PayConfig { pay_url: state.settings.public_pay_url.trim_end_matches('/').to_string(), mock_enabled }))
}

// ---------- Public customer endpoints ----------

/// Public pay page data for a ticket token. Unknown and malformed tokens return the same 404.
#[utoipa::path(get, path = "/v1/pay/{token}", tag = "pay",
    responses((status = 200, body = PublicPayTicket), (status = 404, body = Problem)))]
pub async fn get_ticket(
    State(state): State<AppState>,
    Path(token): Path<String>,
    headers: HeaderMap,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
) -> Result<Json<PublicPayTicket>, ApiError> {
    check_rate(&state, &headers, &addr, "read", 120, 60)?;
    let Some((business_id, link_id)) = resolve_token(&state, &token).await? else {
        return Err(ApiError::not_found("payment link not found"));
    };
    let ip = resolve_client_ip(&headers, Some(addr.ip()), state.settings.trust_proxy_hops);
    if !state.limiter.check(&format!("paytok:{}:{ip}", token), 40, 60) {
        return Err(too_many());
    }
    let mut tx = state.db.begin_tenant(business_id).await?;
    let ticket = pay::public_ticket(&mut tx, business_id, link_id).await?;
    tx.commit().await?;
    ticket.map(Json).ok_or_else(|| ApiError::not_found("payment link not found"))
}

/// Public store logo for the pay page.
pub async fn get_logo(
    State(state): State<AppState>,
    Path(token): Path<String>,
    headers: HeaderMap,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
) -> Result<Response, ApiError> {
    check_rate(&state, &headers, &addr, "read", 120, 60)?;
    let Some((business_id, link_id)) = resolve_token(&state, &token).await? else {
        return Err(ApiError::not_found("payment link not found"));
    };
    let mut tx = state.db.begin_tenant(business_id).await?;
    let logo = pay::public_logo(&mut tx, business_id, link_id).await?;
    tx.commit().await?;
    match logo {
        Some((mime, data)) => Ok(([(header::CONTENT_TYPE, HeaderValue::from_str(&mime).unwrap_or(HeaderValue::from_static("application/octet-stream")))], data).into_response()),
        None => Err(ApiError::not_found("no logo")),
    }
}

/// Customer declaration for a manual bank transfer. Never marks the ticket as paid.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct DeclareInput {
    /// Amount the customer says was transferred (centimes).
    pub amount: i64,
    /// Bank transfer reference.
    pub reference: String,
    /// Optional proof image (base64 PNG, JPEG or WebP, max 512 KB decoded).
    #[serde(default)]
    pub proof_base64: Option<String>,
    /// Proof MIME type.
    #[serde(default)]
    pub proof_mime: Option<String>,
}

/// Declare a manual transfer payment ("J'ai payé").
#[utoipa::path(post, path = "/v1/pay/{token}/declare", tag = "pay", request_body = DeclareInput,
    responses((status = 201, body = PaymentAttemptView), (status = 400, body = Problem)))]
pub async fn declare(
    State(state): State<AppState>,
    Path(token): Path<String>,
    headers: HeaderMap,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Json(input): Json<DeclareInput>,
) -> Result<(StatusCode, Json<PaymentAttemptView>), ApiError> {
    check_rate(&state, &headers, &addr, "declare", 15, 300)?;
    let Some((business_id, link_id)) = resolve_token(&state, &token).await? else {
        return Err(ApiError::not_found("payment link not found"));
    };
    let ip = resolve_client_ip(&headers, Some(addr.ip()), state.settings.trust_proxy_hops);
    if !state.limiter.check(&format!("paytok:{}:{ip}", token), 20, 60) {
        return Err(too_many());
    }
    let cleaned: String = input.proof_base64.as_deref().unwrap_or("").chars().filter(|c| !c.is_whitespace()).collect();
    if cleaned.len() > MAX_BODY_LIMIT_PAY {
        return Err(ApiError::validation("proof file is too large (max 512 KB)"));
    }
    let proof = if cleaned.is_empty() {
        None
    } else {
        let data = base64::engine::general_purpose::STANDARD
            .decode(cleaned.as_bytes())
            .map_err(|_| ApiError::validation("proof must be valid base64"))?;
        let mime = input.proof_mime.clone().unwrap_or_default().to_ascii_lowercase();
        Some((mime, data))
    };
    let idem = headers.get("idempotency-key").and_then(|v| v.to_str().ok()).map(|s| s.trim().chars().take(128).collect::<String>()).filter(|s| !s.is_empty());
    let mut tx = state.db.begin_tenant(business_id).await?;
    let attempt = match pay::declare_manual(&mut tx, business_id, link_id, input.amount, &input.reference, proof, idem.as_deref()).await? {
        Ok(view) => view,
        Err(message) => {
            tx.rollback().await?;
            return Err(ApiError::validation(message));
        }
    };
    tx.commit().await?;
    state.publish(business_id, serde_json::json!({
        "kind": "payment.declared", "attempt_id": attempt.id, "amount": attempt.amount, "link_id": link_id
    }));
    Ok((StatusCode::CREATED, Json(attempt)))
}

/// Start a gateway checkout (mock provider in dev/tests).
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct PayCheckoutInput {
    /// Amount to pay (centimes, <= remaining due).
    pub amount: i64,
}

/// Checkout response with the hosted payment page URL.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PayCheckoutResponse {
    /// Pending payment attempt.
    pub attempt: PaymentAttemptView,
    /// Hosted payment page URL (same origin API for the mock provider).
    pub redirect_url: String,
}

/// Start a card payment on the hosted mock gateway page.
#[utoipa::path(post, path = "/v1/pay/{token}/checkout", tag = "pay", request_body = PayCheckoutInput,
    responses((status = 201, body = PayCheckoutResponse), (status = 400, body = Problem)))]
pub async fn checkout(
    State(state): State<AppState>,
    Path(token): Path<String>,
    headers: HeaderMap,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Json(input): Json<PayCheckoutInput>,
) -> Result<(StatusCode, Json<PayCheckoutResponse>), ApiError> {
    check_rate(&state, &headers, &addr, "checkout", 20, 300)?;
    let Some((business_id, link_id)) = resolve_token(&state, &token).await? else {
        return Err(ApiError::not_found("payment link not found"));
    };
    if state.settings.env.is_production() {
        return Err(ApiError::validation("card payments are not enabled yet"));
    }
    if state.settings.pay_mock_webhook_secret.as_deref().unwrap_or("").is_empty() {
        return Err(ApiError::new(StatusCode::SERVICE_UNAVAILABLE, "pay_provider_not_configured", "mock payment provider is not configured"));
    }
    let idem = headers.get("idempotency-key").and_then(|v| v.to_str().ok()).map(|s| s.trim().chars().take(128).collect::<String>()).filter(|s| !s.is_empty());
    let mut tx = state.db.begin_tenant(business_id).await?;
    let attempt = match pay::start_gateway_attempt(&mut tx, business_id, link_id, "mock", input.amount, idem.as_deref()).await? {
        Ok(view) => view,
        Err(message) => {
            tx.rollback().await?;
            return Err(ApiError::validation(message));
        }
    };
    tx.commit().await?;
    let redirect_url = format!("{}/v1/pay/mock/{token}/{}", state.settings.public_api_url.trim_end_matches('/'), attempt.id);
    Ok((StatusCode::CREATED, Json(PayCheckoutResponse { attempt, redirect_url })))
}

fn escape_html(value: &str) -> String {
    value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&#39;")
}

/// Hosted mock payment page (development/tests only; never enabled in production).
pub async fn mock_page(
    State(state): State<AppState>,
    Path((token, attempt_id)): Path<(String, Uuid)>,
) -> Result<Html<String>, ApiError> {
    if state.settings.env.is_production() || state.settings.pay_mock_webhook_secret.as_deref().unwrap_or("").is_empty() {
        return Err(ApiError::not_found("provider not enabled"));
    }
    let Some((business_id, link_id)) = resolve_token(&state, &token).await? else {
        return Err(ApiError::not_found("payment link not found"));
    };
    let mut tx = state.db.begin_tenant(business_id).await?;
    let attempt = pay::list_attempts(&mut tx, business_id, None, 200).await?.into_iter().find(|a| a.id == attempt_id && a.link_id == link_id);
    let ticket = pay::public_ticket(&mut tx, business_id, link_id).await?;
    tx.commit().await?;
    let (Some(attempt), Some(ticket)) = (attempt, ticket) else {
        return Err(ApiError::not_found("payment attempt not found"));
    };
    if attempt.status != "pending" || ticket.status == "cancelled" {
        return Err(ApiError::conflict("this payment attempt is no longer pending"));
    }
    let amount = format!("{},{:02} DH", attempt.amount / 100, attempt.amount % 100);
    let action = format!("/v1/pay/mock/{token}/{attempt_id}/confirm");
    Ok(Html(format!(
        "<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"robots\" content=\"noindex\"><title>Paiement de test</title><style>body{{font-family:system-ui,sans-serif;background:#f4f5fb;color:#0e1330;margin:0;padding:24px}}main{{max-width:420px;margin:0 auto;background:#fff;border-radius:16px;padding:24px}}button{{width:100%;padding:14px;border:0;border-radius:12px;background:#3a3fe4;color:#fff;font-size:16px;font-weight:600}}small{{display:block;color:#555;margin-top:12px}}</style></head><body><main><p><strong>{store}</strong></p><h1>{amount}</h1><p>Ticket {ticket_ref} — passerelle de test. Aucun débit réel.</p><form method=\"post\" action=\"{action}\"><button type=\"submit\">Payer maintenant (test)</button></form><small>Managie — page de test, désactivée en production.</small></main></body></html>",
        store = escape_html(&ticket.business_name),
        amount = escape_html(&amount),
        ticket_ref = escape_html(&ticket.ticket_ref),
        action = escape_html(&action),
    )))
}

/// Mock gateway: the server signs a webhook body and feeds it through the same
/// signature-verification path as real gateway webhooks.
pub async fn mock_confirm(
    State(state): State<AppState>,
    Path((token, attempt_id)): Path<(String, Uuid)>,
) -> Result<Response, ApiError> {
    if state.settings.env.is_production() {
        return Err(ApiError::not_found("provider not enabled"));
    }
    let secret = state.settings.pay_mock_webhook_secret.clone().unwrap_or_default();
    if secret.is_empty() {
        return Err(ApiError::not_found("provider not enabled"));
    }
    let Some((business_id, link_id)) = resolve_token(&state, &token).await? else {
        return Err(ApiError::not_found("payment link not found"));
    };
    let mut tx = state.db.begin_tenant(business_id).await?;
    let attempt = pay::list_attempts(&mut tx, business_id, None, 200).await?.into_iter().find(|a| a.id == attempt_id && a.link_id == link_id);
    tx.commit().await?;
    let Some(attempt) = attempt else { return Err(ApiError::not_found("payment attempt not found")) };
    let payload = serde_json::json!({
        "id": Uuid::now_v7().to_string(),
        "type": "payment.paid",
        "token": token,
        "attempt_id": attempt_id,
        "amount": attempt.amount,
        "provider_ref": attempt.provider_ref.clone().unwrap_or_default(),
    });
    let body = serde_json::to_vec(&payload).map_err(|e| ApiError::internal(e.to_string()))?;
    let signature = managie_billing::sign_webhook(&secret, Utc::now().timestamp(), &body);
    let parsed = verify_pay_signature(&secret, Some(&signature), &body, Utc::now().timestamp())?;
    apply_webhook(&state, "mock", parsed).await?;
    Ok(Redirect::to(&pay_url(&state, &token)).into_response())
}

/// Verified webhook payload.
#[derive(Debug, Clone, Deserialize)]
pub struct PayWebhookEvent {
    /// Provider event id (replay tracking).
    pub id: String,
    /// Event type (`payment.paid`, `payment.failed`).
    #[serde(rename = "type")]
    pub kind: String,
    /// Public link token (mock provider carries it as merchant context).
    pub token: String,
    /// Attempt id.
    pub attempt_id: Uuid,
    /// Paid amount.
    pub amount: i64,
    /// Provider transaction reference.
    #[serde(default)]
    pub provider_ref: String,
}

fn verify_pay_signature(secret: &str, header_value: Option<&str>, body: &[u8], now_unix: i64) -> Result<PayWebhookEvent, ApiError> {
    if secret.is_empty() {
        return Err(ApiError::new(StatusCode::SERVICE_UNAVAILABLE, "pay_provider_not_configured", "payment webhook secret is not configured"));
    }
    let header_value = header_value.ok_or_else(|| ApiError::unauthorized("invalid webhook signature"))?;
    let mut timestamp: Option<i64> = None;
    let mut signature: Option<&str> = None;
    for part in header_value.split(',') {
        let part = part.trim();
        if let Some(value) = part.strip_prefix("t=") {
            timestamp = value.parse::<i64>().ok();
        } else if let Some(value) = part.strip_prefix("v1=") {
            signature = Some(value);
        }
    }
    let (Some(ts), Some(sig)) = (timestamp, signature) else {
        return Err(ApiError::unauthorized("invalid webhook signature"));
    };
    if (now_unix - ts).abs() > WEBHOOK_TOLERANCE_SECS {
        return Err(ApiError::unauthorized("webhook timestamp outside tolerance"));
    }
    let mut message = format!("{ts}.").into_bytes();
    message.extend_from_slice(body);
    let expected = managie_billing::hmac_sha256_hex(secret.as_bytes(), &message);
    if !managie_auth::constant_time_eq(expected.as_bytes(), sig.as_bytes()) {
        return Err(ApiError::unauthorized("invalid webhook signature"));
    }
    serde_json::from_slice(body).map_err(|_| ApiError::validation("malformed webhook payload"))
}

/// Webhook acknowledgement.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct WebhookAck {
    /// `applied`, `duplicate`, `ignored` or `refund_due`.
    pub status: String,
}

async fn apply_webhook(state: &AppState, provider: &str, event: PayWebhookEvent) -> Result<WebhookAck, ApiError> {
    if event.id.trim().is_empty() || event.id.len() > 128 {
        return Err(ApiError::validation("invalid event id"));
    }
    if event.kind == "payment.failed" {
        return Ok(WebhookAck { status: "ignored".to_string() });
    }
    if event.kind != "payment.paid" {
        return Err(ApiError::validation("unsupported event type"));
    }
    let Some((business_id, link_id)) = resolve_token(state, &event.token).await? else {
        return Err(ApiError::not_found("payment link not found"));
    };
    let mut tx = state.db.begin_tenant(business_id).await?;
    let attempt_link: Option<Uuid> = sqlx::query_scalar("SELECT link_id FROM payment_attempts WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(event.attempt_id)
        .fetch_optional(&mut *tx)
        .await?;
    if attempt_link != Some(link_id) {
        tx.rollback().await?;
        return Err(ApiError::not_found("payment attempt not found"));
    }
    let outcome = match pay::settle_gateway_attempt(&mut tx, business_id, event.attempt_id, provider, &event.provider_ref, event.amount, &event.id).await? {
        Ok(outcome) => outcome,
        Err(message) => {
            tx.rollback().await?;
            return Err(ApiError::validation(message));
        }
    };
    let status = match &outcome {
        SettleOutcome::Applied(_) => "applied",
        SettleOutcome::Duplicate(_) => "duplicate",
        SettleOutcome::Ignored(_) => "ignored",
        SettleOutcome::RefundDue(_) => "refund_due",
    };
    tx.commit().await?;
    if matches!(outcome, SettleOutcome::Applied(_) | SettleOutcome::RefundDue(_)) {
        state.publish(business_id, serde_json::json!({
            "kind": if status == "refund_due" { "payment.refund_due" } else { "payment.received" },
            "attempt_id": event.attempt_id,
            "sale_id": event.attempt_id,
            "amount": event.amount,
            "status": status,
        }));
    }
    Ok(WebhookAck { status: status.to_string() })
}

/// Signed gateway webhook (HMAC-SHA256, timestamp tolerance, idempotent).
#[utoipa::path(post, path = "/v1/pay/webhook/{provider}", tag = "pay",
    responses((status = 200, body = WebhookAck), (status = 401, body = Problem)))]
pub async fn webhook(
    State(state): State<AppState>,
    Path(provider): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<WebhookAck>, ApiError> {
    if provider != "mock" {
        return Err(ApiError::not_found("unknown provider"));
    }
    if state.settings.env.is_production() {
        return Err(ApiError::not_found("provider not enabled"));
    }
    let secret = state.settings.pay_mock_webhook_secret.clone().unwrap_or_default();
    let signature = headers.get("x-managie-signature").and_then(|v| v.to_str().ok());
    let event = verify_pay_signature(&secret, signature, &body, Utc::now().timestamp())?;
    let ack = apply_webhook(&state, &provider, event).await?;
    Ok(Json(ack))
}

// ---------- Owner endpoints (tenant-scoped) ----------

/// Pay link with its plaintext token (returned once, at creation).
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PayLinkResponse {
    /// Link view.
    pub link: pay::PayLinkView,
    /// Plaintext token (store it locally to reprint the QR; it is never returned again).
    pub token: String,
    /// Full customer pay URL encoded in the QR.
    pub url: String,
}

/// Create or regenerate the pay link of a credit ticket. The previous link is revoked.
#[utoipa::path(post, path = "/v1/sales/{id}/pay-link", tag = "pay",
    responses((status = 201, body = PayLinkResponse), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_link(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<(StatusCode, Json<PayLinkResponse>), ApiError> {
    tenant.require(Permission::PosSell)?;
    let token = managie_auth::generate_base62_token(16).map_err(|_| ApiError::internal("token generation failed"))?;
    let hash = pay::hash_token(&token);
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let link = match pay::create_link(&mut tx, tenant.business_id, Some(tenant.user_id), id, &hash).await? {
        Ok(link) => link,
        Err(message) => {
            tx.rollback().await?;
            return Err(ApiError::validation(message));
        }
    };
    tx.commit().await?;
    let url = pay_url(&state, &token);
    Ok((StatusCode::CREATED, Json(PayLinkResponse { link, token, url })))
}

/// Revoke the active pay link of a ticket (old QR stops working).
#[utoipa::path(delete, path = "/v1/sales/{id}/pay-link", tag = "pay",
    responses((status = 204), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn revoke_link(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::PosSell)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let revoked = pay::revoke_link(&mut tx, tenant.business_id, Some(tenant.user_id), id).await?;
    tx.commit().await?;
    if revoked {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err(ApiError::not_found("no active payment link for this ticket"))
    }
}

/// List payment attempts for the owner.
#[utoipa::path(get, path = "/v1/pay-attempts", tag = "pay",
    params(("status" = Option<String>, Query, description = "Filter by status (e.g. declared)")),
    responses((status = 200, body = Vec<PaymentAttemptView>)), security(("bearer_auth" = [])))]
pub async fn list_attempts(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<Vec<PaymentAttemptView>>, ApiError> {
    let status = q.get("status").map(|s| s.trim()).filter(|s| !s.is_empty());
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = pay::list_attempts(&mut tx, tenant.business_id, status, 100).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Confirm a customer-declared manual transfer (owner verified the money arrived).
#[utoipa::path(post, path = "/v1/pay-attempts/{id}/confirm", tag = "pay",
    responses((status = 200, body = PaymentAttemptView), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn confirm_attempt(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<PaymentAttemptView>, ApiError> {
    tenant.require(Permission::PaymentsReceive)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let view = match pay::review_declared_attempt(&mut tx, tenant.business_id, tenant.user_id, id, true).await? {
        Ok(view) => view,
        Err(message) => {
            tx.rollback().await?;
            return Err(ApiError::validation(message));
        }
    };
    tx.commit().await?;
    state.publish(tenant.business_id, serde_json::json!({"kind": "payment.confirmed", "attempt_id": id, "amount": view.amount}));
    Ok(Json(view))
}

/// Reject a customer-declared manual transfer.
#[utoipa::path(post, path = "/v1/pay-attempts/{id}/reject", tag = "pay",
    responses((status = 200, body = PaymentAttemptView), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn reject_attempt(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<PaymentAttemptView>, ApiError> {
    tenant.require(Permission::PaymentsReceive)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let view = match pay::review_declared_attempt(&mut tx, tenant.business_id, tenant.user_id, id, false).await? {
        Ok(view) => view,
        Err(message) => {
            tx.rollback().await?;
            return Err(ApiError::validation(message));
        }
    };
    tx.commit().await?;
    Ok(Json(view))
}

/// Proof image uploaded with a declared transfer.
pub async fn attempt_proof(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Response, ApiError> {
    tenant.require(Permission::PaymentsReceive)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let proof = pay::attempt_proof(&mut tx, tenant.business_id, id).await?;
    tx.commit().await?;
    match proof {
        Some((mime, data)) => Ok(([(header::CONTENT_TYPE, HeaderValue::from_str(&mime).unwrap_or(HeaderValue::from_static("application/octet-stream")))], data).into_response()),
        None => Err(ApiError::not_found("no proof for this payment attempt")),
    }
}

/// List ticket payments (append-only ledger). Filter `source=online` for online payments.
#[utoipa::path(get, path = "/v1/ticket-payments", tag = "pay",
    params(("sale_id" = Option<Uuid>, Query, description = "Filter by sale"), ("source" = Option<String>, Query, description = "counter or online")),
    responses((status = 200, body = Vec<TicketPayment>)), security(("bearer_auth" = [])))]
pub async fn list_ticket_payments(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<Vec<TicketPayment>>, ApiError> {
    let sale_id = match q.get("sale_id").filter(|s| !s.is_empty()) {
        Some(raw) => Some(Uuid::parse_str(raw).map_err(|_| ApiError::validation("invalid sale_id"))?),
        None => None,
    };
    let source = q.get("source").map(|s| s.trim()).filter(|s| matches!(*s, "counter" | "online"));
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = pay::list_ticket_payments(&mut tx, tenant.business_id, sale_id, source, 200).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// List in-app notifications (payment events, ...).
#[utoipa::path(get, path = "/v1/notifications", tag = "pay",
    responses((status = 200, body = Vec<Notification>)), security(("bearer_auth" = [])))]
pub async fn list_notifications(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<Notification>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = pay::list_notifications(&mut tx, tenant.business_id, 50).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Mark all notifications as read.
#[utoipa::path(post, path = "/v1/notifications/read-all", tag = "pay",
    responses((status = 200)), security(("bearer_auth" = [])))]
pub async fn read_all_notifications(State(state): State<AppState>, tenant: Tenant) -> Result<Json<serde_json::Value>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let updated = pay::mark_notifications_read(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    Ok(Json(serde_json::json!({"updated": updated})))
}

/// Reprint audit input.
#[derive(Debug, Clone, Default, Deserialize, ToSchema)]
pub struct ReprintInput {
    /// Output format (`html`, `raster`, `text`, `pdf`).
    #[serde(default)]
    pub format: Option<String>,
    /// Template id (`classique`, `compact`, `detaille`).
    #[serde(default)]
    pub template: Option<String>,
}

/// Record a ticket reprint (owner or cashier) in the audit log.
#[utoipa::path(post, path = "/v1/sales/{id}/reprint", tag = "sales", request_body = ReprintInput,
    responses((status = 204), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn log_reprint(
    State(state): State<AppState>,
    tenant: Tenant,
    Path(id): Path<Uuid>,
    Json(input): Json<ReprintInput>,
) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::PosSell)?;
    let format = input.format.unwrap_or_else(|| "html".to_string());
    let template = input.template.unwrap_or_else(|| "classique".to_string());
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM sales WHERE business_id = $1 AND id = $2)")
        .bind(tenant.business_id)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    if !exists {
        tx.rollback().await?;
        return Err(ApiError::not_found("sale not found"));
    }
    pay::log_reprint(&mut tx, tenant.business_id, Some(tenant.user_id), id, &format, &template).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Realtime business events (Server-Sent Events). Requires `Authorization: Bearer` and `X-Business-Id`.
pub async fn events(State(state): State<AppState>, tenant: Tenant) -> Response {
    let rx = state.events.subscribe();
    let business_id = tenant.business_id;
    let stream = BroadcastStream::new(rx).filter_map(move |item| {
        let event = match item {
            Ok(event) if event.business_id == business_id => event.payload,
            _ => return None,
        };
        Some(Ok::<_, std::convert::Infallible>(axum::response::sse::Event::default().json_data(event).unwrap_or_default()))
    });
    let sse = axum::response::Sse::new(stream).keep_alive(axum::response::sse::KeepAlive::new().interval(Duration::from_secs(25)));
    let mut response = sse.into_response();
    response.headers_mut().insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response.headers_mut().insert(HeaderName::from_static("x-accel-buffering"), HeaderValue::from_static("no"));
    response
}
