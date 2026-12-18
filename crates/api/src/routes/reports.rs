//! Reports and accountant exports.

use crate::error::{ApiError, Problem};
use crate::extract::Tenant;
use crate::state::AppState;
use axum::Json;
use axum::extract::{Query, State};
use axum::http::header;
use axum::response::{IntoResponse, Response};
use chrono::{DateTime, NaiveDate, Utc};
use managie_db::reports::{AgeingReport, SummaryReport, TvaReport, ValuationReport};
use managie_domain::permissions::Permission;
use managie_domain::time::start_of_casablanca_day;
use serde_json::json;
use std::collections::HashMap;
use utoipa::ToSchema;

/// Parse a range bound: RFC 3339 instant, or `YYYY-MM-DD` meaning 00:00 Casablanca time on that date.
fn parse_bound(raw: &str, field: &str) -> Result<DateTime<Utc>, ApiError> {
    if let Ok(dt) = DateTime::parse_from_rfc3339(raw) {
        return Ok(dt.with_timezone(&Utc));
    }
    if let Ok(date) = NaiveDate::parse_from_str(raw, "%Y-%m-%d") {
        return managie_domain::time::start_of_casablanca_date(date)
            .ok_or_else(|| ApiError::validation(format!("{field} is out of range")));
    }
    Err(ApiError::validation(format!("{field} must be RFC 3339 or YYYY-MM-DD")))
}

fn parse_range(q: &HashMap<String, String>, default_days: i64) -> Result<(DateTime<Utc>, DateTime<Utc>), ApiError> {
    let now = Utc::now();
    let to = match q.get("to").filter(|s| !s.is_empty()) {
        Some(raw) => parse_bound(raw, "to")?,
        None => now + chrono::Duration::seconds(1),
    };
    let from = match q.get("from").filter(|s| !s.is_empty()) {
        Some(raw) => parse_bound(raw, "from")?,
        None => start_of_casablanca_day(now) - chrono::Duration::days(default_days.saturating_sub(1)),
    };
    if from >= to {
        return Err(ApiError::validation("from must be before to"));
    }
    if to - from > chrono::Duration::days(3660) {
        return Err(ApiError::validation("range too large (max 10 years)"));
    }
    Ok((from, to))
}

fn today(q: &HashMap<String, String>) -> Result<NaiveDate, ApiError> {
    match q.get("as_of").filter(|s| !s.is_empty()) {
        Some(raw) => NaiveDate::parse_from_str(raw, "%Y-%m-%d").map_err(|_| ApiError::validation("as_of must be YYYY-MM-DD")),
        None => {
            let parts = managie_domain::time::casablanca_parts(Utc::now());
            Ok(NaiveDate::from_ymd_opt(parts.year, parts.month, parts.day).unwrap_or_else(|| Utc::now().date_naive()))
        }
    }
}

/// Period summary (sales, daily series, payment methods, top products, margin).
#[utoipa::path(get, path = "/v1/reports/summary", tag = "reports",
    params(("from" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (default: start of today Casablanca)"), ("to" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (Casablanca day start, exclusive)")),
    responses((status = 200, body = SummaryReport)), security(("bearer_auth" = [])))]
pub async fn summary(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<SummaryReport>, ApiError> {
    tenant.require(Permission::ReportsRead)?;
    let (from, to) = parse_range(&q, 1)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let report = managie_db::reports::summary(&mut tx, tenant.business_id, from, to).await?;
    tx.commit().await?;
    Ok(Json(report))
}

/// TVA by rate.
#[utoipa::path(get, path = "/v1/reports/tva", tag = "reports",
    params(("from" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (Casablanca day start)"), ("to" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (Casablanca day start, exclusive)")),
    responses((status = 200, body = TvaReport)), security(("bearer_auth" = [])))]
