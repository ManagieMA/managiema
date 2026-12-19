//! Authentication: register, login, refresh rotation, logout, demo tenant, PIN.

use crate::error::{ApiError, Problem};
use crate::extract::{AuthSession, Tenant, client_ip};
use crate::state::AppState;
use axum::Json;
use axum::extract::{ConnectInfo, State};
use axum::http::{HeaderMap, StatusCode};
use chrono::{Duration, Utc};
use managie_db::auth::{self, NewBusiness};
use managie_db::models::{BusinessAccess, User};
use serde::{Deserialize, Serialize};
use sqlx::Row;
use utoipa::ToSchema;
use uuid::Uuid;

/// Registration input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct RegisterInput {
    /// Email.
    pub email: String,
    /// Password (min 10 characters).
    pub password: String,
    /// Full name.
    pub name: String,
    /// Business name.
    pub business_name: String,
    /// Business type preset.
    #[serde(default)]
    pub business_type: Option<String>,
}

/// Login input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct LoginInput {
    /// Email.
    pub email: String,
    /// Password.
    pub password: String,
}

/// Refresh input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct RefreshInput {
    /// Refresh token.
    pub refresh_token: String,
}

/// Session response.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct AuthResponse {
    /// Opaque access token (send as Bearer).
    pub access_token: String,
    /// Access token expiry.
    pub access_expires_at: chrono::DateTime<Utc>,
    /// Opaque refresh token (single use, rotates).
    pub refresh_token: String,
    /// Refresh token expiry.
    pub refresh_expires_at: chrono::DateTime<Utc>,
    /// User profile.
    pub user: User,
    /// Accessible businesses.
    pub businesses: Vec<BusinessAccess>,
}

/// Me response.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct MeResponse {
    /// User profile.
    pub user: User,
    /// Accessible businesses.
    pub businesses: Vec<BusinessAccess>,
}

/// PIN input.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct PinInput {
    /// Numeric PIN (4 to 8 digits).
    pub pin: String,
}

/// PIN verification result.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PinResult {
    /// True when the PIN matched.
    pub ok: bool,
}

fn validate_email(email: &str) -> bool {
    let email = email.trim();
    email.len() >= 5
        && email.len() <= 254
        && email.matches('@').count() == 1
        && !email.starts_with('@')
        && !email.ends_with('@')
        && email.split('@').nth(1).is_some_and(|d| d.contains('.'))
        && !email.contains(char::is_whitespace)
}

fn password_problem(password: &str) -> Option<&'static str> {
    if password.len() < 10 {
        return Some("password must be at least 10 characters");
    }
    if password.len() > 200 {
        return Some("password is too long");
    }
    let lower = password.to_lowercase();
    const COMMON: [&str; 8] = [
        "password", "1234567890", "qwertyuiop", "motdepasse", "azertyuiop", "password123",
        "managie123", "0000000000",
    ];
    if COMMON.iter().any(|c| lower.contains(c)) {
        return Some("password is too common; choose a stronger one");
    }
    None
}

async fn issue_session(
    state: &AppState,
    user_id: Uuid,
    ip: Option<&str>,
    user_agent: Option<&str>,
) -> Result<(String, chrono::DateTime<Utc>, String, chrono::DateTime<Utc>), ApiError> {
    let now = Utc::now();
    let access_expires_at = now + Duration::minutes(state.settings.session_ttl_minutes);
    let refresh_expires_at = now + Duration::days(state.settings.refresh_ttl_days);
    let access_token = managie_auth::generate_token().map_err(|e| ApiError::internal(e.to_string()))?;
    let refresh_token = managie_auth::generate_token().map_err(|e| ApiError::internal(e.to_string()))?;
    let session_id = Uuid::now_v7();
    auth::create_session(
        state.db.pool(),
        session_id,
        user_id,
        &managie_auth::hash_token(&access_token),
        access_expires_at,
        ip,
        user_agent,
    )
    .await?;
    auth::create_refresh(
        state.db.pool(),
        Uuid::now_v7(),
        session_id,
        &managie_auth::hash_token(&refresh_token),
        refresh_expires_at,
    )
    .await?;
    Ok((access_token, access_expires_at, refresh_token, refresh_expires_at))
}

