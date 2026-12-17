//! Sales, payments and cash-register routes.

use crate::error::{ApiError, Problem};
use crate::extract::Tenant;
use crate::state::AppState;
use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::{HeaderMap, StatusCode};
use chrono::{DateTime, Utc};
use managie_db::cash::{self, CashMovement, CashMovementInput, CashSession, CloseSessionInput, OpenSessionInput, ZReport};
use managie_db::models::{Payment, SaleDetail};
use managie_db::sales::{self, PaymentInput, PaymentResult, SaleInput, SaleTicket};
use managie_domain::permissions::Permission;
use serde::Deserialize;
use std::collections::HashMap;
use utoipa::ToSchema;
use uuid::Uuid;

fn parse_time(q: &HashMap<String, String>, key: &str) -> Result<Option<DateTime<Utc>>, ApiError> {
    match q.get(key).map(|s| s.trim()).filter(|s| !s.is_empty()) {
        None => Ok(None),
        Some(raw) => DateTime::parse_from_rfc3339(raw)
            .map(|dt| Some(dt.with_timezone(&Utc)))
            .map_err(|_| ApiError::validation(format!("{key} must be an RFC 3339 timestamp"))),
    }
}

/// Create a sale at the POS (split payments, credit, automatic invoice).
#[utoipa::path(post, path = "/v1/sales", tag = "sales", request_body = SaleInput,
    responses((status = 201, body = SaleDetail), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_sale(
    State(state): State<AppState>,
    tenant: Tenant,
    headers: HeaderMap,
    Json(mut input): Json<SaleInput>,
) -> Result<(StatusCode, Json<SaleDetail>), ApiError> {
    tenant.require(Permission::PosSell)?;
    if let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) {
        if !key.trim().is_empty() {
            input.idempotency_key = Some(key.trim().chars().take(128).collect());
        }
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let now = Utc::now();
    match sales::create_sale_locked(&mut tx, &business, Some(tenant.user_id), now, &input).await? {
        Ok(detail) => {
            tx.commit().await?;
            state.metrics.record_sale();
            Ok((StatusCode::CREATED, Json(detail)))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// List sales.
#[utoipa::path(get, path = "/v1/sales", tag = "sales",
    params(("from" = Option<String>, Query, description = "RFC 3339 start"), ("to" = Option<String>, Query, description = "RFC 3339 end"), ("limit" = Option<i64>, Query, description = "Max rows")),
    responses((status = 200, body = Vec<SaleDetail>)), security(("bearer_auth" = [])))]
pub async fn list_sales(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<Vec<SaleDetail>>, ApiError> {
    let from = parse_time(&q, "from")?;
    let to = parse_time(&q, "to")?;
    let limit = q.get("limit").and_then(|v| v.parse::<i64>().ok()).unwrap_or(100);
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = sales::list_sales(&mut tx, tenant.business_id, from, to, limit).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Get one sale with lines, payments and invoice link.
#[utoipa::path(get, path = "/v1/sales/{id}", tag = "sales", responses((status = 200, body = SaleDetail), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn get_sale(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<SaleDetail>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let row = sales::get_sale(&mut tx, tenant.business_id, id).await?.ok_or_else(|| ApiError::not_found("sale not found"))?;
    tx.commit().await?;
    Ok(Json(row))
}

/// Ticket payload for printing / sharing a sale.
#[utoipa::path(get, path = "/v1/sales/{id}/ticket", tag = "sales", responses((status = 200, body = SaleTicket), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn get_ticket(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<SaleTicket>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let ticket = sales::get_sale_ticket(&mut tx, &business, id).await?.ok_or_else(|| ApiError::not_found("sale not found"))?;
    tx.commit().await?;
    Ok(Json(ticket))
}

/// Record a customer payment (FIFO allocation to issued invoices).
#[utoipa::path(post, path = "/v1/payments", tag = "payments", request_body = PaymentInput,
    responses((status = 201, body = PaymentResult), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_payment(
    State(state): State<AppState>,
    tenant: Tenant,
    headers: HeaderMap,
    Json(mut input): Json<PaymentInput>,
) -> Result<(StatusCode, Json<PaymentResult>), ApiError> {
    tenant.require(Permission::PaymentsReceive)?;
    if let Some(key) = headers.get("idempotency-key").and_then(|v| v.to_str().ok()) {
        if !key.trim().is_empty() {
            input.idempotency_key = Some(key.trim().chars().take(128).collect());
        }
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    match sales::record_payment_locked(&mut tx, tenant.business_id, Some(tenant.user_id), Utc::now(), &input).await? {
        Ok(result) => {
            tx.commit().await?;
            Ok((StatusCode::CREATED, Json(result)))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// List payments.
#[utoipa::path(get, path = "/v1/payments", tag = "payments",
    params(("customer_id" = Option<Uuid>, Query, description = "Filter by customer"), ("limit" = Option<i64>, Query, description = "Max rows")),
    responses((status = 200, body = Vec<Payment>)), security(("bearer_auth" = [])))]
pub async fn list_payments(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<Vec<Payment>>, ApiError> {
    let customer_id = match q.get("customer_id").filter(|s| !s.is_empty()) {
        Some(raw) => Some(Uuid::parse_str(raw).map_err(|_| ApiError::validation("invalid customer_id"))?),
        None => None,
    };
    let limit = q.get("limit").and_then(|v| v.parse::<i64>().ok()).unwrap_or(100);
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = sales::list_payments(&mut tx, tenant.business_id, customer_id, limit).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

// ---------- Cash ----------

/// Current open cash session.
#[utoipa::path(get, path = "/v1/cash/session", tag = "cash", responses((status = 200, body = Option<CashSession>)), security(("bearer_auth" = [])))]
pub async fn current_session(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Option<CashSession>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let session = cash::get_open_session(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    Ok(Json(session))
}

/// List cash sessions.
#[utoipa::path(get, path = "/v1/cash/sessions", tag = "cash", responses((status = 200, body = Vec<CashSession>)), security(("bearer_auth" = [])))]
pub async fn list_sessions(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<CashSession>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = cash::list_sessions(&mut tx, tenant.business_id, 50).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Open a cash session.
#[utoipa::path(post, path = "/v1/cash/sessions", tag = "cash", request_body = OpenSessionInput,
    responses((status = 201, body = CashSession), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn open_session(State(state): State<AppState>, tenant: Tenant, Json(input): Json<OpenSessionInput>) -> Result<(StatusCode, Json<CashSession>), ApiError> {
    tenant.require(Permission::CashOpen)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    match cash::open_session(&mut tx, tenant.business_id, tenant.user_id, Utc::now(), &input).await? {
        Ok(session) => {
            tx.commit().await?;
            Ok((StatusCode::CREATED, Json(session)))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// Add a cash in/out movement.
#[utoipa::path(post, path = "/v1/cash/movements", tag = "cash", request_body = CashMovementInput,
    responses((status = 201, body = CashMovement), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn add_cash_movement(State(state): State<AppState>, tenant: Tenant, Json(input): Json<CashMovementInput>) -> Result<(StatusCode, Json<CashMovement>), ApiError> {
    if !tenant.role.can_pos_or_cash() {
        tenant.require(Permission::PosSell)?;
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    match cash::add_cash_movement(&mut tx, tenant.business_id, tenant.user_id, Utc::now(), &input).await? {
        Ok(movement) => {
            tx.commit().await?;
            Ok((StatusCode::CREATED, Json(movement)))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// Z report for a session.
#[utoipa::path(get, path = "/v1/cash/sessions/{id}/zreport", tag = "cash", responses((status = 200, body = ZReport), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn z_report(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<ZReport>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let report = cash::z_report(&mut tx, tenant.business_id, id).await?.ok_or_else(|| ApiError::not_found("cash session not found"))?;
    tx.commit().await?;
    Ok(Json(report))
}

/// Close the open cash session (or a given one) and return the Z report.
#[utoipa::path(post, path = "/v1/cash/sessions/{id}/close", tag = "cash", request_body = CloseSessionInput,
    responses((status = 200, body = ZReport), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn close_session(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>, Json(input): Json<CloseSessionInput>) -> Result<Json<ZReport>, ApiError> {
    tenant.require(Permission::CashClose)?;
    if input.counted_cash < 0 {
        return Err(ApiError::validation("counted_cash must be non-negative"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    match cash::close_session(&mut tx, tenant.business_id, tenant.user_id, Utc::now(), Some(id), &input).await? {
        Ok(report) => {
            tx.commit().await?;
            Ok(Json(report))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// Close the current open cash session.
#[utoipa::path(post, path = "/v1/cash/sessions/close", tag = "cash", request_body = CloseSessionInput,
    responses((status = 200, body = ZReport), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn close_current_session(State(state): State<AppState>, tenant: Tenant, Json(input): Json<CloseSessionInput>) -> Result<Json<ZReport>, ApiError> {
    tenant.require(Permission::CashClose)?;
    if input.counted_cash < 0 {
        return Err(ApiError::validation("counted_cash must be non-negative"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    match cash::close_session(&mut tx, tenant.business_id, tenant.user_id, Utc::now(), None, &input).await? {
        Ok(report) => {
            tx.commit().await?;
            Ok(Json(report))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

trait RoleExt {
    fn can_pos_or_cash(&self) -> bool;
}

impl RoleExt for managie_domain::permissions::Role {
    fn can_pos_or_cash(&self) -> bool {
        managie_domain::permissions::can(*self, Permission::CashOpen) || managie_domain::permissions::can(*self, Permission::PosSell)
    }
}
