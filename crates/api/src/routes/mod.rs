//! Route modules and public metadata endpoints.

pub mod auth;
pub mod billing;
pub mod businesses;
pub mod catalog;
pub mod documents;
pub mod pay;
pub mod reports;
pub mod sales;
pub mod sync;


use crate::error::{ApiError, Problem};
use crate::state::AppState;
use axum::Json;
use axum::extract::State;
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use serde_json::{Value, json};
use utoipa::{OpenApi, ToSchema};

/// Health payload.
#[derive(Debug, serde::Serialize, ToSchema)]
pub struct Health {
    /// Service status.
    pub status: String,
    /// Service version.
    pub version: String,
}

/// Liveness probe.
#[utoipa::path(get, path = "/healthz", tag = "meta", responses((status = 200, body = Health)))]
pub async fn healthz() -> Json<Health> {
    Json(Health { status: "ok".to_string(), version: env!("CARGO_PKG_VERSION").to_string() })
}

/// Readiness probe (checks PostgreSQL).
#[utoipa::path(get, path = "/readyz", tag = "meta", responses((status = 200, body = Health), (status = 503, body = Health)))]
pub async fn readyz(State(state): State<AppState>) -> Response {
    match state.db.ping().await {
        Ok(()) => (StatusCode::OK, Json(Health { status: "ready".to_string(), version: env!("CARGO_PKG_VERSION").to_string() })).into_response(),
        Err(_) => (StatusCode::SERVICE_UNAVAILABLE, Json(Health { status: "database_unavailable".to_string(), version: env!("CARGO_PKG_VERSION").to_string() })).into_response(),
    }
}

/// Prometheus metrics. Requires `Authorization: Bearer <METRICS_TOKEN>` when a token is set;
/// in production the endpoint is hidden (404) when no token is configured.
pub async fn metrics(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let expected = state.settings.metrics_token.as_deref().filter(|t| !t.is_empty());
    match expected {
        Some(token) => {
            let provided = headers
                .get(header::AUTHORIZATION)
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.strip_prefix("Bearer "))
                .unwrap_or("");
            if provided != token {
                return ApiError::unauthorized("metrics token required").into_response();
            }
        }
        None if state.settings.env.is_production() => {
            return ApiError::not_found("metrics are disabled").into_response();
        }
        None => {}
    }
    (
        [(header::CONTENT_TYPE, "text/plain; version=0.0.4")],
        state.metrics.render(),
    )
        .into_response()
}

/// OpenAPI 3.1 document.
pub async fn openapi() -> Json<Value> {
    Json(openapi_doc())
}

/// OpenAPI 3.1 document with every path template parameter declared.
pub fn openapi_doc() -> Value {
    let mut value = serde_json::to_value(ApiDoc::openapi()).unwrap_or_else(|_| json!({}));
    add_missing_path_params(&mut value);
    value
}

/// utoipa does not infer path parameters from `Path<T>` extractors; declare them from the path template.
fn add_missing_path_params(value: &mut Value) {
    let Some(paths) = value.get_mut("paths").and_then(|p| p.as_object_mut()) else {
        return;
    };
    for (path, item) in paths.iter_mut() {
        let names: Vec<String> = path
            .split('{')
            .skip(1)
            .filter_map(|chunk| chunk.split('}').next())
            .map(|s| s.to_string())
            .collect();
        if names.is_empty() {
            continue;
        }
        let Some(operations) = item.as_object_mut() else { continue };
        for method in ["get", "post", "put", "patch", "delete"] {
            let Some(operation) = operations.get_mut(method).and_then(|o| o.as_object_mut()) else {
                continue;
            };
            let params = operation
                .entry("parameters")
                .or_insert_with(|| json!([]))
                .as_array_mut();
            let Some(params) = params else { continue };
            for name in &names {
                let declared = params.iter().any(|p| {
                    p.get("in").and_then(|v| v.as_str()) == Some("path")
                        && p.get("name").and_then(|v| v.as_str()) == Some(name.as_str())
                });
                if declared {
                    continue;
                }
                let schema = if name == "id" {
                    json!({"type": "string", "format": "uuid"})
                } else {
                    json!({"type": "string"})
                };
                params.push(json!({"name": name, "in": "path", "required": true, "schema": schema}));
            }
        }
    }
}

