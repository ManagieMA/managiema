//! PostgreSQL persistence layer.
//!
//! Tenant-scoped tables have forced RLS. Every tenant transaction runs
//! `SELECT set_config('app.tenant_id', $1, true)` so the database enforces
//! isolation even if an application query forgets a filter.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

pub mod auth;
pub mod billing;
pub mod cash;
pub mod catalog;
pub mod demo;
pub mod documents;
pub mod models;
pub mod pay;
pub mod reports;
pub mod sales;
pub mod sync;

use models::{AuditEntry, Business, SyncChange};
use sha2::{Digest, Sha256};
use sqlx::postgres::PgPoolOptions;
use sqlx::{PgConnection, PgPool, Postgres, Row, Transaction};
use uuid::Uuid;

/// Maximum number of connections in the API pool.
pub const DEFAULT_MAX_CONNECTIONS: u32 = 10;

/// Wrapper around the PostgreSQL pool.
#[derive(Clone)]
pub struct Db {
    pool: PgPool,
}

impl Db {
    /// Connect to PostgreSQL.
    pub async fn connect(database_url: &str, max_connections: u32) -> Result<Self, sqlx::Error> {
        let pool = PgPoolOptions::new()
            .max_connections(max_connections.max(1))
            .connect(database_url)
            .await?;
        Ok(Self { pool })
    }

    /// Raw pool access (for jobs and health checks).
    #[must_use]
    pub fn pool(&self) -> &PgPool {
        &self.pool
    }

    /// Run embedded forward-only migrations.
    pub async fn migrate(&self) -> Result<(), sqlx::migrate::MigrateError> {
        sqlx::migrate!("./migrations").run(&self.pool).await
    }

    /// Begin a transaction scoped to one tenant (RLS active).
    pub async fn begin_tenant(
        &self,
        business_id: Uuid,
    ) -> Result<Transaction<'static, Postgres>, sqlx::Error> {
        begin_tenant_tx(&self.pool, business_id).await
    }

    /// Begin a transaction scoped to one tenant with purge mode enabled.
    /// Only used for demo resets and account deletion.
    pub async fn begin_purge(
        &self,
        business_id: Uuid,
    ) -> Result<Transaction<'static, Postgres>, sqlx::Error> {
        begin_purge_tx(&self.pool, business_id).await
    }

    /// Check database connectivity.
    pub async fn ping(&self) -> Result<(), sqlx::Error> {
        sqlx::query("SELECT 1").execute(&self.pool).await?;
        Ok(())
    }
}

/// Begin a tenant-scoped transaction on a pool (RLS active via `app.tenant_id`).
pub async fn begin_tenant_tx(
    pool: &PgPool,
    business_id: Uuid,
) -> Result<Transaction<'static, Postgres>, sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("SELECT set_config('app.tenant_id', $1, true)")
        .bind(business_id.to_string())
        .execute(&mut *tx)
        .await?;
    Ok(tx)
}

/// Begin a tenant-scoped transaction with purge mode enabled (demo reset/account deletion only).
pub async fn begin_purge_tx(
    pool: &PgPool,
    business_id: Uuid,
) -> Result<Transaction<'static, Postgres>, sqlx::Error> {
    let mut tx = begin_tenant_tx(pool, business_id).await?;
    sqlx::query("SELECT set_config('app.allow_purge', 'on', true)")
        .execute(&mut *tx)
        .await?;
    Ok(tx)
}