pub async fn tva(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<TvaReport>, ApiError> {
    tenant.require(Permission::ReportsRead)?;
    let (from, to) = parse_range(&q, 30)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let report = managie_db::reports::tva_report(&mut tx, tenant.business_id, from, to).await?;
    tx.commit().await?;
    Ok(Json(report))
}

/// Stock valuation (CMUP).
#[utoipa::path(get, path = "/v1/reports/valuation", tag = "reports", responses((status = 200, body = ValuationReport)), security(("bearer_auth" = [])))]
pub async fn valuation(State(state): State<AppState>, tenant: Tenant) -> Result<Json<ValuationReport>, ApiError> {
    tenant.require(Permission::ReportsRead)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let report = managie_db::reports::valuation(&mut tx, tenant.business_id, business.allow_negative_stock).await?;
    tx.commit().await?;
    Ok(Json(report))
}

/// Ageing of customer invoices.
#[utoipa::path(get, path = "/v1/reports/ageing", tag = "reports",
    params(("as_of" = Option<String>, Query, description = "YYYY-MM-DD (default today Casablanca)")),
    responses((status = 200, body = AgeingReport)), security(("bearer_auth" = [])))]
pub async fn ageing(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<AgeingReport>, ApiError> {
    tenant.require(Permission::ReportsRead)?;
    let as_of = today(&q)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let report = managie_db::reports::ageing(&mut tx, tenant.business_id, as_of).await?;
    tx.commit().await?;
    Ok(Json(report))
}

/// Combined structured export (JSON): summary, TVA, ageing, valuation.
#[utoipa::path(get, path = "/v1/reports/export.json", tag = "reports",
    params(("from" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (Casablanca day start)"), ("to" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (Casablanca day start, exclusive)")),
    responses((status = 200)), security(("bearer_auth" = [])))]
pub async fn export_json(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<serde_json::Value>, ApiError> {
    tenant.require(Permission::ReportsExport)?;
    let (from, to) = parse_range(&q, 30)?;
    let as_of = today(&q)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let summary = managie_db::reports::summary(&mut tx, tenant.business_id, from, to).await?;
    let tva = managie_db::reports::tva_report(&mut tx, tenant.business_id, from, to).await?;
    let ageing = managie_db::reports::ageing(&mut tx, tenant.business_id, as_of).await?;
    let valuation = managie_db::reports::valuation(&mut tx, tenant.business_id, business.allow_negative_stock).await?;
    tx.commit().await?;
    Ok(Json(json!({
        "business": {"id": business.id, "name": business.name, "ice": business.ice, "currency": "MAD"},
        "generated_at": Utc::now(),
        "period": {"from": from, "to": to},
        "summary": summary,
        "tva": tva,
        "ageing": ageing,
        "valuation": valuation,
    })))
}

/// CSV export for accountants (`type` = sales, tva, ageing, stock). Formula-injection safe.
#[utoipa::path(get, path = "/v1/reports/export.csv", tag = "reports",
    params(("type" = String, Query, description = "sales, tva, ageing, stock"), ("from" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (Casablanca day start)"), ("to" = Option<String>, Query, description = "RFC 3339 instant or YYYY-MM-DD (Casablanca day start, exclusive)")),
    responses((status = 200), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn export_csv(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Response, ApiError> {
    tenant.require(Permission::ReportsExport)?;
    let kind = q.get("type").map(|s| s.as_str()).unwrap_or("sales");
    let (from, to) = parse_range(&q, 30)?;
    let as_of = today(&q)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let (csv, filename) = match kind {
        "sales" => (managie_db::reports::export_sales_csv(&mut tx, tenant.business_id, from, to).await?, "ventes.csv"),
        "tva" => (managie_db::reports::export_tva_csv(&mut tx, tenant.business_id, from, to).await?, "tva.csv"),
        "ageing" => (managie_db::reports::export_ageing_csv(&mut tx, tenant.business_id, as_of).await?, "balance-agee.csv"),
        "stock" => (managie_db::reports::export_stock_csv(&mut tx, tenant.business_id, business.allow_negative_stock).await?, "stock.csv"),
        other => return Err(ApiError::validation(format!("unknown export type: {other}"))),
    };
    tx.commit().await?;
    Ok((
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8".to_string()),
            (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{filename}\"")),
        ],
        csv,
    )
        .into_response())
}