/// Public metadata: presets, modules, payment methods, min client version.
pub async fn meta(State(state): State<AppState>) -> Json<Value> {
    let business_types: Vec<Value> = ["epicerie", "superette", "boutique", "quincaillerie", "grossiste", "distributeur"]
        .iter()
        .filter_map(|value| managie_domain::modules::BusinessType::parse(value))
        .map(|bt| {
            json!({
                "id": bt.as_str(),
                "modules": bt.default_modules().iter().map(|m| m.as_str()).collect::<Vec<_>>(),
                "wholesale": bt.enables_wholesale(),
            })
        })
        .collect();
    Json(json!({
        "name": "managie.ma",
        "version": env!("CARGO_PKG_VERSION"),
        "min_app_version": state.settings.min_app_version,
        "business_types": business_types,
        "payment_methods": ["cash", "card", "cheque", "transfer", "bill_of_exchange", "mobile_wallet", "credit"],
        "document_types": ["devis", "commande", "bl", "facture", "avoir", "ticket"],
        "locales": ["fr", "ar", "en"],
        "timezone": "Africa/Casablanca",
        "currency": "MAD",
        "tax_rates_default": [
            {"id": "tva20", "label": "TVA 20 %", "rate_bp": 2000},
            {"id": "tva14", "label": "TVA 14 %", "rate_bp": 1400},
            {"id": "tva10", "label": "TVA 10 %", "rate_bp": 1000},
            {"id": "tva7", "label": "TVA 7 %", "rate_bp": 700},
            {"id": "exempt", "label": "Exonéré", "rate_bp": 0}
        ],
    }))
}

