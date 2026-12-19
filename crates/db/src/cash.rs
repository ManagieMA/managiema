//! Cash register sessions and the Z report.

use crate::audit;
pub use crate::models::{CashMovement, CashSession};
use crate::record_sync_change;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection, Row};
use utoipa::ToSchema;
use uuid::Uuid;

/// Open session input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct OpenSessionInput {
    /// Opening float in centimes.
    #[serde(default)]
    pub opening_float: i64,
}

/// Cash in/out input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CashMovementInput {
    /// `in` or `out`.
    pub kind: String,
    /// Amount in centimes (positive).
    pub amount: i64,
    /// Reason.
    #[serde(default)]
    pub reason: Option<String>,
}

/// Close session input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CloseSessionInput {
    /// Counted cash in the drawer.
    pub counted_cash: i64,
    /// Notes.
    #[serde(default)]
    pub notes: Option<String>,
}

/// Totals per payment method in a Z report.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct MethodTotal {
    /// Payment method.
    pub method: String,
    /// Number of sale tenders.
    pub count: i64,
    /// Total amount.
    pub amount: i64,
}

/// Z report for a cash session.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ZReport {
    /// Session row.
    pub session: CashSession,
    /// Number of sales in the session.
    pub sales_count: i64,
    /// Total sales (TTC).
    pub sales_total: i64,
    /// Total net (HT).
    pub sales_net: i64,
    /// Total TVA.
    pub sales_tax: i64,
    /// Totals by payment method.
    pub by_method: Vec<MethodTotal>,
    /// Cash in/out movements.
    pub cash_movements: Vec<CashMovement>,
    /// Total cash in.
    pub cash_in: i64,
    /// Total cash out.
    pub cash_out: i64,
    /// Cash from sales.
    pub cash_sales: i64,
    /// Expected cash in drawer.
    pub expected_cash: i64,
    /// Difference (counted - expected) when closed.
    pub difference: Option<i64>,
}

/// Combine sale tender totals with customer payment totals by method (sorted by method).
fn merge_method_totals(mut base: Vec<MethodTotal>, extra: Vec<MethodTotal>) -> Vec<MethodTotal> {
    for item in extra {
        if let Some(existing) = base.iter_mut().find(|m| m.method == item.method) {
            existing.count += item.count;
            existing.amount += item.amount;
        } else {
            base.push(item);
        }
    }
    base.sort_by(|a, b| a.method.cmp(&b.method));
    base
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn z_report_merges_customer_payments_into_method_cash() {
        let sales = vec![MethodTotal { method: "cash".to_string(), count: 1, amount: 8000 }];
        let customer_payments = vec![MethodTotal { method: "cash".to_string(), count: 1, amount: 4000 }];
        let merged = merge_method_totals(sales, customer_payments);
        assert_eq!(merged.len(), 1);
        assert_eq!(merged[0].count, 2);
        assert_eq!(merged[0].amount, 12000);
    }

    #[test]
    fn z_report_keeps_distinct_methods_sorted() {
        let sales = vec![MethodTotal { method: "cash".to_string(), count: 1, amount: 8000 }];
        let customer_payments = vec![MethodTotal { method: "transfer".to_string(), count: 1, amount: 4000 }];
        let merged = merge_method_totals(sales, customer_payments);
        assert_eq!(merged.iter().map(|m| m.method.as_str()).collect::<Vec<_>>(), vec!["cash", "transfer"]);
    }
}

fn session_columns() -> &'static str {
    "business_id, id, opened_by, opened_at, opening_float, closed_by, closed_at, counted_cash, expected_cash, difference, status, notes"
}

