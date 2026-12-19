//! Request extractors: authenticated session and tenant-scoped access with RBAC.

use crate::error::ApiError;
use crate::state::AppState;
use axum::extract::FromRequestParts;
use axum::http::header::AUTHORIZATION;
use axum::http::request::Parts;
use axum::http::HeaderMap;
use chrono::Utc;
use managie_domain::permissions::{Permission, Role, can};
use uuid::Uuid;

/// Authenticated user session (opaque bearer token).
#[derive(Debug, Clone)]
pub struct AuthSession {
    /// Session id.
    pub session_id: Uuid,
    /// User id.
    pub user_id: Uuid,
}

impl FromRequestParts<AppState> for AuthSession {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let header = parts
            .headers
            .get(AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| ApiError::unauthorized("missing bearer token"))?;
        let token = header
            .strip_prefix("Bearer ")
            .or_else(|| header.strip_prefix("bearer "))
            .ok_or_else(|| ApiError::unauthorized("invalid authorization header"))?;
        if token.len() < 20 || token.len() > 200 {
            return Err(ApiError::unauthorized("invalid token"));
        }
        let hash = managie_auth::hash_token(token.trim());
        let session = managie_db::auth::find_session(state.db.pool(), &hash, Utc::now())
            .await
            .map_err(ApiError::from)?
            .ok_or_else(|| ApiError::unauthorized("session expired or revoked"))?;
        Ok(AuthSession { session_id: session.0, user_id: session.1 })
    }
}

/// Tenant-scoped request identity: user, business and role.
#[derive(Debug, Clone)]
pub struct Tenant {
    /// Selected business id.
    pub business_id: Uuid,
    /// User id.
    pub user_id: Uuid,
    /// Session id.
    pub session_id: Uuid,
    /// Role in the selected business.
    pub role: Role,
}

impl Tenant {
    /// Require a permission, else 403.
    pub fn require(&self, permission: Permission) -> Result<(), ApiError> {
        if can(self.role, permission) {
            Ok(())
        } else {
            Err(ApiError::forbidden(format!(
                "role '{}' lacks permission '{}'",
                self.role.as_str(),
                format!("{permission:?}").to_lowercase()
            )))
        }
    }
}

impl FromRequestParts<AppState> for Tenant {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let session = AuthSession::from_request_parts(parts, state).await?;
        let business_id = parts
            .headers
            .get("x-business-id")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| Uuid::parse_str(v.trim()).ok())
            .ok_or_else(|| ApiError::validation("missing or invalid X-Business-Id header"))?;
        let membership = managie_db::auth::get_membership(state.db.pool(), business_id, session.user_id)
            .await
            .map_err(ApiError::from)?
            .ok_or_else(|| ApiError::forbidden("not a member of this business"))?;
        let role = Role::parse(&membership.role)
            .ok_or_else(|| ApiError::forbidden("invalid role on membership"))?;
        Ok(Tenant {
            business_id,
            user_id: session.user_id,
            session_id: session.session_id,
            role,
        })
    }
}

/// Resolve the client IP for rate limiting.
/// With `trust_proxy_hops = 0` the socket peer is used (safe when clients connect directly).
/// Behind one trusted proxy (Cloud Run, Nginx) set `trust_proxy_hops = 1`: the rightmost
/// entry of `x-forwarded-for` is used, so clients cannot spoof their rate-limit key.
pub fn resolve_client_ip(
    headers: &HeaderMap,
    peer: Option<std::net::IpAddr>,
    trust_proxy_hops: u32,
) -> String {
    if trust_proxy_hops > 0 {
        if let Some(forwarded) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
            let list: Vec<&str> = forwarded
                .split(',')
                .map(str::trim)
                .filter(|entry| !entry.is_empty())
                .collect();
            if !list.is_empty() {
                let index = list.len().saturating_sub(trust_proxy_hops as usize);
                if let Some(ip) = list.get(index) {
                    return (*ip).to_string();
                }
            }
        }
    }
    peer.map(|ip| ip.to_string()).unwrap_or_else(|| "unknown".to_string())
}

/// Optional client IP for rate limiting using the socket peer (no proxy hops trusted).
pub fn client_ip(parts: &Parts) -> String {
    let peer = parts
        .extensions
        .get::<axum::extract::ConnectInfo<std::net::SocketAddr>>()
        .map(|info| info.0.ip());
    resolve_client_ip(&parts.headers, peer, 0)
}