async fn auth_response(state: &AppState, user_id: Uuid, ip: Option<&str>, ua: Option<&str>) -> Result<AuthResponse, ApiError> {
    let (access_token, access_expires_at, refresh_token, refresh_expires_at) =
        issue_session(state, user_id, ip, ua).await?;
    let user = auth::get_user(state.db.pool(), user_id)
        .await?
        .ok_or_else(|| ApiError::unauthorized("user not found"))?;
    let businesses = auth::list_businesses_for_user(state.db.pool(), user_id).await?;
    Ok(AuthResponse { access_token, access_expires_at, refresh_token, refresh_expires_at, user, businesses })
}

/// Register a new owner and their first business.
#[utoipa::path(post, path = "/v1/auth/register", tag = "auth", request_body = RegisterInput,
    responses((status = 201, body = AuthResponse), (status = 400, body = Problem), (status = 409, body = Problem)))]
pub async fn register(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<std::net::SocketAddr>,
    headers: HeaderMap,
    Json(input): Json<RegisterInput>,
) -> Result<(StatusCode, Json<AuthResponse>), ApiError> {
    let ip = headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(',').next())
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| addr.ip().to_string());
    if !state.limiter.check(&format!("register:{ip}"), 10, 300) {
        return Err(ApiError::too_many("too many registration attempts; try later"));
    }
    let email = input.email.trim().to_lowercase();
    if !validate_email(&email) {
        return Err(ApiError::validation("invalid email address"));
    }
    if let Some(problem) = password_problem(&input.password) {
        return Err(ApiError::validation(problem));
    }
    if input.name.trim().is_empty() || input.name.len() > 120 {
        return Err(ApiError::validation("name is required (max 120 characters)"));
    }
    if input.business_name.trim().is_empty() || input.business_name.len() > 160 {
        return Err(ApiError::validation("business_name is required (max 160 characters)"));
    }
    let business_type = input.business_type.clone().unwrap_or_else(|| "epicerie".to_string());
    if managie_domain::modules::BusinessType::parse(&business_type).is_none() {
        return Err(ApiError::validation("unknown business_type"));
    }
    if auth::find_user_by_email(state.db.pool(), &email).await?.is_some() {
        return Err(ApiError::conflict("an account with this email already exists"));
    }
    let password_hash = managie_auth::hash_secret(&input.password).map_err(|e| ApiError::internal(e.to_string()))?;
    let user_id = Uuid::now_v7();
    let business_id = Uuid::now_v7();
    let new_business = NewBusiness {
        name: input.business_name.trim().to_string(),
        business_type,
        subject_to_tva: true,
        default_tax_mode: "ttc".to_string(),
        allow_negative_stock: true,
        ..NewBusiness::default()
    };
    let (_, _) = auth::register_user_with_business(
        state.db.pool(),
        user_id,
        business_id,
        &email,
        input.name.trim(),
        &password_hash,
        &new_business,
    )
    .await?;
    let response = auth_response(&state, user_id, Some(&ip), headers.get("user-agent").and_then(|v| v.to_str().ok())).await?;
    state.notifications.send_email(&managie_notifications::EmailMessage {
        to: email,
        subject: "Bienvenue sur managie.ma".to_string(),
        body: format!("Bonjour {}, votre espace {} est prêt.", input.name.trim(), input.business_name.trim()),
    }).ok();
    Ok((StatusCode::CREATED, Json(response)))
}

/// Login with email and password.
#[utoipa::path(post, path = "/v1/auth/login", tag = "auth", request_body = LoginInput,
    responses((status = 200, body = AuthResponse), (status = 401, body = Problem)))]
pub async fn login(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<std::net::SocketAddr>,
    headers: HeaderMap,
    Json(input): Json<LoginInput>,
) -> Result<Json<AuthResponse>, ApiError> {
    let ip = headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(',').next())
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| addr.ip().to_string());
    let email = input.email.trim().to_lowercase();
    let email_key = format!("login:email:{}", managie_auth::hash_token(&email));
    if !state.limiter.check(&format!("login:ip:{ip}"), 30, 300) || !state.limiter.check(&email_key, 10, 300) {
        return Err(ApiError::too_many("too many login attempts; try again later"));
    }
    let user = auth::find_user_by_email(state.db.pool(), &email).await?;
    let Some(user) = user else {
        // Constant-ish work to avoid user enumeration timing.
        let _ = managie_auth::verify_secret(&input.password, "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHR2YWx1ZQ$0000000000000000000000000000000000000000000");
        return Err(ApiError::unauthorized("invalid email or password"));
    };
    if !managie_auth::verify_secret(&input.password, &user.password_hash) {
        return Err(ApiError::unauthorized("invalid email or password"));
    }
    let response = auth_response(&state, user.id, Some(&ip), headers.get("user-agent").and_then(|v| v.to_str().ok())).await?;
    Ok(Json(response))
}

