//! managie.ma API binary.

mod error;
mod extract;
mod routes;
mod state;

use axum::extract::{ConnectInfo, DefaultBodyLimit, Request, State};
use axum::http::{HeaderName, HeaderValue, Method, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, patch, post, put};
use axum::Router;
use managie_config::Settings;
use managie_db::Db;
use managie_notifications::CapturingSender;
use managie_observability::{Metrics, init_tracing};
use state::AppState;
use std::net::SocketAddr;
use std::sync::Arc;
use tower_http::compression::CompressionLayer;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer};
use tower_http::trace::TraceLayer;

async fn security_headers(req: Request, next: Next) -> Response {
    let is_https = req
        .headers()
        .get("x-forwarded-proto")
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v == "https");
    let mut response = next.run(req).await;
    let headers = response.headers_mut();
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    headers.insert(
        HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=(), usb=()"),
    );
    headers.insert(HeaderName::from_static("cross-origin-opener-policy"), HeaderValue::from_static("same-origin"));
    headers.insert(HeaderName::from_static("cross-origin-resource-policy"), HeaderValue::from_static("same-origin"));
    headers.insert(HeaderName::from_static("x-content-type-options"), HeaderValue::from_static("nosniff"));
    headers.insert(
        HeaderName::from_static("cache-control"),
        HeaderValue::from_static("no-store"),
    );
    if is_https {
        headers.insert(
            header::STRICT_TRANSPORT_SECURITY,
            HeaderValue::from_static("max-age=63072000; includeSubDomains; preload"),
        );
    }
    response
}

async fn rate_limit(State(state): State<AppState>, ConnectInfo(addr): ConnectInfo<SocketAddr>, req: Request, next: Next) -> Response {
    let path = req.uri().path().to_string();
    if path == "/healthz" || path == "/readyz" || path == "/metrics" {
        return next.run(req).await;
    }
    let ip = req
        .headers()
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(',').next())
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| addr.ip().to_string());
    let allowed = if path.starts_with("/v1/auth/") {
        state.limiter.check(&format!("auth:{ip}"), 120, 60)
    } else if path.starts_with("/v1/pay") {
        state.limiter.check(&format!("pay-ip:{ip}"), 240, 60)
    } else {
        state.limiter.check(&format!("api:{ip}"), 2000, 60)
    };
    if !allowed {
        return error::ApiError::too_many("rate limit exceeded; slow down").into_response();
    }
    next.run(req).await
}

async fn count_metrics(State(state): State<AppState>, req: Request, next: Next) -> Response {
    let response = next.run(req).await;
    state.metrics.record_request(response.status().as_u16());
    response
}

/// Read-only mode guard: when a subscription is past its grace period, every
/// mutating business request is refused with 402. Reads and exports always work,
/// and billing/auth/account endpoints stay open so the user can pay or leave.
async fn entitlement_guard(State(state): State<AppState>, req: Request, next: Next) -> Response {
    let method = req.method().clone();
    let path = req.uri().path().to_string();
    let safe = !path.starts_with("/v1/")
        || req.method() == Method::GET
        || req.method() == Method::HEAD
        || req.method() == Method::OPTIONS
        || path.starts_with("/v1/auth/")
        || path.starts_with("/v1/account")
        || path.starts_with("/v1/billing")
        || path.starts_with("/v1/admin")
        || path.starts_with("/v1/pay")
        || path.starts_with("/v1/ticket-payments")
        || path.starts_with("/v1/businesses");
    if safe {
        return next.run(req).await;
    }
    let Some(token) = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|h| h.strip_prefix("Bearer ").or_else(|| h.strip_prefix("bearer ")))
    else {
        return next.run(req).await;
    };
    let Some(business_id) = req
        .headers()
        .get("x-business-id")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| uuid::Uuid::parse_str(v.trim()).ok())
    else {
        return next.run(req).await;
    };
    let hash = managie_auth::hash_token(token.trim());
    let Ok(Some((_session_id, user_id))) = managie_db::auth::find_session(state.db.pool(), &hash, chrono::Utc::now()).await else {
        return next.run(req).await;
    };
    // Non-members fall through so the handler's own authorization answers.
    let Ok(Some(_membership)) = managie_db::auth::get_membership(state.db.pool(), business_id, user_id).await else {
        return next.run(req).await;
    };
    let today_key = managie_domain::time::casablanca_date_key(chrono::Utc::now());
    let Ok(today) = chrono::NaiveDate::parse_from_str(&today_key, "%Y-%m-%d") else {
        return next.run(req).await;
    };
    match managie_db::billing::entitlement_status(
        state.db.pool(),
        business_id,
        today,
        state.settings.billing_trial_days,
        state.settings.billing_grace_days,
    )
    .await
    {
        Ok(Some(entitlement)) if !entitlement.can_write => {
            error::ApiError::new(
                StatusCode::PAYMENT_REQUIRED,
                "subscription_read_only",
                "subscription expired: data is read-only; renew from the billing page to write again",
            )
            .into_response()
        }
        _ => next.run(req).await,
    }
}

