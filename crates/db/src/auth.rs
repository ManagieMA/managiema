//! Users, sessions, refresh tokens, businesses and memberships.

use crate::models::{Business, BusinessAccess, Membership, User};
use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgConnection, PgPool, Row};
use uuid::Uuid;

/// User row including the password hash (internal only).
#[derive(Debug, Clone)]
pub struct UserAuth {
    /// User id.
    pub id: Uuid,
    /// Email.
    pub email: String,
    /// Name.
    pub name: String,
    /// Argon2 PHC hash.
    pub password_hash: String,
}

/// Input to create a business.
#[derive(Debug, Clone, Default)]
pub struct NewBusiness {
    /// Trade name.
    pub name: String,
    /// Business type preset.
    pub business_type: String,
    /// Legal form.
    pub legal_form: Option<String>,
    /// Capital.
    pub capital: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// ICE.
    pub ice: Option<String>,
    /// IF.
    pub if_number: Option<String>,
    /// RC.
    pub rc: Option<String>,
    /// RC tribunal.
    pub rc_tribunal: Option<String>,
    /// Patente.
    pub patente: Option<String>,
    /// CNSS.
    pub cnss: Option<String>,
    /// RIB.
    pub rib: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Email.
    pub email: Option<String>,
    /// Subject to TVA.
    pub subject_to_tva: bool,
    /// Default tax mode.
    pub default_tax_mode: String,
    /// Allow negative stock.
    pub allow_negative_stock: bool,
    /// Credit sales policy: `off`, `warn` or `block` (empty keeps the existing/default `block`).
    pub credit_policy: String,
    /// Ticket payment provider: `manual` or `mock` (empty keeps the existing/default `manual`).
    pub pay_provider: String,
    /// Business-wide printing defaults (`None` keeps the existing value).
    pub print_settings: Option<serde_json::Value>,
    /// Default credit payment deadline in days (`None` or 0 keeps the existing/default 30).
    pub pay_deadline_days: Option<i32>,
    /// Demo tenant flag.
    pub is_demo: bool,
}

/// Outcome of consuming a refresh token.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RefreshOutcome {
    /// Token valid; a new refresh token must be issued for this session.
    Valid {
        /// Session id.
        session_id: Uuid,
    },
    /// Token was already used: session was revoked (reuse detection).
    Reuse,
    /// Unknown, expired or revoked token.
    Invalid,
}

/// Find an active user by email with password hash.
pub async fn find_user_by_email(pool: &PgPool, email: &str) -> Result<Option<UserAuth>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT id, email, name, password_hash FROM users
         WHERE lower(email) = lower($1) AND deleted_at IS NULL",
    )
    .bind(email)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(|r| UserAuth {
        id: r.get("id"),
        email: r.get("email"),
        name: r.get("name"),
        password_hash: r.get("password_hash"),
    }))
}

/// Find an active user by id with password hash (used for re-authentication).
pub async fn find_user_by_email_for_id(pool: &PgPool, id: Uuid) -> Result<Option<UserAuth>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT id, email, name, password_hash FROM users WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(|r| UserAuth {
        id: r.get("id"),
        email: r.get("email"),
        name: r.get("name"),
        password_hash: r.get("password_hash"),
    }))
}

/// Fetch a user profile.
pub async fn get_user(pool: &PgPool, id: Uuid) -> Result<Option<User>, sqlx::Error> {
    sqlx::query_as::<_, User>(
        "SELECT id, email, name, created_at FROM users WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Insert a user.
pub async fn insert_user(
    pool: &PgPool,
    id: Uuid,
    email: &str,
    name: &str,
    password_hash: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query("INSERT INTO users (id, email, name, password_hash) VALUES ($1, lower($2), $3, $4)")
        .bind(id)
        .bind(email)
        .bind(name)
        .bind(password_hash)
        .execute(pool)
        .await?;
    Ok(())
}

/// Soft-delete a user and revoke sessions.
pub async fn soft_delete_user(pool: &PgPool, user_id: Uuid) -> Result<(), sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("UPDATE users SET deleted_at = now(), updated_at = now() WHERE id = $1")
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "UPDATE refresh_tokens SET revoked_at = now() WHERE session_id IN (SELECT id FROM sessions WHERE user_id = $1) AND revoked_at IS NULL",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Create an access session (opaque token hash).
pub async fn create_session(
    pool: &PgPool,
    id: Uuid,
    user_id: Uuid,
    token_hash: &str,
    expires_at: DateTime<Utc>,
    ip: Option<&str>,
    user_agent: Option<&str>,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO sessions (id, user_id, token_hash, expires_at, ip, user_agent)
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(id)
    .bind(user_id)
    .bind(token_hash)
    .bind(expires_at)
    .bind(ip)
    .bind(user_agent)
    .execute(pool)
    .await?;
    Ok(())
}

/// Resolve an access token hash to a session and user when valid.
pub async fn find_session(
    pool: &PgPool,
    token_hash: &str,
    now: DateTime<Utc>,
) -> Result<Option<(Uuid, Uuid)>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT s.id AS session_id, s.user_id
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > $2
           AND u.deleted_at IS NULL",
    )
    .bind(token_hash)
    .bind(now)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(|r| (r.get("session_id"), r.get("user_id"))))
}