/// Rotate a refresh token (reuse revokes the session family).
#[utoipa::path(post, path = "/v1/auth/refresh", tag = "auth", request_body = RefreshInput,
    responses((status = 200, body = AuthResponse), (status = 401, body = Problem)))]
pub async fn refresh(
    State(state): State<AppState>,
    ConnectInfo(addr): ConnectInfo<std::net::SocketAddr>,
    headers: HeaderMap,
    Json(input): Json<RefreshInput>,
) -> Result<Json<AuthResponse>, ApiError> {
    let ip = addr.ip().to_string();
    if !state.limiter.check(&format!("refresh:{ip}"), 60, 60) {
        return Err(ApiError::too_many("too many refresh attempts"));
    }
    let hash = managie_auth::hash_token(input.refresh_token.trim());
    let outcome = auth::consume_refresh(state.db.pool(), &hash, Utc::now()).await?;
    let session_id = match outcome {
        auth::RefreshOutcome::Valid { session_id } => session_id,
        auth::RefreshOutcome::Reuse | auth::RefreshOutcome::Invalid => {
            return Err(ApiError::unauthorized("invalid or expired refresh token"));
        }
    };
    let user_id = auth::session_user(state.db.pool(), session_id)
        .await?
        .ok_or_else(|| ApiError::unauthorized("invalid session"))?;
    auth::revoke_session(state.db.pool(), session_id).await?;
    let response = auth_response(&state, user_id, Some(&ip), headers.get("user-agent").and_then(|v| v.to_str().ok())).await?;
    Ok(Json(response))
}

/// Logout (revokes the current session).
#[utoipa::path(post, path = "/v1/auth/logout", tag = "auth", responses((status = 204)), security(("bearer_auth" = [])))]
pub async fn logout(State(state): State<AppState>, session: AuthSession) -> Result<StatusCode, ApiError> {
    auth::revoke_session(state.db.pool(), session.session_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Current user and businesses.
#[utoipa::path(get, path = "/v1/auth/me", tag = "auth", responses((status = 200, body = MeResponse)), security(("bearer_auth" = [])))]
pub async fn me(State(state): State<AppState>, session: AuthSession) -> Result<Json<MeResponse>, ApiError> {
    let user = auth::get_user(state.db.pool(), session.user_id)
        .await?
        .ok_or_else(|| ApiError::unauthorized("user not found"))?;
    let businesses = auth::list_businesses_for_user(state.db.pool(), session.user_id).await?;
    Ok(Json(MeResponse { user, businesses }))
}

/// Open the isolated demo tenant (reset daily at Casablanca midnight).
#[utoipa::path(post, path = "/v1/auth/demo", tag = "auth", responses((status = 200, body = AuthResponse)))]
pub async fn demo(State(state): State<AppState>) -> Result<Json<AuthResponse>, ApiError> {
    if !state.settings.demo_mode {
        return Err(ApiError::not_found("demo mode is disabled"));
    }
    let now = Utc::now();
    let (_business, _user) = managie_db::demo::ensure_demo(state.db.pool(), now).await?;
    let response = auth_response(&state, managie_db::demo::DEMO_USER_ID, None, Some("demo")).await?;
    Ok(Json(response))
}

/// Set or replace the cashier PIN for the current user in this business.
#[utoipa::path(post, path = "/v1/auth/pin", tag = "auth", request_body = PinInput,
    responses((status = 204), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn set_pin(
    State(state): State<AppState>,
    tenant: Tenant,
    Json(input): Json<PinInput>,
) -> Result<StatusCode, ApiError> {
    if input.pin.len() < 4 || input.pin.len() > 8 || !input.pin.bytes().all(|b| b.is_ascii_digit()) {
        return Err(ApiError::validation("PIN must be 4 to 8 digits"));
    }
    let hash = managie_auth::hash_secret(&input.pin).map_err(|e| ApiError::internal(e.to_string()))?;
    auth::set_pin(state.db.pool(), tenant.business_id, tenant.user_id, Some(&hash)).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Remove the cashier PIN.
#[utoipa::path(delete, path = "/v1/auth/pin", tag = "auth", responses((status = 204)), security(("bearer_auth" = [])))]
pub async fn clear_pin(State(state): State<AppState>, tenant: Tenant) -> Result<StatusCode, ApiError> {
    auth::set_pin(state.db.pool(), tenant.business_id, tenant.user_id, None).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Verify the cashier PIN with progressive lockout (5 failures -> 15 minutes).
#[utoipa::path(post, path = "/v1/auth/pin/verify", tag = "auth", request_body = PinInput,
    responses((status = 200, body = PinResult), (status = 400, body = Problem), (status = 429, body = Problem)), security(("bearer_auth" = [])))]
pub async fn verify_pin(
    State(state): State<AppState>,
    tenant: Tenant,
    Json(input): Json<PinInput>,
) -> Result<Json<PinResult>, ApiError> {
    let now = Utc::now();
    let Some((hash, failed, locked_until)) = auth::pin_state(state.db.pool(), tenant.business_id, tenant.user_id).await? else {
        return Err(ApiError::not_found("membership not found"));
    };
    if let Some(until) = locked_until {
        if until > now {
            return Err(ApiError::too_many("PIN locked after too many attempts; try again later"));
        }
    }
    let Some(hash) = hash else {
        return Err(ApiError::validation("no PIN is set for this user"));
    };
    if managie_auth::verify_secret(&input.pin, &hash) {
        auth::set_pin_state(state.db.pool(), tenant.business_id, tenant.user_id, 0, None).await?;
        Ok(Json(PinResult { ok: true }))
    } else {
        let attempts = failed + 1;
        if attempts >= 5 {
            auth::set_pin_state(state.db.pool(), tenant.business_id, tenant.user_id, 0, Some(now + Duration::minutes(15))).await?;
            return Err(ApiError::too_many("PIN locked for 15 minutes"));
        }
        auth::set_pin_state(state.db.pool(), tenant.business_id, tenant.user_id, attempts, None).await?;
        Ok(Json(PinResult { ok: false }))
    }
}

/// Delete the current account: revokes sessions and purges businesses where the user is the sole owner.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct DeleteAccountInput {
    /// Current password (required unless demo).
    #[serde(default)]
    pub password: Option<String>,
}

/// Delete the current account.
#[utoipa::path(delete, path = "/v1/account", tag = "auth", request_body = DeleteAccountInput,
    responses((status = 204), (status = 401, body = Problem)), security(("bearer_auth" = [])))]
