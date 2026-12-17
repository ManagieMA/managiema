//! Catalogue, customers, suppliers, products, CSV import/export and stock endpoints.

use crate::error::{ApiError, Problem};
use crate::extract::Tenant;
use crate::state::AppState;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::{NaiveDate, Utc};
use managie_db::catalog::{
    self, CategoryInput, CustomerInput, MovementInput, ProductInput, SupplierInput,
};
use managie_db::models::{Category, Customer, Product, StockLevel, StockMovementRow, Supplier};
use managie_domain::csv::{parse_csv, to_csv};
use managie_domain::money::{MoneyLocale, format_money_plain, parse_amount_to_centimes, parse_quantity_milli};
use managie_domain::permissions::Permission;
use managie_domain::time::casablanca_date_key;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use utoipa::ToSchema;
use uuid::Uuid;

fn param<'a>(q: &'a HashMap<String, String>, key: &str) -> Option<&'a str> {
    q.get(key).map(|s| s.as_str()).filter(|s| !s.is_empty())
}

fn today_casablanca() -> NaiveDate {
    let parts = managie_domain::time::casablanca_parts(Utc::now());
    NaiveDate::from_ymd_opt(parts.year, parts.month, parts.day).unwrap_or_else(|| Utc::now().date_naive())
}

// ---------- Categories ----------