/// Revoke one session and its refresh tokens.
pub async fn revoke_session(pool: &PgPool, session_id: Uuid) -> Result<(), sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL")
        .bind(session_id)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "UPDATE refresh_tokens SET revoked_at = now() WHERE session_id = $1 AND revoked_at IS NULL",
    )
    .bind(session_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Create a refresh token for a session.
pub async fn create_refresh(
    pool: &PgPool,
    id: Uuid,
    session_id: Uuid,
    token_hash: &str,
    expires_at: DateTime<Utc>,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO refresh_tokens (id, session_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)",
    )
    .bind(id)
    .bind(session_id)
    .bind(token_hash)
    .bind(expires_at)
    .execute(pool)
    .await?;
    Ok(())
}

/// Consume a refresh token with rotation and reuse detection.
pub async fn consume_refresh(
    pool: &PgPool,
    token_hash: &str,
    now: DateTime<Utc>,
) -> Result<RefreshOutcome, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let row = sqlx::query(
        "SELECT rt.id, rt.session_id, rt.expires_at, rt.used_at, rt.revoked_at,
                s.revoked_at AS session_revoked_at, s.expires_at AS session_expires_at
         FROM refresh_tokens rt JOIN sessions s ON s.id = rt.session_id
         WHERE rt.token_hash = $1 FOR UPDATE OF rt",
    )
    .bind(token_hash)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(row) = row else {
        return Ok(RefreshOutcome::Invalid);
    };
    let session_id: Uuid = row.get("session_id");
    let used_at: Option<DateTime<Utc>> = row.get("used_at");
    let revoked_at: Option<DateTime<Utc>> = row.get("revoked_at");
    let session_revoked_at: Option<DateTime<Utc>> = row.get("session_revoked_at");
    let expires_at: DateTime<Utc> = row.get("expires_at");
    let session_expires_at: DateTime<Utc> = row.get("session_expires_at");
    if used_at.is_some() {
        // Reuse detected: revoke the whole session family.
        sqlx::query("UPDATE sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL")
            .bind(session_id)
            .execute(&mut *tx)
            .await?;
        sqlx::query("UPDATE refresh_tokens SET revoked_at = now() WHERE session_id = $1 AND revoked_at IS NULL")
            .bind(session_id)
            .execute(&mut *tx)
            .await?;
        tx.commit().await?;
        return Ok(RefreshOutcome::Reuse);
    }
    if revoked_at.is_some() || session_revoked_at.is_some() || expires_at <= now || session_expires_at <= now {
        return Ok(RefreshOutcome::Invalid);
    }
    sqlx::query("UPDATE refresh_tokens SET used_at = now() WHERE id = $1")
        .bind(row.get::<Uuid, _>("id"))
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(RefreshOutcome::Valid { session_id })
}

/// Rotate the session access token: revoke old session, create a new session id for the same user.
pub async fn session_user(pool: &PgPool, session_id: Uuid) -> Result<Option<Uuid>, sqlx::Error> {
    let row = sqlx::query("SELECT user_id FROM sessions WHERE id = $1")
        .bind(session_id)
        .fetch_optional(pool)
        .await?;
    Ok(row.map(|r| r.get("user_id")))
}