fn build_router(state: AppState) -> Router {
    use routes::{auth, billing, businesses, catalog, documents, pay, reports, sales as sales_routes, sync};

    let origins: Vec<HeaderValue> = state
        .settings
        .cors_origins
        .iter()
        .filter_map(|o| HeaderValue::from_str(o).ok())
        .collect();
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::GET, Method::POST, Method::PATCH, Method::PUT, Method::DELETE, Method::OPTIONS])
        .allow_headers([
            header::AUTHORIZATION,
            header::CONTENT_TYPE,
            HeaderName::from_static("x-business-id"),
            HeaderName::from_static("idempotency-key"),
            HeaderName::from_static("x-request-id"),
            HeaderName::from_static("x-app-version"),
        ])
        .expose_headers([HeaderName::from_static("x-request-id"), header::CONTENT_DISPOSITION])
        .max_age(std::time::Duration::from_secs(600));

    Router::new()
        .route("/healthz", get(routes::healthz))
        .route("/readyz", get(routes::readyz))
        .route("/metrics", get(routes::metrics))
        .route("/v1/openapi.json", get(routes::openapi))
        .route("/v1/meta", get(routes::meta))
        .route("/v1/auth/register", post(auth::register))
        .route("/v1/auth/login", post(auth::login))
        .route("/v1/auth/refresh", post(auth::refresh))
        .route("/v1/auth/logout", post(auth::logout))
        .route("/v1/auth/me", get(auth::me))
        .route("/v1/auth/demo", post(auth::demo))
        .route("/v1/auth/pin", post(auth::set_pin).delete(auth::clear_pin))
        .route("/v1/auth/pin/verify", post(auth::verify_pin))
        .route("/v1/account", delete(auth::delete_account))
        .route("/v1/businesses", get(businesses::list).post(businesses::create))
        .route("/v1/businesses/current", get(businesses::current).patch(businesses::update))
        .route(
            "/v1/businesses/current/logo",
            get(businesses::get_logo).put(businesses::put_logo).delete(businesses::delete_logo),
        )
        .route("/v1/members", get(businesses::members))
        .route("/v1/tax-rates", get(businesses::list_tax_rates).post(businesses::upsert_tax_rate))
        .route("/v1/tax-rates/{id}", delete(businesses::delete_tax_rate))
        .route("/v1/categories", get(catalog::list_categories).post(catalog::create_category))
        .route("/v1/categories/{id}", patch(catalog::update_category).delete(catalog::delete_category))
        .route("/v1/suppliers", get(catalog::list_suppliers).post(catalog::create_supplier))
        .route("/v1/suppliers/{id}", patch(catalog::update_supplier).delete(catalog::delete_supplier))
        .route("/v1/customers", get(catalog::list_customers).post(catalog::upsert_customer))
        .route("/v1/customers/{id}", get(catalog::get_customer).delete(catalog::delete_customer))
        .route("/v1/products", get(catalog::list_products).post(catalog::create_product))
        .route("/v1/products/import", post(catalog::import_products))
        .route("/v1/products/export.csv", get(catalog::export_products))
        .route("/v1/products/barcode/{code}", get(catalog::get_product_by_barcode))
        .route("/v1/products/{id}", get(catalog::get_product).patch(catalog::update_product).delete(catalog::delete_product))
        .route("/v1/stock", get(catalog::list_stock))
        .route("/v1/stock/alerts", get(catalog::stock_alerts))
        .route("/v1/stock/movements", get(catalog::list_movements).post(catalog::create_movement))
        .route("/v1/stock/counts", post(catalog::create_count))
        .route("/v1/stock/valuation", get(catalog::valuation))
        .route("/v1/sales", get(sales_routes::list_sales).post(sales_routes::create_sale))
        .route("/v1/sales/{id}", get(sales_routes::get_sale))
        .route("/v1/sales/{id}/ticket", get(sales_routes::get_ticket))
        .route("/v1/sales/{id}/pay-link", post(pay::create_link).delete(pay::revoke_link))
        .route("/v1/sales/{id}/reprint", post(pay::log_reprint))
        .route("/v1/pay-attempts", get(pay::list_attempts))
        .route("/v1/pay-attempts/{id}/confirm", post(pay::confirm_attempt))
        .route("/v1/pay-attempts/{id}/reject", post(pay::reject_attempt))
        .route("/v1/pay-attempts/{id}/proof", get(pay::attempt_proof))
        .route("/v1/ticket-payments", get(pay::list_ticket_payments))
        .route("/v1/notifications", get(pay::list_notifications))
        .route("/v1/notifications/read-all", post(pay::read_all_notifications))
        .route("/v1/events", get(pay::events))
        .route("/v1/pay-config", get(pay::pay_config))
        .route("/v1/pay/{token}", get(pay::get_ticket))
        .route("/v1/pay/{token}/logo", get(pay::get_logo))
        .route("/v1/pay/{token}/declare", post(pay::declare))
        .route("/v1/pay/{token}/checkout", post(pay::checkout))
        .route("/v1/pay/mock/{token}/{id}", get(pay::mock_page))
        .route("/v1/pay/mock/{token}/{id}/confirm", post(pay::mock_confirm))
        .route("/v1/pay/webhook/{provider}", post(pay::webhook))
        .route("/v1/payments", get(sales_routes::list_payments).post(sales_routes::create_payment))
        .route("/v1/cash/session", get(sales_routes::current_session))
        .route("/v1/cash/sessions", get(sales_routes::list_sessions).post(sales_routes::open_session))
        .route("/v1/cash/sessions/close", post(sales_routes::close_current_session))
        .route("/v1/cash/sessions/{id}/close", post(sales_routes::close_session))
        .route("/v1/cash/sessions/{id}/zreport", get(sales_routes::z_report))
        .route("/v1/cash/movements", post(sales_routes::add_cash_movement))
        .route("/v1/documents", get(documents::list_documents).post(documents::create_document))
        .route(
            "/v1/documents/{id}",
            get(documents::get_document).patch(documents::update_document).delete(documents::delete_document),
        )
        .route("/v1/documents/{id}/issue", post(documents::issue_document))
        .route("/v1/documents/{id}/credit-note", post(documents::credit_note))
        .route("/v1/documents/{id}/pdf", get(documents::document_pdf))
        .route("/v1/documents/{id}/export.json", get(documents::document_export))
        .route("/v1/reports/summary", get(reports::summary))
        .route("/v1/reports/tva", get(reports::tva))
        .route("/v1/reports/valuation", get(reports::valuation))
        .route("/v1/reports/ageing", get(reports::ageing))
        .route("/v1/reports/export.json", get(reports::export_json))
        .route("/v1/reports/export.csv", get(reports::export_csv))
        .route("/v1/billing/plans", get(billing::plans))
        .route("/v1/billing/subscription", get(billing::subscription))
        .route("/v1/billing/checkout", post(billing::checkout))
        .route("/v1/billing/invoices", get(billing::invoices))
        .route("/v1/billing/invoices/{id}/print", get(billing::invoice_print))
        .route("/v1/billing/payments", get(billing::payments))
        .route("/v1/billing/refunds", get(billing::refunds))
        .route("/v1/billing/mock/pay/{reference}", get(billing::mock_pay_page))
        .route("/v1/billing/webhooks/{provider}", post(billing::webhook))
        .route("/v1/admin/billing/overview", get(billing::admin_overview))
        .route("/v1/admin/billing/payments", get(billing::admin_payments))
        .route("/v1/admin/billing/payments/{id}/confirm", post(billing::admin_confirm_payment))
        .route("/v1/admin/billing/payments/{id}/refund", post(billing::admin_refund))
        .route("/v1/admin/billing/subscriptions/{business_id}/adjust", post(billing::admin_adjust_subscription))
        .route("/v1/admin/billing/transfers/import", post(billing::admin_import_transfers))
        .route("/v1/admin/billing/export.csv", get(billing::admin_export_csv))
        .route("/v1/admin/billing/plans/{id}", put(billing::admin_update_plan))
        .route("/v1/admin/billing/config", get(billing::admin_config))
        .route("/v1/sync/push", post(sync::push))
        .route("/v1/sync/pull", get(sync::pull))
        .route("/v1/audit", get(sync::audit_log))
        .layer(DefaultBodyLimit::max(2_500_000))
        .layer(RequestBodyLimitLayer::new(2_500_000))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .layer(PropagateRequestIdLayer::new(HeaderName::from_static("x-request-id")))
        .layer(SetRequestIdLayer::new(HeaderName::from_static("x-request-id"), MakeRequestUuid))
        .layer(cors)
        .layer(middleware::from_fn_with_state(state.clone(), count_metrics))
        .layer(middleware::from_fn_with_state(state.clone(), rate_limit))
        .layer(middleware::from_fn_with_state(state.clone(), entitlement_guard))
        .layer(middleware::from_fn(security_headers))
        .with_state(state)
}

