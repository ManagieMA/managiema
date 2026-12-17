//! Offline sync push processing: idempotent, versioned commands from client outboxes.

use crate::catalog::{self, CustomerInput, MovementInput, ProductInput};
use crate::documents;
use crate::sales::{self, PaymentInput, SaleInput};
use crate::{audit, lock_business};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

/// One queued client command.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SyncCommand {
    /// Client-generated command id (also used as idempotency key).
    pub id: String,
    /// Command type (`sale.create`, `product.upsert`, `customer.upsert`, `stock.adjustment`, `payment.create`).
    pub command_type: String,
    /// Client creation time.
    #[serde(default)]
    pub created_at: Option<DateTime<Utc>>,
    /// Command payload.
    pub payload: Value,
}

/// Sync push request.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SyncPushInput {
    /// Commands (max 100 per batch, enforced by the API).
    pub commands: Vec<SyncCommand>,
}

/// Per-command outcome.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum SyncCommandResult {
    /// Command applied.
    Applied {
        /// Command id.
        id: String,
        /// Result payload.
        result: Value,
    },
    /// Command was already applied earlier (replay).
    Duplicate {
        /// Command id.
        id: String,
        /// Stored result payload.
        result: Value,
    },
    /// Command rejected.
    Rejected {
        /// Command id.
        id: String,
        /// Error code.
        code: String,
        /// Human message.
        message: String,
    },
}

fn rejected(cmd: &SyncCommand, code: &str, message: impl Into<String>) -> SyncCommandResult {
    SyncCommandResult::Rejected {
        id: cmd.id.clone(),
        code: code.to_string(),
        message: message.into(),
    }
}

/// Process one command inside a tenant transaction. The caller commits.
pub async fn push_command(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    cmd: &SyncCommand,
) -> Result<SyncCommandResult, sqlx::Error> {
    match cmd.command_type.as_str() {
        "sale.create" => {
            let mut input: SaleInput = match serde_json::from_value(cmd.payload.clone()) {
                Ok(v) => v,
                Err(e) => return Ok(rejected(cmd, "invalid_payload", e.to_string())),
            };
            input.idempotency_key = Some(cmd.id.clone());
            if input.at.is_none() {
                input.at = cmd.created_at;
            }
            let business = lock_business(conn, business_id).await?;
            let existed: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM sales WHERE business_id = $1 AND idempotency_key = $2)",
            )
            .bind(business_id)
            .bind(&cmd.id)
            .fetch_one(&mut *conn)
            .await?;
            match sales::create_sale_locked(conn, &business, actor, now, &input).await? {
                Ok(detail) => Ok(if existed {
                    SyncCommandResult::Duplicate { id: cmd.id.clone(), result: crate::json_value(&detail) }
                } else {
                    SyncCommandResult::Applied { id: cmd.id.clone(), result: crate::json_value(&detail) }
                }),
                Err(message) => Ok(rejected(cmd, "sale_rejected", message)),
            }
        }
        "product.upsert" => {
            let input: ProductInput = match serde_json::from_value(cmd.payload.clone()) {
                Ok(v) => v,
                Err(e) => return Ok(rejected(cmd, "invalid_payload", e.to_string())),
            };
            let _business = lock_business(conn, business_id).await?;
            match catalog::upsert_product(conn, business_id, actor, &input).await? {
                Ok(product) => Ok(SyncCommandResult::Applied { id: cmd.id.clone(), result: crate::json_value(&product) }),
                Err(message) => Ok(rejected(cmd, "product_rejected", message)),
            }
        }
        "customer.upsert" => {
            let input: CustomerInput = match serde_json::from_value(cmd.payload.clone()) {
                Ok(v) => v,
                Err(e) => return Ok(rejected(cmd, "invalid_payload", e.to_string())),
            };
            let _business = lock_business(conn, business_id).await?;
            let customer = catalog::upsert_customer(conn, business_id, actor, &input).await?;
            Ok(SyncCommandResult::Applied { id: cmd.id.clone(), result: crate::json_value(&customer) })
        }
        "stock.adjustment" => {
            let input: MovementInput = match serde_json::from_value(cmd.payload.clone()) {
                Ok(v) => v,
                Err(e) => return Ok(rejected(cmd, "invalid_payload", e.to_string())),
            };
            let business = lock_business(conn, business_id).await?;
            let mut movement = match catalog::movement_from_input(&input, now, managie_domain::ledger::MovementKind::Adjustment) {
                Ok(m) => m,
                Err(e) => return Ok(rejected(cmd, "invalid_payload", e)),
            };
            movement.idempotency_key = Some(cmd.id.clone());
            match catalog::record_movement(conn, business_id, actor, business.allow_negative_stock, &movement).await? {
                Ok(inserted) => Ok(if inserted {
                    SyncCommandResult::Applied { id: cmd.id.clone(), result: crate::json_value(&movement) }
                } else {
                    SyncCommandResult::Duplicate { id: cmd.id.clone(), result: crate::json_value(&movement) }
                }),
                Err(message) => Ok(rejected(cmd, "stock_rejected", message)),
            }
        }
        "payment.create" => {
            let mut input: PaymentInput = match serde_json::from_value(cmd.payload.clone()) {
                Ok(v) => v,
                Err(e) => return Ok(rejected(cmd, "invalid_payload", e.to_string())),
            };
            input.idempotency_key = Some(cmd.id.clone());
            if input.at.is_none() {
                input.at = cmd.created_at;
            }
            let existed: bool = sqlx::query_scalar(
                "SELECT EXISTS(SELECT 1 FROM payments WHERE business_id = $1 AND idempotency_key = $2)",
            )
            .bind(business_id)
            .bind(&cmd.id)
            .fetch_one(&mut *conn)
            .await?;
            match sales::record_payment_locked(conn, business_id, actor, now, &input).await? {
                Ok(result) => Ok(if existed {
                    SyncCommandResult::Duplicate { id: cmd.id.clone(), result: crate::json_value(&result) }
                } else {
                    SyncCommandResult::Applied { id: cmd.id.clone(), result: crate::json_value(&result) }
                }),
                Err(message) => Ok(rejected(cmd, "payment_rejected", message)),
            }
        }
        "document.issue" => {
            let id: Uuid = match serde_json::from_value::<Uuid>(cmd.payload.clone()) {
                Ok(v) => v,
                Err(e) => return Ok(rejected(cmd, "invalid_payload", e.to_string())),
            };
            let _business = lock_business(conn, business_id).await?;
            match documents::issue_document_locked(conn, business_id, actor, now, id).await? {
                Ok(detail) => Ok(SyncCommandResult::Applied { id: cmd.id.clone(), result: crate::json_value(&detail) }),
                Err(message) => Ok(rejected(cmd, "document_rejected", message)),
            }
        }
        other => Ok(rejected(cmd, "unknown_command", format!("unknown command type: {other}"))),
    }
}

/// Record that a sync push batch happened (audit only).
pub async fn note_push(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    applied: usize,
    duplicates: usize,
    rejected: usize,
) -> Result<(), sqlx::Error> {
    audit(
        conn,
        business_id,
        actor,
        "sync.push",
        "sync",
        None,
        &serde_json::json!({"applied": applied, "duplicates": duplicates, "rejected": rejected}),
    )
    .await
}