pub(crate) async fn seed_business_defaults(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<(), sqlx::Error> {
    let rates: [(&str, &str, i32, bool); 5] = [
        ("tva20", "TVA 20 %", 2000, false),
        ("tva14", "TVA 14 %", 1400, false),
        ("tva10", "TVA 10 %", 1000, false),
        ("tva7", "TVA 7 %", 700, false),
        ("exempt", "Exonéré", 0, true),
    ];
    for (id, label, bp, exempt) in rates {
        sqlx::query(
            "INSERT INTO tax_rates (business_id, id, effective_from, label, rate_bp, exempt)
             VALUES ($1, $2, DATE '2000-01-01', $3, $4, $5)
             ON CONFLICT DO NOTHING",
        )
        .bind(business_id)
        .bind(id)
        .bind(label)
        .bind(bp)
        .bind(exempt)
        .execute(&mut *conn)
        .await?;
    }
    let categories: [(&str, &str); 4] = [
        ("Épicerie", "مواد غذائية"),
        ("Boissons", "مشروبات"),
        ("Frais", "طازج"),
        ("Entretien", "منظفات"),
    ];
    for (name, name_ar) in categories {
        sqlx::query(
            "INSERT INTO categories (business_id, id, name, name_ar) VALUES ($1, $2, $3, $4)",
        )
        .bind(business_id)
        .bind(Uuid::now_v7())
        .bind(name)
        .bind(name_ar)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

async fn insert_business(
    conn: &mut PgConnection,
    business_id: Uuid,
    input: &NewBusiness,
) -> Result<Business, sqlx::Error> {
    let business_type = managie_domain::modules::BusinessType::parse(&input.business_type)
        .unwrap_or(managie_domain::modules::BusinessType::Epicerie);
    let modules: Vec<String> = business_type
        .default_modules()
        .iter()
        .map(|m| m.as_str().to_string())
        .collect();
    // RLS scope for the default tax rates and categories inserted right after the business row.
    sqlx::query("SELECT set_config('app.tenant_id', $1, true)")
        .bind(business_id.to_string())
        .execute(&mut *conn)
        .await?;
    sqlx::query(
        "INSERT INTO businesses (id, name, legal_form, capital, address, city, ice, if_number, rc, rc_tribunal,
             patente, cnss, rib, phone, email, subject_to_tva, business_type, modules,
             allow_negative_stock, default_tax_mode, credit_policy, is_demo, pay_provider, print_settings, pay_deadline_days)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)",
    )
    .bind(business_id)
    .bind(&input.name)
    .bind(&input.legal_form)
    .bind(&input.capital)
    .bind(&input.address)
    .bind(&input.city)
    .bind(&input.ice)
    .bind(&input.if_number)
    .bind(&input.rc)
    .bind(&input.rc_tribunal)
    .bind(&input.patente)
    .bind(&input.cnss)
    .bind(&input.rib)
    .bind(&input.phone)
    .bind(&input.email)
    .bind(input.subject_to_tva)
    .bind(business_type.as_str())
    .bind(&modules)
    .bind(input.allow_negative_stock)
    .bind(if input.default_tax_mode.is_empty() { "ttc" } else { input.default_tax_mode.as_str() })
    .bind(if input.credit_policy.is_empty() { "block" } else { input.credit_policy.as_str() })
    .bind(input.is_demo)
    .bind(if input.pay_provider.is_empty() { "manual" } else { input.pay_provider.as_str() })
    .bind(input.print_settings.clone().unwrap_or_else(|| serde_json::json!({})))
    .bind(input.pay_deadline_days.filter(|d| *d > 0).unwrap_or(30))
    .execute(&mut *conn)
    .await?;
    seed_business_defaults(conn, business_id).await?;
    let business = sqlx::query_as::<_, Business>("SELECT * FROM businesses WHERE id = $1")
        .bind(business_id)
        .fetch_one(&mut *conn)
        .await?;
    Ok(business)
}

/// Register a new user with their first business (owner). Transactional.
pub async fn register_user_with_business(
    pool: &PgPool,
    user_id: Uuid,
    business_id: Uuid,
    email: &str,
    name: &str,
    password_hash: &str,
    input: &NewBusiness,
) -> Result<(User, Business), sqlx::Error> {
    let mut tx = pool.begin().await?;
    sqlx::query("INSERT INTO users (id, email, name, password_hash) VALUES ($1, lower($2), $3, $4)")
        .bind(user_id)
        .bind(email)
        .bind(name)
        .bind(password_hash)
        .execute(&mut *tx)
        .await?;
    let business = insert_business(&mut tx, business_id, input).await?;
    sqlx::query("INSERT INTO memberships (business_id, user_id, role) VALUES ($1, $2, 'owner')")
        .bind(business_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    let user = sqlx::query_as::<_, User>(
        "SELECT id, email, name, created_at FROM users WHERE id = $1",
    )
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok((user, business))
}

/// Create an additional business for an existing user as owner.
pub async fn create_business_for_owner(
    pool: &PgPool,
    user_id: Uuid,
    business_id: Uuid,
    input: &NewBusiness,
) -> Result<Business, sqlx::Error> {
    let mut tx = pool.begin().await?;
    let business = insert_business(&mut tx, business_id, input).await?;
    sqlx::query("INSERT INTO memberships (business_id, user_id, role) VALUES ($1, $2, 'owner')")
        .bind(business_id)
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(business)
}

/// List businesses a user can access, with their role.
pub async fn list_businesses_for_user(
    pool: &PgPool,
    user_id: Uuid,
) -> Result<Vec<BusinessAccess>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT b.*, m.role, (m.pin_hash IS NOT NULL) AS has_pin
         FROM businesses b JOIN memberships m ON m.business_id = b.id
         WHERE m.user_id = $1 ORDER BY b.is_demo ASC, b.created_at ASC",
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    let mut out = Vec::new();
    for row in rows {
        let business: Business = Business::from_row(&row)?;
        out.push(BusinessAccess {
            business,
            role: row.get("role"),
            has_pin: row.get("has_pin"),
        });
    }
    Ok(out)
}

/// Get a membership (role, pin flag) for a user in a business.
pub async fn get_membership(
    pool: &PgPool,
    business_id: Uuid,
    user_id: Uuid,
) -> Result<Option<Membership>, sqlx::Error> {
    sqlx::query_as::<_, Membership>(
        "SELECT business_id, user_id, role, created_at, (pin_hash IS NOT NULL) AS has_pin
         FROM memberships WHERE business_id = $1 AND user_id = $2",
    )
    .bind(business_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
}

/// Update a business profile and settings (owner only checked by caller).
pub async fn update_business(
    pool: &PgPool,
    business_id: Uuid,
    input: &NewBusiness,
    modules: Option<Vec<String>>,
    invoice_prefix: Option<&str>,
    credit_policy: Option<&str>,
    pay_provider: Option<&str>,
    print_settings: Option<&serde_json::Value>,
    pay_deadline_days: Option<i32>,
) -> Result<Business, sqlx::Error> {
    sqlx::query(
        "UPDATE businesses SET name = $2, legal_form = $3, capital = $4, address = $5, city = $6,
             ice = $7, if_number = $8, rc = $9, rc_tribunal = $10, patente = $11, cnss = $12, rib = $13,
             phone = $14, email = $15, subject_to_tva = $16, default_tax_mode = $17,
             allow_negative_stock = $18, business_type = COALESCE(NULLIF($19, ''), business_type),
             modules = COALESCE($20, modules), invoice_prefix = COALESCE($21, invoice_prefix),
             credit_policy = COALESCE($22, credit_policy), pay_provider = COALESCE($23, pay_provider),
             print_settings = COALESCE($24, print_settings), pay_deadline_days = COALESCE($25, pay_deadline_days),
             updated_at = now()
         WHERE id = $1",
    )
    .bind(business_id)
    .bind(&input.name)
    .bind(&input.legal_form)
    .bind(&input.capital)
    .bind(&input.address)
    .bind(&input.city)
    .bind(&input.ice)
    .bind(&input.if_number)
    .bind(&input.rc)
    .bind(&input.rc_tribunal)
    .bind(&input.patente)
    .bind(&input.cnss)
    .bind(&input.rib)
    .bind(&input.phone)
    .bind(&input.email)
    .bind(input.subject_to_tva)
    .bind(if input.default_tax_mode.is_empty() { "ttc" } else { input.default_tax_mode.as_str() })
    .bind(input.allow_negative_stock)
    .bind(&input.business_type)
    .bind(modules)
    .bind(invoice_prefix)
    .bind(credit_policy)
    .bind(pay_provider)
    .bind(print_settings)
    .bind(pay_deadline_days)
    .execute(pool)
    .await?;
    sqlx::query_as::<_, Business>("SELECT * FROM businesses WHERE id = $1")
        .bind(business_id)
        .fetch_one(pool)
        .await
}

/// Get a business logo (MIME type + bytes). Call inside a tenant transaction (RLS).
pub async fn get_business_logo(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<Option<(String, Vec<u8>)>, sqlx::Error> {
    sqlx::query_as::<_, (String, Vec<u8>)>("SELECT mime, data FROM business_logos WHERE business_id = $1")
        .bind(business_id)
        .fetch_optional(conn)
        .await
}

/// Insert or replace a business logo. Call inside a tenant transaction (RLS).
pub async fn set_business_logo(
    conn: &mut PgConnection,
    business_id: Uuid,
    mime: &str,
    data: &[u8],
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO business_logos (business_id, mime, data, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (business_id) DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data, updated_at = now()",
    )
    .bind(business_id)
    .bind(mime)
    .bind(data)
    .execute(conn)
    .await?;
    Ok(())
}

/// Delete a business logo (idempotent). Call inside a tenant transaction (RLS).
pub async fn delete_business_logo(conn: &mut PgConnection, business_id: Uuid) -> Result<(), sqlx::Error> {
    sqlx::query("DELETE FROM business_logos WHERE business_id = $1")
        .bind(business_id)
        .execute(conn)
        .await?;
    Ok(())
}

/// Set or clear a cashier PIN hash.
pub async fn set_pin(
    pool: &PgPool,
    business_id: Uuid,
    user_id: Uuid,
    pin_hash: Option<&str>,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "UPDATE memberships SET pin_hash = $3, pin_failed_attempts = 0, pin_locked_until = NULL
         WHERE business_id = $1 AND user_id = $2",
    )
    .bind(business_id)
    .bind(user_id)
    .bind(pin_hash)
    .execute(pool)
    .await?;
    Ok(())
}

/// Fetch PIN state for a membership (hash, failed attempts, lock expiry).
pub async fn pin_state(
    pool: &PgPool,
    business_id: Uuid,
    user_id: Uuid,
) -> Result<Option<(Option<String>, i32, Option<DateTime<Utc>>)>, sqlx::Error> {
    let row = sqlx::query(
        "SELECT pin_hash, pin_failed_attempts, pin_locked_until FROM memberships
         WHERE business_id = $1 AND user_id = $2",
    )
    .bind(business_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await?;
    Ok(row.map(|r| (r.get("pin_hash"), r.get("pin_failed_attempts"), r.get("pin_locked_until"))))
}

/// Atomically record one failed PIN attempt. Returns `true` when the PIN is now locked.
/// Concurrent failures are counted in the database, so parallel guesses cannot skip the lockout.
pub async fn record_pin_failure(
    pool: &PgPool,
    business_id: Uuid,
    user_id: Uuid,
    now: DateTime<Utc>,
) -> Result<bool, sqlx::Error> {
    let locked: Option<bool> = sqlx::query_scalar(
        "UPDATE memberships
         SET pin_failed_attempts = CASE WHEN pin_failed_attempts + 1 >= 5 THEN 0 ELSE pin_failed_attempts + 1 END,
             pin_locked_until = CASE WHEN pin_failed_attempts + 1 >= 5 THEN $3 + interval '15 minutes' ELSE pin_locked_until END
         WHERE business_id = $1 AND user_id = $2 AND (pin_locked_until IS NULL OR pin_locked_until <= $3)
         RETURNING pin_locked_until IS NOT NULL",
    )
    .bind(business_id)
    .bind(user_id)
    .bind(now)
    .fetch_optional(pool)
    .await?;
    Ok(locked.unwrap_or(true))
}

/// Clear PIN failures after a correct PIN, but only if the membership is not locked.
/// Returns `false` when the PIN was locked concurrently.
pub async fn clear_pin_failures(
    pool: &PgPool,
    business_id: Uuid,
    user_id: Uuid,
    now: DateTime<Utc>,
) -> Result<bool, sqlx::Error> {
    let updated = sqlx::query(
        "UPDATE memberships SET pin_failed_attempts = 0, pin_locked_until = NULL
         WHERE business_id = $1 AND user_id = $2 AND (pin_locked_until IS NULL OR pin_locked_until <= $3)",
    )
    .bind(business_id)
    .bind(user_id)
    .bind(now)
    .execute(pool)
    .await?;
    Ok(updated.rows_affected() == 1)
}

/// Record an audit row using the pool (for non-tenant events like login).
pub async fn list_members(
    pool: &PgPool,
    business_id: Uuid,
) -> Result<Vec<(Uuid, String, String, String, bool)>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT u.id, u.email, u.name, m.role, (m.pin_hash IS NOT NULL) AS has_pin
         FROM memberships m JOIN users u ON u.id = m.user_id
         WHERE m.business_id = $1 AND u.deleted_at IS NULL ORDER BY u.name",
    )
    .bind(business_id)
    .fetch_all(pool)
    .await?;
    Ok(rows
        .into_iter()
        .map(|r| (r.get("id"), r.get("email"), r.get("name"), r.get("role"), r.get("has_pin")))
        .collect())
}
