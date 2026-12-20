//! Businesses, settings, members, tax rates.

use crate::error::{ApiError, Problem};
use crate::extract::{AuthSession, Tenant};
use crate::state::AppState;
use axum::Json;
use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::NaiveDate;
use managie_db::auth::{self, NewBusiness};
use managie_db::catalog::{self, TaxRateInput};
use managie_db::models::{Business, TaxRateRow};
use managie_domain::permissions::Permission;
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

/// Business create/update input.
#[derive(Debug, Clone, Default, Deserialize, ToSchema)]
pub struct BusinessInput {
    /// Trade name.
    pub name: String,
    /// Legal form.
    #[serde(default)]
    pub legal_form: Option<String>,
    /// Capital text.
    #[serde(default)]
    pub capital: Option<String>,
    /// Address.
    #[serde(default)]
    pub address: Option<String>,
    /// City.
    #[serde(default)]
    pub city: Option<String>,
    /// ICE (15 digits).
    #[serde(default)]
    pub ice: Option<String>,
    /// IF.
    #[serde(default)]
    pub if_number: Option<String>,
    /// RC.
    #[serde(default)]
    pub rc: Option<String>,
    /// RC tribunal.
    #[serde(default)]
    pub rc_tribunal: Option<String>,
    /// Patente.
    #[serde(default)]
    pub patente: Option<String>,
    /// CNSS.
    #[serde(default)]
    pub cnss: Option<String>,
    /// RIB.
    #[serde(default)]
    pub rib: Option<String>,
    /// Phone.
    #[serde(default)]
    pub phone: Option<String>,
    /// Email.
    #[serde(default)]
    pub email: Option<String>,
    /// Subject to TVA.
    #[serde(default = "default_true")]
    pub subject_to_tva: bool,
    /// Business type.
    #[serde(default)]
    pub business_type: String,
    /// Default tax mode.
    #[serde(default = "default_ttc")]
    pub default_tax_mode: String,
    /// Allow negative stock.
    #[serde(default = "default_true")]
    pub allow_negative_stock: bool,
    /// Credit sales policy: `off` (no credit), `warn` (allow any credit) or `block` (enforce credit_limit).
    #[serde(default)]
    pub credit_policy: Option<String>,
    /// Enabled modules (optional override).
    #[serde(default)]
    pub modules: Option<Vec<String>>,
    /// Invoice number prefix.
    #[serde(default)]
    pub invoice_prefix: Option<String>,
    /// Ticket payment provider: `manual` or `mock`.
    #[serde(default)]
    pub pay_provider: Option<String>,
    /// Business-wide printing defaults (templates, toggles).
    #[serde(default)]
    pub print_settings: Option<serde_json::Value>,
    /// Default credit payment deadline in days (1..=3650).
    #[serde(default)]
    pub pay_deadline_days: Option<i32>,
}

fn default_true() -> bool {
    true
}
fn default_ttc() -> String {
    "ttc".to_string()
}