pub async fn delete_account(
    State(state): State<AppState>,
    session: AuthSession,
    Json(input): Json<DeleteAccountInput>,
) -> Result<StatusCode, ApiError> {
    let Some(user) = auth::find_user_by_email_for_id(state.db.pool(), session.user_id).await? else {
        return Ok(StatusCode::NO_CONTENT);
    };
    // The shared demo account must never be deletable through this endpoint.
    if user.password_hash == "!demo" {
        return Err(ApiError::forbidden("the demo account cannot be deleted"));
    }
    if user.password_hash != "!demo" {
        let provided = input.password.unwrap_or_default();
        if !managie_auth::verify_secret(&provided, &user.password_hash) {
            return Err(ApiError::unauthorized("password is incorrect"));
        }
    }
    let businesses = auth::list_businesses_for_user(state.db.pool(), session.user_id).await?;
    for access in businesses {
        if access.role != "owner" || access.business.is_demo {
            continue;
        }
        let owners: i64 = sqlx::query("SELECT COUNT(*)::bigint AS n FROM memberships WHERE business_id = $1 AND role = 'owner'")
            .bind(access.business.id)
            .fetch_one(state.db.pool())
            .await?
            .get("n");
        if owners <= 1 {
            let mut tx = state.db.begin_purge(access.business.id).await?;
            for table in [
                "business_logos",
                "sale_payments", "sale_lines", "sales", "document_lines", "documents", "document_counters",
                "payment_allocations", "payments", "cash_movements", "cash_sessions", "stock_movements",
                "products", "tax_rates", "customers", "suppliers", "categories", "audit_log", "sync_changes",
                "idempotency_keys", "memberships",
            ] {
                let sql = format!("DELETE FROM {table} WHERE business_id = $1");
                sqlx::query(sqlx::AssertSqlSafe(sql)).bind(access.business.id).execute(&mut *tx).await?;
            }
            tx.commit().await?;
            sqlx::query("DELETE FROM businesses WHERE id = $1 AND NOT is_demo")
                .bind(access.business.id)
                .execute(state.db.pool())
                .await?;
        }
    }
    auth::soft_delete_user(state.db.pool(), session.user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

fn _unused_ip(parts: &axum::http::request::Parts) -> String {
    client_ip(parts)
}
