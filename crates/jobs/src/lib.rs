//! Postgres-backed job queue (`FOR UPDATE SKIP LOCKED`) with retries and a dead-letter state.
//! The outbox seam is the `enqueue` function so an external broker can replace it later.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

use serde_json::Value;
use sqlx::{PgPool, Row};
use std::time::Duration;
use uuid::Uuid;

/// A claimed job.
#[derive(Debug, Clone)]
pub struct Job {
    /// Job id.
    pub id: i64,
    /// Tenant scope (optional).
    pub business_id: Option<Uuid>,
    /// Job kind.
    pub kind: String,
    /// JSON payload.
    pub payload: Value,
    /// Attempts made including this one.
    pub attempts: i32,
    /// Maximum attempts before dead-lettering.
    pub max_attempts: i32,
}

/// Enqueue a job (transactional when a connection/transaction is passed).
pub async fn enqueue(
    pool: &PgPool,
    business_id: Option<Uuid>,
    kind: &str,
    payload: &Value,
) -> Result<i64, sqlx::Error> {
    let row = sqlx::query(
        "INSERT INTO jobs (business_id, kind, payload) VALUES ($1, $2, $3) RETURNING id",
    )
    .bind(business_id)
    .bind(kind)
    .bind(payload)
    .fetch_one(pool)
    .await?;
    row.try_get("id")
}

/// Claim the next runnable job, skipping locked rows.
pub async fn claim(pool: &PgPool) -> Result<Option<Job>, sqlx::Error> {
    let row = sqlx::query(
        r#"UPDATE jobs SET status = 'running', locked_at = now(), attempts = attempts + 1
           WHERE id = (
             SELECT id FROM jobs
             WHERE status = 'pending' AND run_at <= now()
             ORDER BY run_at, id
             FOR UPDATE SKIP LOCKED
             LIMIT 1
           )
           RETURNING id, business_id, kind, payload, attempts, max_attempts"#,
    )
    .fetch_optional(pool)
    .await?;
    Ok(row.map(|row| Job {
        id: row.get("id"),
        business_id: row.get("business_id"),
        kind: row.get("kind"),
        payload: row.get("payload"),
        attempts: row.get("attempts"),
        max_attempts: row.get("max_attempts"),
    }))
}

/// Mark a job done.
pub async fn complete(pool: &PgPool, id: i64) -> Result<(), sqlx::Error> {
    sqlx::query("UPDATE jobs SET status = 'done', locked_at = NULL WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Mark a job failed; retry with backoff until max attempts, then dead-letter.
pub async fn fail(pool: &PgPool, job: &Job, error: &str) -> Result<(), sqlx::Error> {
    if job.attempts >= job.max_attempts {
        sqlx::query(
            "UPDATE jobs SET status = 'dead', last_error = $2, locked_at = NULL WHERE id = $1",
        )
        .bind(job.id)
        .bind(error)
        .execute(pool)
        .await?;
    } else {
        let delay_seconds = 5_i64 * i64::from(job.attempts);
        sqlx::query(
            r#"UPDATE jobs SET status = 'pending', locked_at = NULL, last_error = $2,
               run_at = now() + ($3 || ' seconds')::interval WHERE id = $1"#,
        )
        .bind(job.id)
        .bind(error)
        .bind(delay_seconds.to_string())
        .execute(pool)
        .await?;
    }
    Ok(())
}

/// Requeue jobs stuck in `running` state (e.g. after a crash).
pub async fn recover_stale(pool: &PgPool, older_than: Duration) -> Result<u64, sqlx::Error> {
    let seconds = older_than.as_secs() as i64;
    let result = sqlx::query(
        r#"UPDATE jobs SET status = 'pending', locked_at = NULL
           WHERE status = 'running' AND locked_at < now() - ($1 || ' seconds')::interval"#,
    )
    .bind(seconds.to_string())
    .execute(pool)
    .await?;
    Ok(result.rows_affected())
}