/// Lock the business row to serialize stock/document/payment mutations per tenant.
pub async fn lock_business(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<Business, sqlx::Error> {
    let row = sqlx::query_as::<_, Business>("SELECT * FROM businesses WHERE id = $1 FOR UPDATE")
        .bind(business_id)
        .fetch_one(conn)
        .await?;
    Ok(row)
}

/// Round-trip a JSON value helper used by audit and sync payloads.
#[must_use]
pub fn json_value<T: serde::Serialize>(value: &T) -> serde_json::Value {
    serde_json::to_value(value).unwrap_or(serde_json::Value::Null)
}

/// Append a tamper-evident audit row (hash-chained per business).
/// The caller must already hold the business row lock in this transaction.
pub async fn audit(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor_user_id: Option<Uuid>,
    action: &str,
    entity: &str,
    entity_id: Option<&str>,
    payload: &serde_json::Value,
) -> Result<(), sqlx::Error> {
    let previous: Option<String> = sqlx::query_scalar(
        "SELECT hash FROM audit_log WHERE business_id = $1 ORDER BY id DESC LIMIT 1",
    )
    .bind(business_id)
    .fetch_optional(&mut *conn)
    .await?;
    let prev_hash = previous.unwrap_or_else(|| "genesis".to_string());
    let payload_text = payload.to_string();
    let mut hasher = Sha256::new();
    hasher.update(prev_hash.as_bytes());
    hasher.update(b"|");
    hasher.update(action.as_bytes());
    hasher.update(b"|");
    hasher.update(entity.as_bytes());
    hasher.update(b"|");
    hasher.update(entity_id.unwrap_or("").as_bytes());
    hasher.update(b"|");
    hasher.update(payload_text.as_bytes());
    let hash = hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect::<String>();
    sqlx::query(
        "INSERT INTO audit_log (business_id, actor_user_id, action, entity, entity_id, payload, prev_hash, hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(business_id)
    .bind(actor_user_id)
    .bind(action)
    .bind(entity)
    .bind(entity_id)
    .bind(payload)
    .bind(prev_hash)
    .bind(hash)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// Record a change for `GET /v1/sync/pull`.
pub async fn record_sync_change(
    conn: &mut PgConnection,
    business_id: Uuid,
    entity: &str,
    entity_id: Option<Uuid>,
    op: &str,
    payload: &serde_json::Value,
) -> Result<i64, sqlx::Error> {
    let row = sqlx::query(
        "INSERT INTO sync_changes (business_id, entity, entity_id, op, payload)
         VALUES ($1, $2, $3, $4, $5) RETURNING seq",
    )
    .bind(business_id)
    .bind(entity)
    .bind(entity_id)
    .bind(op)
    .bind(payload)
    .fetch_one(&mut *conn)
    .await?;
    row.try_get("seq")
}

/// List audit entries (newest last, paginated from `after_id`).
pub async fn list_audit(
    conn: &mut PgConnection,
    business_id: Uuid,
    limit: i64,
) -> Result<Vec<AuditEntry>, sqlx::Error> {
    sqlx::query_as::<_, AuditEntry>(
        "SELECT business_id, id, at, actor_user_id, action, entity, entity_id, payload, prev_hash, hash
         FROM audit_log WHERE business_id = $1 ORDER BY id DESC LIMIT $2",
    )
    .bind(business_id)
    .bind(limit.clamp(1, 500))
    .fetch_all(&mut *conn)
    .await
}

/// Pull sync changes after a cursor.
pub async fn pull_changes(
    conn: &mut PgConnection,
    business_id: Uuid,
    cursor: i64,
    limit: i64,
) -> Result<Vec<SyncChange>, sqlx::Error> {
    sqlx::query_as::<_, SyncChange>(
        "SELECT business_id, seq, at, entity, entity_id, op, payload
         FROM sync_changes WHERE business_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3",
    )
    .bind(business_id)
    .bind(cursor)
    .bind(limit.clamp(1, 1000))
    .fetch_all(&mut *conn)
    .await
}

/// Verify the audit hash chain for a business. Returns the first broken id, if any.
pub async fn verify_audit_chain(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<Option<i64>, sqlx::Error> {
    let rows = sqlx::query_as::<_, AuditEntry>(
        "SELECT business_id, id, at, actor_user_id, action, entity, entity_id, payload, prev_hash, hash
         FROM audit_log WHERE business_id = $1 ORDER BY id ASC",
    )
    .bind(business_id)
    .fetch_all(&mut *conn)
    .await?;
    let mut expected_prev = "genesis".to_string();
    for row in rows {
        if row.prev_hash != expected_prev {
            return Ok(Some(row.id));
        }
        let payload_text = row.payload.to_string();
        let mut hasher = Sha256::new();
        hasher.update(row.prev_hash.as_bytes());
        hasher.update(b"|");
        hasher.update(row.action.as_bytes());
        hasher.update(b"|");
        hasher.update(row.entity.as_bytes());
        hasher.update(b"|");
        hasher.update(row.entity_id.as_deref().unwrap_or("").as_bytes());
        hasher.update(b"|");
        hasher.update(payload_text.as_bytes());
        let recomputed = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect::<String>();
        if recomputed != row.hash {
            return Ok(Some(row.id));
        }
        expected_prev = row.hash;
    }
    Ok(None)
}