fn validate_business_input(input: &BusinessInput) -> Result<(), ApiError> {
    if input.name.trim().is_empty() || input.name.len() > 160 {
        return Err(ApiError::validation("name is required (max 160 characters)"));
    }
    if let Some(ice) = &input.ice {
        if !ice.trim().is_empty() && !managie_domain::identifiers::is_valid_ice(ice) {
            return Err(ApiError::validation("ICE must contain exactly 15 digits"));
        }
    }
    if let Some(phone) = &input.phone {
        if !phone.trim().is_empty() && managie_domain::identifiers::normalize_moroccan_phone(phone).is_err() {
            return Err(ApiError::validation("phone must be a valid Moroccan number (+212...)"));
        }
    }
    if input.subject_to_tva && input.ice.as_deref().unwrap_or("").trim().is_empty() {
        return Err(ApiError::validation("ICE is required when the business is subject to TVA"));
    }
    if !input.business_type.is_empty() && managie_domain::modules::BusinessType::parse(&input.business_type).is_none() {
        return Err(ApiError::validation("unknown business_type"));
    }
    if !matches!(input.default_tax_mode.as_str(), "ttc" | "ht" | "exempt") {
        return Err(ApiError::validation("default_tax_mode must be ttc, ht or exempt"));
    }
    if let Some(policy) = &input.credit_policy {
        if !policy.is_empty() && !matches!(policy.as_str(), "off" | "warn" | "block") {
            return Err(ApiError::validation("credit_policy must be off, warn or block"));
        }
    }
    if let Some(prefix) = &input.invoice_prefix {
        if !prefix.is_empty() && managie_domain::numbering::validate_prefix(prefix).is_err() {
            return Err(ApiError::validation("invoice_prefix must match ^[A-Z][A-Z0-9]{0,9}$"));
        }
    }
    if let Some(provider) = &input.pay_provider {
        if !provider.is_empty() && !matches!(provider.as_str(), "manual" | "mock") {
            return Err(ApiError::validation("pay_provider must be manual or mock"));
        }
    }
    if let Some(days) = input.pay_deadline_days {
        if !(1..=3650).contains(&days) {
            return Err(ApiError::validation("pay_deadline_days must be between 1 and 3650"));
        }
    }
    if let Some(settings) = &input.print_settings {
        if !settings.is_object() {
            return Err(ApiError::validation("print_settings must be a JSON object"));
        }
        if settings.to_string().len() > 16_384 {
            return Err(ApiError::validation("print_settings is too large (max 16 KB)"));
        }
    }
    Ok(())
}

fn to_new_business(input: &BusinessInput) -> NewBusiness {
    NewBusiness {
        name: input.name.trim().to_string(),
        business_type: if input.business_type.is_empty() { "epicerie".to_string() } else { input.business_type.clone() },
        legal_form: input.legal_form.clone(),
        capital: input.capital.clone(),
        address: input.address.clone(),
        city: input.city.clone(),
        ice: input.ice.clone(),
        if_number: input.if_number.clone(),
        rc: input.rc.clone(),
        rc_tribunal: input.rc_tribunal.clone(),
        patente: input.patente.clone(),
        cnss: input.cnss.clone(),
        rib: input.rib.clone(),
        phone: input.phone.clone(),
        email: input.email.clone(),
        subject_to_tva: input.subject_to_tva,
        default_tax_mode: input.default_tax_mode.clone(),
        allow_negative_stock: input.allow_negative_stock,
        credit_policy: input.credit_policy.clone().unwrap_or_default(),
        pay_provider: input.pay_provider.clone().unwrap_or_default(),
        print_settings: input.print_settings.clone(),
        pay_deadline_days: input.pay_deadline_days,
        is_demo: false,
    }
}

/// List businesses for the current user.
#[utoipa::path(get, path = "/v1/businesses", tag = "businesses", responses((status = 200, body = Vec<managie_db::models::BusinessAccess>)), security(("bearer_auth" = [])))]
pub async fn list(State(state): State<AppState>, session: AuthSession) -> Result<Json<Vec<managie_db::models::BusinessAccess>>, ApiError> {
    let list = auth::list_businesses_for_user(state.db.pool(), session.user_id).await?;
    Ok(Json(list))
}