/// Fetch the currently open cash session, if any.
pub async fn get_open_session(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<Option<CashSession>, sqlx::Error> {
    let query = format!(
        "SELECT {} FROM cash_sessions WHERE business_id = $1 AND status = 'open' LIMIT 1",
        session_columns()
    );
    sqlx::query_as::<_, CashSession>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .fetch_optional(conn)
        .await
}

/// Fetch a session by id.
pub async fn get_session(
    conn: &mut PgConnection,
    business_id: Uuid,
    id: Uuid,
) -> Result<Option<CashSession>, sqlx::Error> {
    let query = format!(
        "SELECT {} FROM cash_sessions WHERE business_id = $1 AND id = $2",
        session_columns()
    );
    sqlx::query_as::<_, CashSession>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(id)
        .fetch_optional(conn)
        .await
}

/// Open a cash session (one open session per business).
pub async fn open_session(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Uuid,
    now: DateTime<Utc>,
    input: &OpenSessionInput,
) -> Result<Result<CashSession, String>, sqlx::Error> {
    if input.opening_float < 0 {
        return Ok(Err("opening float must be non-negative".to_string()));
    }
    if get_open_session(conn, business_id).await?.is_some() {
        return Ok(Err("a cash session is already open".to_string()));
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO cash_sessions (business_id, id, opened_by, opened_at, opening_float, status)
         VALUES ($1,$2,$3,$4,$5,'open')",
    )
    .bind(business_id)
    .bind(id)
    .bind(actor)
    .bind(now)
    .bind(input.opening_float)
    .execute(&mut *conn)
    .await?;
    audit(conn, business_id, Some(actor), "cash.opened", "cash_session", Some(&id.to_string()), &serde_json::json!({"opening_float": input.opening_float})).await?;
    let session = get_session(conn, business_id, id).await?.expect("inserted session");
    record_sync_change(conn, business_id, "cash_session", Some(id), "upsert", &crate::json_value(&session)).await?;
    Ok(Ok(session))
}

/// Add a cash in/out movement to the open session.
pub async fn add_cash_movement(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Uuid,
    now: DateTime<Utc>,
    input: &CashMovementInput,
) -> Result<Result<CashMovement, String>, sqlx::Error> {
    if !matches!(input.kind.as_str(), "in" | "out") {
        return Ok(Err("kind must be 'in' or 'out'".to_string()));
    }
    if input.amount <= 0 {
        return Ok(Err("amount must be positive".to_string()));
    }
    let Some(session) = get_open_session(conn, business_id).await? else {
        return Ok(Err("no open cash session".to_string()));
    };
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO cash_movements (business_id, id, session_id, at, kind, amount, reason, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
    )
    .bind(business_id)
    .bind(id)
    .bind(session.id)
    .bind(now)
    .bind(&input.kind)
    .bind(input.amount)
    .bind(&input.reason)
    .bind(actor)
    .execute(&mut *conn)
    .await?;
    audit(conn, business_id, Some(actor), "cash.movement", "cash_session", Some(&session.id.to_string()), &serde_json::json!({"kind": input.kind, "amount": input.amount})).await?;
    let movement = sqlx::query_as::<_, CashMovement>(
        "SELECT * FROM cash_movements WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(id)
    .fetch_one(&mut *conn)
    .await?;
    Ok(Ok(movement))
}

/// Compute the Z report for a session.
pub async fn z_report(
    conn: &mut PgConnection,
    business_id: Uuid,
    session_id: Uuid,
) -> Result<Option<ZReport>, sqlx::Error> {
    let Some(session) = get_session(conn, business_id, session_id).await? else {
        return Ok(None);
    };
    let totals = sqlx::query(
        "SELECT COUNT(*)::bigint AS sales_count, COALESCE(SUM(total),0)::bigint AS sales_total,
                COALESCE(SUM(subtotal),0)::bigint AS sales_net, COALESCE(SUM(tax),0)::bigint AS sales_tax
         FROM sales WHERE business_id = $1 AND cash_session_id = $2",
    )
    .bind(business_id)
    .bind(session_id)
    .fetch_one(&mut *conn)
    .await?;
    let sale_methods = sqlx::query_as::<_, MethodTotal>(
        "SELECT sp.method, COUNT(*)::bigint AS count, COALESCE(SUM(sp.amount),0)::bigint AS amount
         FROM sale_payments sp JOIN sales s ON s.business_id = sp.business_id AND s.id = sp.sale_id
         WHERE sp.business_id = $1 AND s.cash_session_id = $2
         GROUP BY sp.method ORDER BY sp.method",
    )
    .bind(business_id)
    .bind(session_id)
    .fetch_all(&mut *conn)
    .await?;
    // Customer credit payments received in cash during this session are cash-in for the drawer.
    let payment_methods = sqlx::query_as::<_, MethodTotal>(
        "SELECT method, COUNT(*)::bigint AS count, COALESCE(SUM(amount),0)::bigint AS amount
         FROM payments WHERE business_id = $1 AND cash_session_id = $2
         GROUP BY method ORDER BY method",
    )
    .bind(business_id)
    .bind(session_id)
    .fetch_all(&mut *conn)
    .await?;
    let by_method = merge_method_totals(sale_methods, payment_methods);
    let cash_movements = sqlx::query_as::<_, CashMovement>(
        "SELECT * FROM cash_movements WHERE business_id = $1 AND session_id = $2 ORDER BY at, id",
    )
    .bind(business_id)
    .bind(session_id)
    .fetch_all(&mut *conn)
    .await?;
    let cash_in: i64 = cash_movements.iter().filter(|m| m.kind == "in").map(|m| m.amount).sum();
    let cash_out: i64 = cash_movements.iter().filter(|m| m.kind == "out").map(|m| m.amount).sum();
    let cash_sales: i64 = by_method
        .iter()
        .filter(|m| m.method == "cash")
        .map(|m| m.amount)
        .sum();
    let expected_cash = session.opening_float + cash_sales + cash_in - cash_out;
    Ok(Some(ZReport {
        session,
        sales_count: totals.get("sales_count"),
        sales_total: totals.get("sales_total"),
        sales_net: totals.get("sales_net"),
        sales_tax: totals.get("sales_tax"),
        by_method,
        cash_movements,
        cash_in,
        cash_out,
        cash_sales,
        expected_cash,
        difference: None,
    }))
}

/// Close the open session (or a specific one) with a counted cash amount.
pub async fn close_session(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Uuid,
    now: DateTime<Utc>,
    session_id: Option<Uuid>,
    input: &CloseSessionInput,
) -> Result<Result<ZReport, String>, sqlx::Error> {
    let session = match session_id {
        Some(id) => get_session(conn, business_id, id).await?,
        None => get_open_session(conn, business_id).await?,
    };
    let Some(session) = session else {
        return Ok(Err("no open cash session".to_string()));
    };
    if session.status != "open" {
        return Ok(Err("cash session is already closed".to_string()));
    }
    let mut report = match z_report(conn, business_id, session.id).await? {
        Some(r) => r,
        None => return Ok(Err("cash session not found".to_string())),
    };
    let difference = input.counted_cash - report.expected_cash;
    sqlx::query(
        "UPDATE cash_sessions SET status = 'closed', closed_by = $3, closed_at = $4,
             counted_cash = $5, expected_cash = $6, difference = $7, notes = $8
         WHERE business_id = $1 AND id = $2 AND status = 'open'",
    )
    .bind(business_id)
    .bind(session.id)
    .bind(actor)
    .bind(now)
    .bind(input.counted_cash)
    .bind(report.expected_cash)
    .bind(difference)
    .bind(&input.notes)
    .execute(&mut *conn)
    .await?;
    report.session = get_session(conn, business_id, session.id).await?.unwrap_or(report.session);
    report.difference = Some(difference);
    audit(
        conn,
        business_id,
        Some(actor),
        "cash.closed",
        "cash_session",
        Some(&session.id.to_string()),
        &serde_json::json!({
            "expected_cash": report.expected_cash,
            "counted_cash": input.counted_cash,
            "difference": difference,
            "sales_total": report.sales_total
        }),
    )
    .await?;
    record_sync_change(conn, business_id, "cash_session", Some(session.id), "upsert", &crate::json_value(&report.session)).await?;
    Ok(Ok(report))
}

/// List closed sessions (history).
pub async fn list_sessions(
    conn: &mut PgConnection,
    business_id: Uuid,
    limit: i64,
) -> Result<Vec<CashSession>, sqlx::Error> {
    let query = format!(
        "SELECT {} FROM cash_sessions WHERE business_id = $1 ORDER BY opened_at DESC LIMIT $2",
        session_columns()
    );
    sqlx::query_as::<_, CashSession>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(limit.clamp(1, 200))
        .fetch_all(conn)
        .await
}
