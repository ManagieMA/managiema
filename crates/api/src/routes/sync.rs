//! Offline sync endpoints and audit log.

use crate::error::{ApiError, Problem};
use crate::extract::Tenant;
use crate::state::AppState;
use axum::Json;
use axum::extract::{Query, State};
use chrono::Utc;
use managie_db::models::{AuditEntry, SyncChange};
pub use managie_db::sync::{SyncCommand, SyncCommandResult, SyncPushInput};
use managie_domain::permissions::Permission;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use utoipa::ToSchema;

/// Sync push response.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct SyncPushResponse {
    /// Per-command results in input order.
    pub results: Vec<SyncCommandResult>,
}

/// Push queued client commands (idempotent, versioned). Each command runs in its own transaction.
#[utoipa::path(post, path = "/v1/sync/push", tag = "sync", request_body = SyncPushInput,
    responses((status = 200, body = SyncPushResponse), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn push(State(state): State<AppState>, tenant: Tenant, Json(input): Json<SyncPushInput>) -> Result<Json<SyncPushResponse>, ApiError> {
    if input.commands.is_empty() {
        return Ok(Json(SyncPushResponse { results: vec![] }));
    }
    if input.commands.len() > 100 {
        return Err(ApiError::validation("at most 100 commands per push"));
    }
    let mut results = Vec::with_capacity(input.commands.len());
    let mut applied = 0_usize;
    let mut duplicates = 0_usize;
    let mut rejected = 0_usize;
    for cmd in &input.commands {
        if cmd.id.is_empty() || cmd.id.len() > 128 {
            results.push(SyncCommandResult::Rejected {
                id: cmd.id.chars().take(128).collect(),
                code: "invalid_command".to_string(),
                message: "command id must be 1..128 characters".to_string(),
            });
            rejected += 1;
            continue;
        }
        // Per-command permission check.
        let permission = match cmd.command_type.as_str() {
            "sale.create" => Permission::PosSell,
            "product.upsert" => Permission::ProductsWrite,
            "customer.upsert" => Permission::SalesCreate,
            "stock.adjustment" => Permission::StockAdjust,
            "payment.create" => Permission::PaymentsReceive,
            "document.issue" => Permission::InvoicesIssue,
            _ => Permission::PosSell,
        };
        if let Err(err) = tenant.require(permission) {
            results.push(SyncCommandResult::Rejected {
                id: cmd.id.clone(),
                code: err.code.to_string(),
                message: err.detail,
            });
            rejected += 1;
            continue;
        }
        let mut tx = state.db.begin_tenant(tenant.business_id).await?;
        match managie_db::sync::push_command(&mut tx, tenant.business_id, Some(tenant.user_id), Utc::now(), cmd).await {
            Ok(result) => {
                let is_rejected = matches!(result, SyncCommandResult::Rejected { .. });
                if is_rejected {
                    let _ = tx.rollback().await;
                    rejected += 1;
                } else {
                    if matches!(result, SyncCommandResult::Duplicate { .. }) {
                        duplicates += 1;
                    } else {
                        applied += 1;
                    }
                    tx.commit().await?;
                }
                results.push(result);
            }
            Err(err) => {
                let _ = tx.rollback().await;
                tracing::warn!(error = %err, command = %cmd.command_type, "sync command failed");
                results.push(SyncCommandResult::Rejected {
                    id: cmd.id.clone(),
                    code: "processing_failed".to_string(),
                    message: "command could not be processed".to_string(),
                });
                rejected += 1;
            }
        }
    }
    // Batch audit note in its own transaction.
    if applied + duplicates + rejected > 0 {
        let mut tx = state.db.begin_tenant(tenant.business_id).await?;
        let _ = managie_db::sync::note_push(&mut tx, tenant.business_id, Some(tenant.user_id), applied, duplicates, rejected).await;
        let _ = tx.commit().await;
    }
    state.metrics.record_sync_push();
    Ok(Json(SyncPushResponse { results }))
}

/// Pull response.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct SyncPullResponse {
    /// Next cursor (0 when no changes).
    pub cursor: i64,
    /// Ordered changes.
    pub changes: Vec<SyncChange>,
    /// Server time.
    pub server_time: chrono::DateTime<Utc>,
}

/// Pull tenant changes after a cursor (ordered per tenant).
#[utoipa::path(get, path = "/v1/sync/pull", tag = "sync",
    params(("cursor" = Option<i64>, Query, description = "Last seen cursor (default 0)"), ("limit" = Option<i64>, Query, description = "Max changes (default 200)")),
    responses((status = 200, body = SyncPullResponse)), security(("bearer_auth" = [])))]
pub async fn pull(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<SyncPullResponse>, ApiError> {
    let cursor = q.get("cursor").and_then(|v| v.parse::<i64>().ok()).unwrap_or(0).max(0);
    let limit = q.get("limit").and_then(|v| v.parse::<i64>().ok()).unwrap_or(200);
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let changes = managie_db::pull_changes(&mut tx, tenant.business_id, cursor, limit).await?;
    tx.commit().await?;
    let next = changes.last().map(|c| c.seq).unwrap_or(cursor);
    Ok(Json(SyncPullResponse { cursor: next, changes, server_time: Utc::now() }))
}

/// Audit log input query.
#[derive(Debug, Deserialize)]
pub struct AuditQuery {
    /// Max rows.
    pub limit: Option<i64>,
}

/// List audit log entries (newest first).
#[utoipa::path(get, path = "/v1/audit", tag = "audit",
    params(("limit" = Option<i64>, Query, description = "Max rows (1-500)")),
    responses((status = 200, body = Vec<AuditEntry>)), security(("bearer_auth" = [])))]
pub async fn audit_log(State(state): State<AppState>, tenant: Tenant, Query(q): Query<AuditQuery>) -> Result<Json<Vec<AuditEntry>>, ApiError> {
    tenant.require(Permission::AuditRead)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = managie_db::list_audit(&mut tx, tenant.business_id, q.limit.unwrap_or(100)).await?;
    tx.commit().await?;
    Ok(Json(rows))
}