/// Create a new business owned by the current user.
#[utoipa::path(post, path = "/v1/businesses", tag = "businesses", request_body = BusinessInput,
    responses((status = 201, body = Business), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create(
    State(state): State<AppState>,
    session: AuthSession,
    Json(input): Json<BusinessInput>,
) -> Result<(StatusCode, Json<Business>), ApiError> {
    validate_business_input(&input)?;
    let business = auth::create_business_for_owner(state.db.pool(), session.user_id, Uuid::now_v7(), &to_new_business(&input)).await?;
    Ok((StatusCode::CREATED, Json(business)))
}

/// Get the selected business.
#[utoipa::path(get, path = "/v1/businesses/current", tag = "businesses", responses((status = 200, body = Business)), security(("bearer_auth" = [])))]
pub async fn current(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Business>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    Ok(Json(business))
}

/// Update the selected business (identity, TVA, numbering, stock policy, modules).
#[utoipa::path(patch, path = "/v1/businesses/current", tag = "businesses", request_body = BusinessInput,
    responses((status = 200, body = Business), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn update(
    State(state): State<AppState>,
    tenant: Tenant,
    Json(input): Json<BusinessInput>,
) -> Result<Json<Business>, ApiError> {
    tenant.require(Permission::SettingsManage)?;
    validate_business_input(&input)?;
    let business = auth::update_business(
        state.db.pool(),
        tenant.business_id,
        &to_new_business(&input),
        input.modules.clone(),
        input.invoice_prefix.as_deref().filter(|p| !p.is_empty()),
        input.credit_policy.as_deref().filter(|p| !p.is_empty()),
        input.pay_provider.as_deref().filter(|p| !p.is_empty()),
        input.print_settings.as_ref(),
        input.pay_deadline_days,
    )
    .await?;
    Ok(Json(business))
}

const MAX_LOGO_BYTES: usize = 1_048_576;

/// Uploaded business logo payload (base64 PNG or JPEG, max 1 MiB decoded).
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct LogoInput {
    /// Base64-encoded image bytes (PNG or JPEG).
    pub data_base64: String,
}

fn decode_logo_input(input: &LogoInput) -> Result<(String, Vec<u8>), ApiError> {
    use base64::Engine as _;
    let cleaned: String = input.data_base64.chars().filter(|c| !c.is_whitespace()).collect();
    if cleaned.is_empty() {
        return Err(ApiError::validation("logo data is required"));
    }
    if cleaned.len() > (MAX_LOGO_BYTES * 4) / 3 + 8 {
        return Err(ApiError::validation("logo must be 1 MB or smaller"));
    }
    let data = base64::engine::general_purpose::STANDARD
        .decode(cleaned.as_bytes())
        .map_err(|_| ApiError::validation("logo must be valid base64"))?;
    if data.len() > MAX_LOGO_BYTES {
        return Err(ApiError::validation("logo must be 1 MB or smaller"));
    }
    let mime = if data.starts_with(&[0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A]) {
        "image/png"
    } else if data.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else {
        return Err(ApiError::validation("logo must be a PNG or JPEG image"));
    };
    Ok((mime.to_string(), data))
}

/// Get the current business logo (204 when none is uploaded).
#[utoipa::path(get, path = "/v1/businesses/current/logo", tag = "businesses",
    responses((status = 200, description = "Logo image bytes", body = String), (status = 204, description = "No logo uploaded")),
    security(("bearer_auth" = [])))]
pub async fn get_logo(State(state): State<AppState>, tenant: Tenant) -> Result<Response, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let logo = auth::get_business_logo(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    match logo {
        Some((mime, data)) => {
            let mut response = Response::new(Body::from(data));
            response.headers_mut().insert(
                header::CONTENT_TYPE,
                HeaderValue::from_str(&mime).unwrap_or_else(|_| HeaderValue::from_static("application/octet-stream")),
            );
            Ok(response)
        }
        None => Ok(StatusCode::NO_CONTENT.into_response()),
    }
}

/// Upload or replace the current business logo (PNG or JPEG, max 1 MB).
#[utoipa::path(put, path = "/v1/businesses/current/logo", tag = "businesses", request_body = LogoInput,
    responses((status = 204), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn put_logo(
    State(state): State<AppState>,
    tenant: Tenant,
    Json(input): Json<LogoInput>,
) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::SettingsManage)?;
    let (mime, data) = decode_logo_input(&input)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    auth::set_business_logo(&mut tx, tenant.business_id, &mime, &data).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Remove the current business logo (idempotent).