#[tokio::main]
async fn main() {
    let settings = match Settings::from_env() {
        Ok(s) => s,
        Err(err) => {
            eprintln!("configuration error: {err}");
            eprintln!("run `bun run doctor` or `bun run setup` to create .env from config/env.manifest.json");
            std::process::exit(2);
        }
    };
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(|a| a.as_str()) == Some("openapi") {
        let doc = routes::openapi_doc();
        println!("{}", serde_json::to_string_pretty(&doc).expect("openapi serialization"));
        return;
    }
    init_tracing(settings.env.is_production());

    let db = match Db::connect(&settings.database_url, managie_db::DEFAULT_MAX_CONNECTIONS).await {
        Ok(db) => db,
        Err(err) => {
            eprintln!("database connection failed: {err}");
            std::process::exit(1);
        }
    };
    if let Err(err) = db.migrate().await {
        eprintln!("migration failed: {err}");
        std::process::exit(1);
    }
    if args.get(1).map(|a| a.as_str()) == Some("migrate") {
        println!("migrations applied");
        return;
    }

    let state = AppState::new(
        db.clone(),
        settings.clone(),
        Metrics::new(),
        Arc::new(CapturingSender::new()),
    );
    let health_state = state.clone();
    let app = build_router(state);
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(60));
        loop {
            interval.tick().await;
            if let Ok(recovered) = managie_jobs::recover_stale(health_state.db.pool(), std::time::Duration::from_secs(300)).await {
                if recovered > 0 {
                    tracing::info!(recovered, "recovered stale jobs");
                }
            }
        }
    });

    let listener = match tokio::net::TcpListener::bind(&settings.bind).await {
        Ok(l) => l,
        Err(err) => {
            eprintln!("cannot bind {}: {err}", settings.bind);
            std::process::exit(1);
        }
    };
    tracing::info!(bind = %settings.bind, env = ?settings.env, "managie-api started");
    println!("managie-api listening on http://{}", settings.bind);
    let result = axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
        tracing::info!("shutdown signal received");
    })
    .await;
    if let Err(err) = result {
        eprintln!("server error: {err}");
        std::process::exit(1);
    }
}

#[allow(dead_code)]
async fn _status(_: StatusCode) {}