/// List categories.
#[utoipa::path(get, path = "/v1/categories", tag = "catalog", responses((status = 200, body = Vec<Category>)), security(("bearer_auth" = [])))]
pub async fn list_categories(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<Category>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = catalog::list_categories(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Create a category.
#[utoipa::path(post, path = "/v1/categories", tag = "catalog", request_body = CategoryInput,
    responses((status = 201, body = Category), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_category(State(state): State<AppState>, tenant: Tenant, Json(input): Json<CategoryInput>) -> Result<(StatusCode, Json<Category>), ApiError> {
    tenant.require(Permission::ProductsWrite)?;
    if input.name.trim().is_empty() {
        return Err(ApiError::validation("name is required"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let row = catalog::insert_category(&mut tx, tenant.business_id, Some(tenant.user_id), &input).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)))
}

/// Update a category.
#[utoipa::path(patch, path = "/v1/categories/{id}", tag = "catalog", request_body = CategoryInput,
    responses((status = 200, body = Category), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn update_category(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>, Json(input): Json<CategoryInput>) -> Result<Json<Category>, ApiError> {
    tenant.require(Permission::ProductsWrite)?;
    if input.name.trim().is_empty() {
        return Err(ApiError::validation("name is required"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let row = catalog::update_category(&mut tx, tenant.business_id, Some(tenant.user_id), id, &input).await?
        .ok_or_else(|| ApiError::not_found("category not found"))?;
    tx.commit().await?;
    Ok(Json(row))
}

/// Delete a category.
#[utoipa::path(delete, path = "/v1/categories/{id}", tag = "catalog", responses((status = 204), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn delete_category(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::ProductsWrite)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let deleted = catalog::delete_category(&mut tx, tenant.business_id, Some(tenant.user_id), id).await?;
    tx.commit().await?;
    if deleted { Ok(StatusCode::NO_CONTENT) } else { Err(ApiError::not_found("category not found")) }
}

// ---------- Suppliers ----------

/// List suppliers.
#[utoipa::path(get, path = "/v1/suppliers", tag = "catalog", responses((status = 200, body = Vec<Supplier>)), security(("bearer_auth" = [])))]
pub async fn list_suppliers(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<Supplier>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = catalog::list_suppliers(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Create a supplier.
#[utoipa::path(post, path = "/v1/suppliers", tag = "catalog", request_body = SupplierInput,
    responses((status = 201, body = Supplier), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_supplier(State(state): State<AppState>, tenant: Tenant, Json(input): Json<SupplierInput>) -> Result<(StatusCode, Json<Supplier>), ApiError> {
    tenant.require(Permission::SuppliersManage)?;
    if input.name.trim().is_empty() {
        return Err(ApiError::validation("name is required"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let row = catalog::insert_supplier(&mut tx, tenant.business_id, Some(tenant.user_id), &input).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)))
}

/// Update a supplier.
#[utoipa::path(patch, path = "/v1/suppliers/{id}", tag = "catalog", request_body = SupplierInput,
    responses((status = 200, body = Supplier), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn update_supplier(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>, Json(input): Json<SupplierInput>) -> Result<Json<Supplier>, ApiError> {
    tenant.require(Permission::SuppliersManage)?;
    if input.name.trim().is_empty() {
        return Err(ApiError::validation("name is required"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let row = catalog::update_supplier(&mut tx, tenant.business_id, Some(tenant.user_id), id, &input).await?
        .ok_or_else(|| ApiError::not_found("supplier not found"))?;
    tx.commit().await?;
    Ok(Json(row))
}

/// Delete a supplier.
#[utoipa::path(delete, path = "/v1/suppliers/{id}", tag = "catalog", responses((status = 204), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn delete_supplier(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::SuppliersManage)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let deleted = catalog::delete_supplier(&mut tx, tenant.business_id, Some(tenant.user_id), id).await?;
    tx.commit().await?;
    if deleted { Ok(StatusCode::NO_CONTENT) } else { Err(ApiError::not_found("supplier not found")) }
}

// ---------- Customers ----------

/// List customers with balances.
#[utoipa::path(get, path = "/v1/customers", tag = "catalog", responses((status = 200, body = Vec<Customer>)), security(("bearer_auth" = [])))]
pub async fn list_customers(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<Customer>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = catalog::list_customers(&mut tx, tenant.business_id, today_casablanca()).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Get one customer.
#[utoipa::path(get, path = "/v1/customers/{id}", tag = "catalog", responses((status = 200, body = Customer), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn get_customer(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<Customer>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let row = catalog::get_customer(&mut tx, tenant.business_id, id, today_casablanca()).await?
        .ok_or_else(|| ApiError::not_found("customer not found"))?;
    tx.commit().await?;
    Ok(Json(row))
}

fn validate_customer(input: &CustomerInput) -> Result<(), ApiError> {
    if input.name.trim().is_empty() {
        return Err(ApiError::validation("name is required"));
    }
    if let Some(ice) = &input.ice {
        if !ice.trim().is_empty() && !managie_domain::identifiers::is_valid_ice(ice) {
            return Err(ApiError::validation("client ICE must contain exactly 15 digits"));
        }
    }
    if let Some(phone) = &input.phone {
        if !phone.trim().is_empty() && managie_domain::identifiers::normalize_moroccan_phone(phone).is_err() {
            return Err(ApiError::validation("phone must be a valid Moroccan number"));
        }
    }
    if input.credit_limit < 0 {
        return Err(ApiError::validation("credit_limit must be non-negative"));
    }
    Ok(())
}

/// Create or update a customer (upsert when id is provided).
#[utoipa::path(post, path = "/v1/customers", tag = "catalog", request_body = CustomerInput,
    responses((status = 201, body = Customer), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn upsert_customer(State(state): State<AppState>, tenant: Tenant, Json(input): Json<CustomerInput>) -> Result<(StatusCode, Json<Customer>), ApiError> {
    tenant.require(Permission::SalesCreate)?;
    validate_customer(&input)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let row = catalog::upsert_customer(&mut tx, tenant.business_id, Some(tenant.user_id), &input).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)))
}

/// Delete a customer (only when they have no documents).
#[utoipa::path(delete, path = "/v1/customers/{id}", tag = "catalog", responses((status = 204), (status = 409, body = Problem)), security(("bearer_auth" = [])))]
pub async fn delete_customer(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::SalesCreate)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    match catalog::delete_customer(&mut tx, tenant.business_id, Some(tenant.user_id), id).await? {
        Ok(()) => {
            tx.commit().await?;
            Ok(StatusCode::NO_CONTENT)
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::conflict(message))
        }
    }
}

// ---------- Products ----------

/// List products.
#[utoipa::path(get, path = "/v1/products", tag = "catalog",
    params(("q" = Option<String>, Query, description = "Search name, SKU, barcode"), ("category_id" = Option<Uuid>, Query, description = "Category filter"), ("include_inactive" = Option<bool>, Query, description = "Include disabled products")),
    responses((status = 200, body = Vec<Product>)), security(("bearer_auth" = [])))]
pub async fn list_products(
    State(state): State<AppState>,
    tenant: Tenant,
    Query(q): Query<HashMap<String, String>>,
) -> Result<Json<Vec<Product>>, ApiError> {
    let category_id = match param(&q, "category_id") {
        Some(raw) => Some(Uuid::parse_str(raw).map_err(|_| ApiError::validation("invalid category_id"))?),
        None => None,
    };
    let include_inactive = param(&q, "include_inactive") == Some("true");
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = catalog::list_products(&mut tx, tenant.business_id, param(&q, "q"), category_id, include_inactive).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Get one product.
#[utoipa::path(get, path = "/v1/products/{id}", tag = "catalog", responses((status = 200, body = Product), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn get_product(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<Product>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let row = catalog::get_product(&mut tx, tenant.business_id, id).await?
        .ok_or_else(|| ApiError::not_found("product not found"))?;
    tx.commit().await?;
    Ok(Json(row))
}

/// Look up a product by barcode.
#[utoipa::path(get, path = "/v1/products/barcode/{code}", tag = "catalog", responses((status = 200, body = Product), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn get_product_by_barcode(State(state): State<AppState>, tenant: Tenant, Path(code): Path<String>) -> Result<Json<Product>, ApiError> {
    if code.len() > 64 {
        return Err(ApiError::validation("barcode too long"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let row = catalog::find_product_by_barcode(&mut tx, tenant.business_id, &code).await?
        .ok_or_else(|| ApiError::not_found("product not found"))?;
    tx.commit().await?;
    Ok(Json(row))
}

fn validate_product(input: &ProductInput) -> Result<(), ApiError> {
    if input.name.trim().is_empty() || input.name.len() > 200 {
        return Err(ApiError::validation("name is required (max 200 characters)"));
    }
    if input.purchase_price < 0 || input.sell_price < 0 {
        return Err(ApiError::validation("prices must be non-negative"));
    }
    if !matches!(input.unit.as_str(), "piece" | "kg" | "litre" | "pack") {
        return Err(ApiError::validation("unit must be piece, kg, litre or pack"));
    }
    if input.barcodes.len() > 20 || input.barcodes.iter().any(|b| b.len() > 64) {
        return Err(ApiError::validation("too many or too long barcodes"));
    }
    Ok(())
}

async fn upsert_product_tx(state: &AppState, tenant: &Tenant, input: &ProductInput) -> Result<(StatusCode, Json<Product>), ApiError> {
    validate_product(input)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let is_new = input.id.is_none();
    let product = match catalog::upsert_product(&mut tx, tenant.business_id, Some(tenant.user_id), input).await? {
        Ok(p) => p,
        Err(message) => {
            tx.rollback().await?;
            return Err(ApiError::validation(message));
        }
    };
    if let Some(stock) = input.stock_milli {
        if stock > 0 && is_new {
            let movement = StockMovementRow {
                business_id: tenant.business_id,
                id: Uuid::now_v7(),
                product_id: product.id,
                at: Utc::now(),
                kind: "opening".to_string(),
                quantity_milli: stock,
                unit_cost: Some(input.purchase_price),
                reason: Some("Stock initial".to_string()),
                reference: None,
                idempotency_key: Some(format!("opening-{}", product.id)),
                created_at: Utc::now(),
            };
            match catalog::record_movement(&mut tx, tenant.business_id, Some(tenant.user_id), business.allow_negative_stock, &movement).await? {
                Ok(_) => {}
                Err(message) => {
                    tx.rollback().await?;
                    return Err(ApiError::validation(message));
                }
            }
        }
    }
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(product)))
}

/// Create a product.
#[utoipa::path(post, path = "/v1/products", tag = "catalog", request_body = ProductInput,
    responses((status = 201, body = Product), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_product(State(state): State<AppState>, tenant: Tenant, Json(input): Json<ProductInput>) -> Result<(StatusCode, Json<Product>), ApiError> {
    tenant.require(Permission::ProductsWrite)?;
    upsert_product_tx(&state, &tenant, &input).await
}

/// Update a product.
#[utoipa::path(patch, path = "/v1/products/{id}", tag = "catalog", request_body = ProductInput,
    responses((status = 200, body = Product), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn update_product(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>, Json(mut input): Json<ProductInput>) -> Result<Json<Product>, ApiError> {
    tenant.require(Permission::ProductsWrite)?;
    input.id = Some(id);
    let (_, Json(product)) = upsert_product_tx(&state, &tenant, &input).await?;
    Ok(Json(product))
}

/// Deactivate a product.
#[utoipa::path(delete, path = "/v1/products/{id}", tag = "catalog", responses((status = 204), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn delete_product(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::ProductsWrite)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let ok = catalog::deactivate_product(&mut tx, tenant.business_id, Some(tenant.user_id), id).await?;
    tx.commit().await?;
    if ok { Ok(StatusCode::NO_CONTENT) } else { Err(ApiError::not_found("product not found")) }
}

/// Import summary.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct ImportSummary {
    /// Rows imported.
    pub imported: i64,
    /// Rows skipped.
    pub skipped: i64,
    /// Row errors (line + message).
    pub errors: Vec<ImportError>,
}

/// One import row error.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct ImportError {
    /// 1-based CSV line.
    pub line: usize,
    /// Message.
    pub message: String,
}

fn find_col(headers: &[String], name: &str) -> Option<usize> {
    headers.iter().position(|h| h.trim().eq_ignore_ascii_case(name))
}

/// Import products from CSV. Header row required. Values: prices in DH, quantities in units.
#[utoipa::path(post, path = "/v1/products/import", tag = "catalog", request_body = String,
    responses((status = 200, body = ImportSummary), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn import_products(State(state): State<AppState>, tenant: Tenant, body: Bytes) -> Result<Json<ImportSummary>, ApiError> {
    tenant.require(Permission::ProductsWrite)?;
    if body.len() > 2_000_000 {
        return Err(ApiError::validation("CSV file too large (max 2 MB)"));
    }
    let text = std::str::from_utf8(&body).map_err(|_| ApiError::validation("CSV must be UTF-8"))?;
    let records = parse_csv(text).map_err(|e| ApiError::validation(format!("invalid CSV: {e}")))?;
    if records.is_empty() {
        return Err(ApiError::validation("CSV is empty"));
    }
    if records.len() > 5001 {
        return Err(ApiError::validation("too many rows (max 5000 products per import)"));
    }
    let headers = &records[0].cells;
    let col_name = find_col(headers, "name").or_else(|| find_col(headers, "nom")).ok_or_else(|| ApiError::validation("missing 'name' column"))?;
    let col_price = find_col(headers, "sell_price").or_else(|| find_col(headers, "prix_vente")).ok_or_else(|| ApiError::validation("missing 'sell_price' column"))?;
    let col_skey = find_col(headers, "sku");
    let col_ar = find_col(headers, "name_ar");
    let col_barcodes = find_col(headers, "barcodes");
    let col_category = find_col(headers, "category");
    let col_supplier = find_col(headers, "supplier");
    let col_unit = find_col(headers, "unit");
    let col_purchase = find_col(headers, "purchase_price");
    let col_tax = find_col(headers, "tax_rate_id");
    let col_min = find_col(headers, "min_stock");
    let col_reorder = find_col(headers, "reorder_qty");
    let col_stock = find_col(headers, "stock");

    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let categories = catalog::list_categories(&mut tx, tenant.business_id).await?;
    let suppliers = catalog::list_suppliers(&mut tx, tenant.business_id).await?;
    let mut imported = 0_i64;
    let mut skipped = 0_i64;
    let mut errors: Vec<ImportError> = Vec::new();
    for record in records.iter().skip(1) {
        let cell = |idx: Option<usize>| idx.and_then(|i| record.cells.get(i)).map(|s| s.trim()).unwrap_or("");
        if record.cells.iter().all(|c| c.trim().is_empty()) {
            continue;
        }
        let name = cell(Some(col_name));
        if name.is_empty() {
            skipped += 1;
            errors.push(ImportError { line: record.line, message: "missing name".into() });
            continue;
        }
        let sell_price = match parse_amount_to_centimes(cell(Some(col_price))) {
            Ok(c) if c.value() >= 0 => c.value(),
            _ => {
                skipped += 1;
                errors.push(ImportError { line: record.line, message: "invalid sell_price".into() });
                continue;
            }
        };
        let purchase_price = cell(col_purchase);
        let purchase_price = if purchase_price.is_empty() { 0 } else {
            match parse_amount_to_centimes(purchase_price) {
                Ok(c) if c.value() >= 0 => c.value(),
                _ => {
                    skipped += 1;
                    errors.push(ImportError { line: record.line, message: "invalid purchase_price".into() });
                    continue;
                }
            }
        };
        let min_stock = if cell(col_min).is_empty() { 0 } else {
            match parse_quantity_milli(cell(col_min)) { Ok(q) => q.value(), Err(_) => { skipped += 1; errors.push(ImportError { line: record.line, message: "invalid min_stock".into() }); continue; } }
        };
        let reorder_qty = if cell(col_reorder).is_empty() { min_stock } else {
            match parse_quantity_milli(cell(col_reorder)) { Ok(q) => q.value(), Err(_) => { skipped += 1; errors.push(ImportError { line: record.line, message: "invalid reorder_qty".into() }); continue; } }
        };
        let stock = if cell(col_stock).is_empty() { None } else {
            match parse_quantity_milli(cell(col_stock)) { Ok(q) => Some(q.value()), Err(_) => { skipped += 1; errors.push(ImportError { line: record.line, message: "invalid stock".into() }); continue; } }
        };
        let category_id = categories.iter().find(|c| c.name.eq_ignore_ascii_case(cell(col_category))).map(|c| c.id);
        let supplier_id = suppliers.iter().find(|s| s.name.eq_ignore_ascii_case(cell(col_supplier))).map(|s| s.id);
        let unit = match cell(col_unit) {
            "kg" | "litre" | "pack" => cell(col_unit).to_string(),
            _ => "piece".to_string(),
        };
        let barcodes: Vec<String> = cell(col_barcodes).split([';', '|']).map(|s| s.trim()).filter(|s| !s.is_empty()).map(|s| s.to_string()).collect();
        let tax_rate_id = if cell(col_tax).is_empty() { "tva20".to_string() } else { cell(col_tax).to_string() };
        let input = ProductInput {
            id: None,
            name: name.to_string(),
            name_ar: Some(cell(col_ar)).filter(|s| !s.is_empty()).map(|s| s.to_string()),
            sku: cell(col_skey).to_string(),
            barcodes,
            category_id,
            supplier_id,
            unit,
            purchase_price,
            sell_price,
            tax_rate_id,
            min_stock_milli: min_stock,
            reorder_qty_milli: reorder_qty,
            active: true,
            expiry_date: None,
            stock_milli: None,
        };
        match catalog::upsert_product(&mut tx, tenant.business_id, Some(tenant.user_id), &input).await? {
            Ok(product) => {
                imported += 1;
                if let Some(stock) = stock {
                    if stock > 0 {
                        let movement = StockMovementRow {
                            business_id: tenant.business_id,
                            id: Uuid::now_v7(),
                            product_id: product.id,
                            at: Utc::now(),
                            kind: "opening".to_string(),
                            quantity_milli: stock,
                            unit_cost: Some(purchase_price),
                            reason: Some("Import CSV".to_string()),
                            reference: None,
                            idempotency_key: Some(format!("import-opening-{}", product.id)),
                            created_at: Utc::now(),
                        };
                        let _ = catalog::record_movement(&mut tx, tenant.business_id, Some(tenant.user_id), business.allow_negative_stock, &movement).await?;
                    }
                }
            }
            Err(message) => {
                skipped += 1;
                errors.push(ImportError { line: record.line, message });
            }
        }
    }
    tx.commit().await?;
    Ok(Json(ImportSummary { imported, skipped, errors }))
}

/// Export products as CSV (formula-injection safe).
#[utoipa::path(get, path = "/v1/products/export.csv", tag = "catalog", responses((status = 200)), security(("bearer_auth" = [])))]
pub async fn export_products(State(state): State<AppState>, tenant: Tenant) -> Result<Response, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let products = catalog::list_products(&mut tx, tenant.business_id, None, None, true).await?;
    let levels = catalog::stock_levels(&mut tx, tenant.business_id, true).await?;
    tx.commit().await?;
    let stock_map: HashMap<Uuid, i64> = levels.iter().map(|l| (l.product_id, l.quantity_milli)).collect();
    let mut rows: Vec<Vec<String>> = vec![vec![
        "name".into(), "name_ar".into(), "sku".into(), "barcodes".into(), "unit".into(),
        "purchase_price".into(), "sell_price".into(), "tax_rate_id".into(), "min_stock".into(),
        "reorder_qty".into(), "stock".into(), "active".into(),
    ]];
    for p in &products {
        rows.push(vec![
            p.name.clone(),
            p.name_ar.clone().unwrap_or_default(),
            p.sku.clone(),
            p.barcodes.join(";"),
            p.unit.clone(),
            format_money_plain(MoneyLocale::Fr, p.purchase_price).trim_end_matches(" DH").replace(' ', "").replace(',', "."),
            format_money_plain(MoneyLocale::Fr, p.sell_price).trim_end_matches(" DH").replace(' ', "").replace(',', "."),
            p.tax_rate_id.clone(),
            format!("{}", p.min_stock_milli as f64 / 1000.0),
            format!("{}", p.reorder_qty_milli as f64 / 1000.0),
            format!("{}", stock_map.get(&p.id).copied().unwrap_or(0) as f64 / 1000.0),
            if p.active { "true".into() } else { "false".into() },
        ]);
    }
    let mut csv = to_csv(&rows);
    csv.push_str("\r\n");
    Ok((
        [
            (header::CONTENT_TYPE, "text/csv; charset=utf-8".to_string()),
            (header::CONTENT_DISPOSITION, "attachment; filename=\"produits.csv\"".to_string()),
        ],
        csv,
    )
        .into_response())
}

// ---------- Stock ----------

/// Current stock levels (ledger-derived, CMUP).
#[utoipa::path(get, path = "/v1/stock", tag = "stock", responses((status = 200, body = Vec<StockLevel>)), security(("bearer_auth" = [])))]
pub async fn list_stock(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<StockLevel>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let levels = catalog::stock_levels(&mut tx, tenant.business_id, business.allow_negative_stock).await?;
    tx.commit().await?;
    Ok(Json(levels))
}

/// Low-stock alerts.
#[utoipa::path(get, path = "/v1/stock/alerts", tag = "stock", responses((status = 200, body = Vec<StockLevel>)), security(("bearer_auth" = [])))]
pub async fn stock_alerts(State(state): State<AppState>, tenant: Tenant) -> Result<Json<Vec<StockLevel>>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let levels = catalog::stock_levels(&mut tx, tenant.business_id, business.allow_negative_stock).await?;
    tx.commit().await?;
    Ok(Json(levels.into_iter().filter(|l| l.low_stock).collect()))
}

/// List stock movements (newest first).
#[utoipa::path(get, path = "/v1/stock/movements", tag = "stock",
    params(("product_id" = Option<Uuid>, Query, description = "Filter by product"), ("limit" = Option<i64>, Query, description = "Max rows")),
    responses((status = 200, body = Vec<StockMovementRow>)), security(("bearer_auth" = [])))]
pub async fn list_movements(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<Vec<StockMovementRow>>, ApiError> {
    let product_id = match param(&q, "product_id") {
        Some(raw) => Some(Uuid::parse_str(raw).map_err(|_| ApiError::validation("invalid product_id"))?),
        None => None,
    };
    let limit = param(&q, "limit").and_then(|v| v.parse::<i64>().ok()).unwrap_or(200);
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = catalog::list_movements(&mut tx, tenant.business_id, product_id, limit).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Record a stock movement (adjustment, purchase receipt, etc.).
#[utoipa::path(post, path = "/v1/stock/movements", tag = "stock", request_body = MovementInput,
    responses((status = 201, body = StockMovementRow), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_movement(State(state): State<AppState>, tenant: Tenant, Json(input): Json<MovementInput>) -> Result<(StatusCode, Json<StockMovementRow>), ApiError> {
    let kind = managie_domain::ledger::MovementKind::parse(if input.kind.is_empty() { "adjustment" } else { &input.kind })
        .map_err(|e| ApiError::validation(e.to_string()))?;
    if matches!(kind, managie_domain::ledger::MovementKind::Sale) {
        return Err(ApiError::validation("use POST /v1/sales for sales"));
    }
    if kind.is_incoming() {
        tenant.require(Permission::PurchasesManage).or_else(|_| tenant.require(Permission::StockAdjust))?;
    } else {
        tenant.require(Permission::StockAdjust)?;
    }
    if input.quantity_milli == 0 {
        return Err(ApiError::validation("quantity_milli must not be zero"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let exists = catalog::get_product(&mut tx, tenant.business_id, input.product_id).await?.is_some();
    if !exists {
        return Err(ApiError::not_found("product not found"));
    }
    let movement = catalog::movement_from_input(&input, Utc::now(), kind).map_err(ApiError::validation)?;
    match catalog::record_movement(&mut tx, tenant.business_id, Some(tenant.user_id), business.allow_negative_stock, &movement).await? {
        Ok(_) => {
            tx.commit().await?;
            Ok((StatusCode::CREATED, Json(movement)))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// Inventory count line.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CountItem {
    /// Product id.
    pub product_id: Uuid,
    /// Counted quantity in thousandths.
    pub counted_milli: i64,
}

/// Inventory count input.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CountInput {
    /// Counted items.
    pub items: Vec<CountItem>,
    /// Reason.
    #[serde(default)]
    pub reason: Option<String>,
}

/// Record an inventory count: posts one `count` movement per product with a delta.
#[utoipa::path(post, path = "/v1/stock/counts", tag = "stock", request_body = CountInput,
    responses((status = 200, body = Vec<StockMovementRow>), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_count(State(state): State<AppState>, tenant: Tenant, Json(input): Json<CountInput>) -> Result<Json<Vec<StockMovementRow>>, ApiError> {
    tenant.require(Permission::StockCount)?;
    if input.items.is_empty() || input.items.len() > 1000 {
        return Err(ApiError::validation("items must contain between 1 and 1000 lines"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let levels = catalog::stock_levels(&mut tx, tenant.business_id, true).await?;
    let current: HashMap<Uuid, i64> = levels.iter().map(|l| (l.product_id, l.quantity_milli)).collect();
    let now = Utc::now();
    let reason = input.reason.clone().unwrap_or_else(|| "Inventaire".to_string());
    let mut inserted = Vec::new();
    for item in &input.items {
        let Some(&before) = current.get(&item.product_id) else {
            return Err(ApiError::validation("unknown product in count"));
        };
        if item.counted_milli < 0 {
            return Err(ApiError::validation("counted quantity must be non-negative"));
        }
        let delta = item.counted_milli - before;
        if delta == 0 {
            continue;
        }
        let movement = StockMovementRow {
            business_id: tenant.business_id,
            id: Uuid::now_v7(),
            product_id: item.product_id,
            at: now,
            kind: "count".to_string(),
            quantity_milli: delta,
            unit_cost: None,
            reason: Some(reason.clone()),
            reference: None,
            idempotency_key: None,
            created_at: now,
        };
        match catalog::record_movement(&mut tx, tenant.business_id, Some(tenant.user_id), business.allow_negative_stock, &movement).await? {
            Ok(_) => inserted.push(movement),
            Err(message) => {
                tx.rollback().await?;
                return Err(ApiError::validation(message));
            }
        }
    }
    tx.commit().await?;
    Ok(Json(inserted))
}

/// Stock valuation report (CMUP).
#[utoipa::path(get, path = "/v1/stock/valuation", tag = "stock", responses((status = 200, body = managie_db::reports::ValuationReport)), security(("bearer_auth" = [])))]
pub async fn valuation(State(state): State<AppState>, tenant: Tenant) -> Result<Json<managie_db::reports::ValuationReport>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let report = managie_db::reports::valuation(&mut tx, tenant.business_id, business.allow_negative_stock).await?;
    tx.commit().await?;
    Ok(Json(report))
}

fn _unused(_: NaiveDate) -> String {
    casablanca_date_key(Utc::now())
}