#[utoipa::path(delete, path = "/v1/businesses/current/logo", tag = "businesses",
    responses((status = 204)), security(("bearer_auth" = [])))]
pub async fn delete_logo(
    State(state): State<AppState>,
    tenant: Tenant,
) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::SettingsManage)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    auth::delete_business_logo(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

/// List members of the selected business.
#[utoipa::path(get, path = "/v1/members", tag = "businesses", responses((status = 200, body = Vec<MemberView>)), security(("bearer_auth" = [])))]
pub async fn members(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<MemberView>>, ApiError> {
    tenant.require(Permission::UsersManage)?;
    let members = auth::list_members(state.db.pool(), tenant.business_id).await?;
    Ok(Json(
        members
            .into_iter()
            .map(|(id, email, name, role, has_pin)| MemberView { id, email, name, role, has_pin })
            .collect(),
    ))
}

/// Member view.
#[derive(Debug, Serialize, ToSchema)]
pub struct MemberView {
    /// User id.
    pub id: Uuid,
    /// Email.
    pub email: String,
    /// Name.
    pub name: String,
    /// Role.
    pub role: String,
    /// Has PIN.
    pub has_pin: bool,
}

async fn tenant_tx_and_rates(state: &AppState, business_id: Uuid) -> Result<Vec<TaxRateRow>, ApiError> {
    let mut tx = state.db.begin_tenant(business_id).await?;
    let rates = catalog::list_tax_rates(&mut tx, business_id).await?;
    tx.commit().await?;
    Ok(rates)
}

/// List tax rates.
#[utoipa::path(get, path = "/v1/tax-rates", tag = "businesses", responses((status = 200, body = Vec<TaxRateRow>)), security(("bearer_auth" = [])))]
pub async fn list_tax_rates(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<TaxRateRow>>, ApiError> {
    Ok(Json(tenant_tx_and_rates(&state, tenant.business_id).await?))
}

/// Create or update a tax rate version (validated with the domain rules).
#[utoipa::path(post, path = "/v1/tax-rates", tag = "businesses", request_body = TaxRateInput,
    responses((status = 200, body = TaxRateRow), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn upsert_tax_rate(
    State(state): State<AppState>,
    tenant: Tenant,
    Json(input): Json<TaxRateInput>,
) -> Result<Json<TaxRateRow>, ApiError> {
    tenant.require(Permission::SettingsManage)?;
    let domain_rate = managie_domain::tax::TaxRate {
        id: input.id.clone(),
        label: input.label.clone(),
        rate_basis_points: input.rate_bp.clamp(0, 10_000) as u32,
        effective_from: input.effective_from.to_string(),
        effective_to: input.effective_to.map(|d| d.to_string()),
        exempt: input.exempt,
    };
    if !managie_domain::tax::validate_tax_rate(&domain_rate) {
        return Err(ApiError::validation("invalid tax rate definition"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let row = catalog::upsert_tax_rate(&mut tx, tenant.business_id, Some(tenant.user_id), &input).await?;
    tx.commit().await?;
    Ok(Json(row))
}

/// Delete a tax rate version.
#[utoipa::path(delete, path = "/v1/tax-rates/{id}", tag = "businesses",
    params(("id" = String, Path, description = "Rate id"), ("effective_from" = String, Query, description = "YYYY-MM-DD")),
    responses((status = 204), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn delete_tax_rate(
    State(state): State<AppState>,
    tenant: Tenant,
    Path(id): Path<String>,
    axum::extract::Query(params): axum::extract::Query<std::collections::HashMap<String, String>>,
) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::SettingsManage)?;
    let date_str = params.get("effective_from").ok_or_else(|| ApiError::validation("effective_from is required"))?;
    let date = NaiveDate::parse_from_str(date_str, "%Y-%m-%d").map_err(|_| ApiError::validation("effective_from must be YYYY-MM-DD"))?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    catalog::delete_tax_rate(&mut tx, tenant.business_id, Some(tenant.user_id), &id, date).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}