/// Declare problem responses in the OpenAPI components.
#[derive(OpenApi)]
#[openapi(
    info(title = "managie.ma API", version = "0.1.0", description = "Stock, sales and invoicing API for Moroccan shops."),
    paths(
        healthz, readyz,
        auth::register, auth::login, auth::refresh, auth::logout, auth::me, auth::demo,
        auth::set_pin, auth::clear_pin, auth::verify_pin, auth::delete_account,
        businesses::list, businesses::create, businesses::current, businesses::update, businesses::members,
        businesses::get_logo, businesses::put_logo, businesses::delete_logo,
        businesses::list_tax_rates, businesses::upsert_tax_rate, businesses::delete_tax_rate,
        catalog::list_categories, catalog::create_category, catalog::update_category, catalog::delete_category,
        catalog::list_suppliers, catalog::create_supplier, catalog::update_supplier, catalog::delete_supplier,
        catalog::list_customers, catalog::get_customer, catalog::upsert_customer, catalog::delete_customer,
        catalog::list_products, catalog::get_product, catalog::get_product_by_barcode,
        catalog::create_product, catalog::update_product, catalog::delete_product,
        catalog::import_products, catalog::export_products,
        catalog::list_stock, catalog::stock_alerts, catalog::list_movements, catalog::create_movement,
        catalog::create_count, catalog::valuation,
        sales::create_sale, sales::list_sales, sales::get_sale, sales::get_ticket,
        sales::create_payment, sales::list_payments,
        sales::current_session, sales::list_sessions, sales::open_session, sales::add_cash_movement,
        sales::z_report, sales::close_session, sales::close_current_session,
        documents::list_documents, documents::create_document, documents::get_document,
        documents::update_document, documents::delete_document, documents::issue_document,
        documents::credit_note, documents::document_pdf, documents::document_export,
        reports::summary, reports::tva, reports::valuation, reports::ageing, reports::export_json, reports::export_csv,
        sync::push, sync::pull, sync::audit_log,
        billing::plans, billing::subscription, billing::checkout, billing::invoices, billing::invoice_print,
        billing::payments, billing::refunds,         billing::mock_pay_page, billing::webhook,
        pay::pay_config, pay::get_ticket, pay::declare, pay::checkout, pay::webhook, pay::create_link, pay::revoke_link,
        pay::list_attempts, pay::confirm_attempt, pay::reject_attempt, pay::list_ticket_payments,
        pay::list_notifications, pay::read_all_notifications, pay::log_reprint,
        billing::admin_overview, billing::admin_payments, billing::admin_confirm_payment, billing::admin_refund,
        billing::admin_adjust_subscription, billing::admin_import_transfers, billing::admin_export_csv,
        billing::admin_update_plan, billing::admin_config
    ),
    components(schemas(
        Health, Problem,
        managie_db::models::User, managie_db::models::Business, managie_db::models::BusinessAccess,
        managie_db::models::Category, managie_db::models::Supplier, managie_db::models::Customer,
        managie_db::models::TaxRateRow, managie_db::models::Product, managie_db::models::StockMovementRow,
        managie_db::models::StockLevel, managie_db::models::Sale, managie_db::models::SaleLine,
        managie_db::models::SalePayment, managie_db::models::SaleDetail, managie_db::models::Document,
        managie_db::models::DocumentLine, managie_db::models::DocumentDetail, managie_db::models::Payment,
        managie_db::models::PaymentAllocation, managie_db::models::CashSession, managie_db::models::CashMovement,
        managie_db::models::AuditEntry, managie_db::models::SyncChange,
        auth::RegisterInput, auth::LoginInput, auth::RefreshInput, auth::AuthResponse, auth::MeResponse,
        auth::PinInput, auth::PinResult, auth::DeleteAccountInput,
        businesses::BusinessInput, businesses::MemberView, businesses::LogoInput,
        managie_db::catalog::CategoryInput, managie_db::catalog::SupplierInput, managie_db::catalog::CustomerInput,
        managie_db::catalog::TaxRateInput, managie_db::catalog::ProductInput, managie_db::catalog::MovementInput,
        catalog::ImportSummary, catalog::ImportError, catalog::CountItem, catalog::CountInput,
        managie_db::sales::SaleInput, managie_db::sales::SaleLineInput, managie_db::sales::SalePaymentInput,
        managie_db::sales::PaymentInput, managie_db::sales::PaymentResult, managie_db::sales::SaleTicket,
        managie_db::cash::OpenSessionInput, managie_db::cash::CashMovementInput, managie_db::cash::CloseSessionInput,
        managie_db::cash::MethodTotal, managie_db::cash::ZReport,
        managie_db::documents::DocumentLineInputDto, managie_db::documents::DocumentInput, documents::CreditNoteInput,
        managie_db::reports::DailyPoint, managie_db::reports::MethodSummary, managie_db::reports::TopProduct,
        managie_db::reports::SummaryReport, managie_db::reports::TvaLine, managie_db::reports::TvaReport,
        managie_db::reports::ValuationReport, managie_db::reports::AgeingCustomer, managie_db::reports::AgeingReport,
        managie_db::documents::UnpaidInvoice,
        sync::SyncCommand, sync::SyncPushInput, sync::SyncCommandResult, sync::SyncPushResponse,
        sync::SyncPullResponse,
        billing::PlanView, billing::BankInstructions, billing::SubscriptionView, billing::InvoiceView,
        billing::PaymentView, billing::RefundView, billing::CheckoutInput, billing::CheckoutResponse,
        billing::WebhookAck, billing::AdminOverview, billing::SubscriptionDue, billing::ConfirmPaymentInput,
        billing::RefundInput, billing::AdjustSubscriptionInput, billing::ImportTransfersInput,
        billing::ImportLineResult, billing::ImportTransfersResult, billing::UpdatePlanInput, billing::BillingConfigView,
        managie_db::billing::AdminPaymentRow, managie_db::billing::MonthlyRevenue,
        managie_db::pay::PublicPayTicket, managie_db::pay::PayLinkView, managie_db::pay::TicketPayment,
        managie_db::pay::PaymentAttemptView, managie_db::pay::Notification,
        pay::DeclareInput, pay::PayCheckoutInput, pay::PayCheckoutResponse, pay::PayConfig, pay::WebhookAck, pay::PayLinkResponse, pay::ReprintInput
    )),
    modifiers(&SecurityAddon),
    tags((name = "meta", description = "Health, metrics, metadata"), (name = "billing", description = "Subscriptions, invoices, payments, refunds and admin billing"))
)]
pub struct ApiDoc;

struct SecurityAddon;

impl utoipa::Modify for SecurityAddon {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        if let Some(components) = openapi.components.as_mut() {
            components.add_security_scheme(
                "bearer_auth",
                utoipa::openapi::security::SecurityScheme::Http(
                    utoipa::openapi::security::HttpBuilder::new()
                        .scheme(utoipa::openapi::security::HttpAuthScheme::Bearer)
                        .bearer_format("opaque")
                        .build(),
                ),
            );
        }
    }
}

/// Helper for handlers that return validation errors.
pub fn validation_error(message: impl Into<String>) -> ApiError {
    ApiError::validation(message)
}
