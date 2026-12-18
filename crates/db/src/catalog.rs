//! Catalogue, customers, suppliers, tax rates, stock movements and stock levels.

use crate::audit;
use crate::models::{
    Category, Customer, Product, StockLevel, StockMovementRow, Supplier, TaxRateRow,
};
use chrono::{DateTime, NaiveDate, Utc};
use managie_domain::ledger::{LedgerOptions, MovementKind, StockMovement, apply_ledger};
use managie_domain::money::{Centimes, QuantityMilli};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection, Row};
use utoipa::ToSchema;
use uuid::Uuid;

/// Category input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CategoryInput {
    /// Name.
    pub name: String,
    /// Arabic name.
    #[serde(default)]
    pub name_ar: Option<String>,
}

/// Supplier input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SupplierInput {
    /// Name.
    pub name: String,
    /// City.
    #[serde(default)]
    pub city: Option<String>,
    /// Phone.
    #[serde(default)]
    pub phone: Option<String>,
    /// Email.
    #[serde(default)]
    pub email: Option<String>,
    /// ICE.
    #[serde(default)]
    pub ice: Option<String>,
}

/// Customer input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct CustomerInput {
    /// Optional id (client-generated UUIDv7 allowed for offline sync).
    #[serde(default)]
    pub id: Option<Uuid>,
    /// Name.
    pub name: String,
    /// ICE.
    #[serde(default)]
    pub ice: Option<String>,
    /// IF.
    #[serde(default)]
    pub if_number: Option<String>,
    /// RC.
    #[serde(default)]
    pub rc: Option<String>,
    /// Address.
    #[serde(default)]
    pub address: Option<String>,
    /// City.
    #[serde(default)]
    pub city: Option<String>,
    /// Phone.
    #[serde(default)]
    pub phone: Option<String>,
    /// Email.
    #[serde(default)]
    pub email: Option<String>,
    /// Credit limit in centimes.
    #[serde(default)]
    pub credit_limit: i64,
}

/// Tax rate input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct TaxRateInput {
    /// Rate id.
    pub id: String,
    /// Label.
    pub label: String,
    /// Basis points.
    pub rate_bp: i32,
    /// Inclusive start date.
    pub effective_from: NaiveDate,
    /// Exclusive end date.
    #[serde(default)]
    pub effective_to: Option<NaiveDate>,
    /// Exempt flag.
    #[serde(default)]
    pub exempt: bool,
}

/// Product input (create or update).
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ProductInput {
    /// Optional id (client-generated UUIDv7 allowed for offline sync).
    #[serde(default)]
    pub id: Option<Uuid>,
    /// Name.
    pub name: String,
    /// Arabic name.
    #[serde(default)]
    pub name_ar: Option<String>,
    /// SKU.
    #[serde(default)]
    pub sku: String,
    /// Barcodes.
    #[serde(default)]
    pub barcodes: Vec<String>,
    /// Category id.
    #[serde(default)]
    pub category_id: Option<Uuid>,
    /// Supplier id.
    #[serde(default)]
    pub supplier_id: Option<Uuid>,
    /// Unit (`piece`, `kg`, `litre`, `pack`).
    #[serde(default = "default_unit")]
    pub unit: String,
    /// Purchase price (centimes).
    #[serde(default)]
    pub purchase_price: i64,
    /// Sell price (centimes, TTC).
    #[serde(default)]
    pub sell_price: i64,
    /// Tax rate id.
    #[serde(default = "default_tax_rate_id")]
    pub tax_rate_id: String,
    /// Minimum stock (thousandths).
    #[serde(default)]
    pub min_stock_milli: i64,
    /// Reorder quantity (thousandths).
    #[serde(default)]
    pub reorder_qty_milli: i64,
    /// Active flag.
    #[serde(default = "default_true")]
    pub active: bool,
    /// Expiry date.
    #[serde(default)]
    pub expiry_date: Option<NaiveDate>,
    /// Opening stock when creating (thousandths).
    #[serde(default)]
    pub stock_milli: Option<i64>,
}

fn default_unit() -> String {
    "piece".to_string()
}
fn default_tax_rate_id() -> String {
    "tva20".to_string()
}
fn default_true() -> bool {
    true
}

/// Movement input for adjustments/counts/purchases.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct MovementInput {
    /// Product id.
    pub product_id: Uuid,
    /// Signed quantity (thousandths).
    pub quantity_milli: i64,
    /// Movement kind (`adjustment`, `count`, `purchase`, `opening`, ...).
    #[serde(default = "default_adjustment")]
    pub kind: String,
    /// Unit cost (centimes) for incoming movements.
    #[serde(default)]
    pub unit_cost: Option<i64>,
    /// Optional explicit movement time.
    #[serde(default)]
    pub at: Option<DateTime<Utc>>,
    /// Reason.
    #[serde(default)]
    pub reason: Option<String>,
    /// Reference.
    #[serde(default)]
    pub reference: Option<String>,
    /// Optional id (offline sync).
    #[serde(default)]
    pub id: Option<Uuid>,
    /// Optional idempotency key.
    #[serde(default)]
    pub idempotency_key: Option<String>,
}

fn default_adjustment() -> String {
    "adjustment".to_string()
}

fn movement_kind_str(kind: MovementKind) -> &'static str {
    kind.as_str()
}

fn parse_kind(value: &str) -> Result<MovementKind, String> {
    MovementKind::parse(value).map_err(|e| e.to_string())
}

/// List categories.
pub async fn list_categories(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<Vec<Category>, sqlx::Error> {
    sqlx::query_as::<_, Category>(
        "SELECT * FROM categories WHERE business_id = $1 ORDER BY name",
    )
    .bind(business_id)
    .fetch_all(conn)
    .await
}

/// Create a category.
pub async fn insert_category(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    input: &CategoryInput,
) -> Result<Category, sqlx::Error> {
    let id = Uuid::now_v7();
    let row = sqlx::query_as::<_, Category>(
        "INSERT INTO categories (business_id, id, name, name_ar) VALUES ($1, $2, $3, $4) RETURNING *",
    )
    .bind(business_id)
    .bind(id)
    .bind(input.name.trim())
    .bind(&input.name_ar)
    .fetch_one(&mut *conn)
    .await?;
    crate::record_sync_change(conn, business_id, "category", Some(id), "upsert", &crate::json_value(&row)).await?;
    audit(conn, business_id, actor, "category.created", "category", Some(&id.to_string()), &serde_json::json!({"name": row.name})).await?;
    Ok(row)
}

/// Update a category.
pub async fn update_category(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: Uuid,
    input: &CategoryInput,
) -> Result<Option<Category>, sqlx::Error> {
    let row = sqlx::query_as::<_, Category>(
        "UPDATE categories SET name = $3, name_ar = $4, updated_at = now()
         WHERE business_id = $1 AND id = $2 RETURNING *",
    )
    .bind(business_id)
    .bind(id)
    .bind(input.name.trim())
    .bind(&input.name_ar)
    .fetch_optional(&mut *conn)
    .await?;
    if let Some(category) = &row {
        crate::record_sync_change(conn, business_id, "category", Some(id), "upsert", &crate::json_value(category)).await?;
        audit(conn, business_id, actor, "category.updated", "category", Some(&id.to_string()), &serde_json::json!({"name": category.name})).await?;
    }
    Ok(row)
}

/// Delete a category (products keep a dangling id; they are not deleted).
pub async fn delete_category(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: Uuid,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query("DELETE FROM categories WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(id)
        .execute(&mut *conn)
        .await?;
    if result.rows_affected() > 0 {
        crate::record_sync_change(conn, business_id, "category", Some(id), "delete", &serde_json::json!({"id": id})).await?;
        audit(conn, business_id, actor, "category.deleted", "category", Some(&id.to_string()), &serde_json::json!({})).await?;
    }
    Ok(result.rows_affected() > 0)
}

/// List suppliers.
pub async fn list_suppliers(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<Vec<Supplier>, sqlx::Error> {
    sqlx::query_as::<_, Supplier>(
        "SELECT * FROM suppliers WHERE business_id = $1 ORDER BY name",
    )
    .bind(business_id)
    .fetch_all(conn)
    .await
}

/// Create a supplier.
pub async fn insert_supplier(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    input: &SupplierInput,
) -> Result<Supplier, sqlx::Error> {
    let id = Uuid::now_v7();
    let row = sqlx::query_as::<_, Supplier>(
        "INSERT INTO suppliers (business_id, id, name, city, phone, email, ice)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *",
    )
    .bind(business_id)
    .bind(id)
    .bind(input.name.trim())
    .bind(&input.city)
    .bind(&input.phone)
    .bind(&input.email)
    .bind(&input.ice)
    .fetch_one(&mut *conn)
    .await?;
    crate::record_sync_change(conn, business_id, "supplier", Some(id), "upsert", &crate::json_value(&row)).await?;
    audit(conn, business_id, actor, "supplier.created", "supplier", Some(&id.to_string()), &serde_json::json!({"name": row.name})).await?;
    Ok(row)
}

/// Update a supplier.
pub async fn update_supplier(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: Uuid,
    input: &SupplierInput,
) -> Result<Option<Supplier>, sqlx::Error> {
    let row = sqlx::query_as::<_, Supplier>(
        "UPDATE suppliers SET name = $3, city = $4, phone = $5, email = $6, ice = $7
         WHERE business_id = $1 AND id = $2 RETURNING *",
    )
    .bind(business_id)
    .bind(id)
    .bind(input.name.trim())
    .bind(&input.city)
    .bind(&input.phone)
    .bind(&input.email)
    .bind(&input.ice)
    .fetch_optional(&mut *conn)
    .await?;
    if let Some(supplier) = &row {
        crate::record_sync_change(conn, business_id, "supplier", Some(id), "upsert", &crate::json_value(supplier)).await?;
        audit(conn, business_id, actor, "supplier.updated", "supplier", Some(&id.to_string()), &serde_json::json!({"name": supplier.name})).await?;
    }
    Ok(row)
}

/// Delete a supplier.
pub async fn delete_supplier(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: Uuid,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query("DELETE FROM suppliers WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(id)
        .execute(&mut *conn)
        .await?;
    if result.rows_affected() > 0 {
        crate::record_sync_change(conn, business_id, "supplier", Some(id), "delete", &serde_json::json!({"id": id})).await?;
        audit(conn, business_id, actor, "supplier.deleted", "supplier", Some(&id.to_string()), &serde_json::json!({})).await?;
    }
    Ok(result.rows_affected() > 0)
}

const CUSTOMER_SELECT: &str = r#"
SELECT c.business_id, c.id, c.name, c.name_ar, c.ice, c.if_number, c.rc, c.address, c.city, c.phone, c.email,
       c.credit_limit, c.payment_terms_days, c.notes, c.is_active, c.created_at, c.updated_at,
       COALESCE((
         SELECT SUM(GREATEST(d.total_gross
             - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                 WHERE pa.business_id = d.business_id AND pa.document_id = d.id), 0)
             - COALESCE((SELECT SUM(cn.total_gross) FROM documents cn
                 WHERE cn.business_id = d.business_id AND cn.parent_id = d.id
                   AND cn.doc_type = 'avoir' AND cn.status = 'issued'), 0), 0))
         FROM documents d
         WHERE d.business_id = c.business_id AND d.customer_id = c.id
           AND d.doc_type = 'facture' AND d.status = 'issued'
       ), 0)::bigint AS balance,
       COALESCE((
         SELECT SUM(GREATEST(d.total_gross
             - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                 WHERE pa.business_id = d.business_id AND pa.document_id = d.id), 0)
             - COALESCE((SELECT SUM(cn.total_gross) FROM documents cn
                 WHERE cn.business_id = d.business_id AND cn.parent_id = d.id
                   AND cn.doc_type = 'avoir' AND cn.status = 'issued'), 0), 0))
         FROM documents d
         WHERE d.business_id = c.business_id AND d.customer_id = c.id
           AND d.doc_type = 'facture' AND d.status = 'issued' AND d.due_date < $2
       ), 0)::bigint AS overdue
FROM customers c
"#;

/// List customers with computed balance and overdue amounts.
pub async fn list_customers(
    conn: &mut PgConnection,
    business_id: Uuid,
    today: NaiveDate,
) -> Result<Vec<Customer>, sqlx::Error> {
    let query = format!("{CUSTOMER_SELECT} WHERE c.business_id = $1 ORDER BY c.name");
    sqlx::query_as::<_, Customer>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(today)
        .fetch_all(conn)
        .await
}

/// Get one customer with balance.
pub async fn get_customer(
    conn: &mut PgConnection,
    business_id: Uuid,
    id: Uuid,
    today: NaiveDate,
) -> Result<Option<Customer>, sqlx::Error> {
    let query = format!("{CUSTOMER_SELECT} WHERE c.business_id = $1 AND c.id = $3");
    sqlx::query_as::<_, Customer>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(today)
        .bind(id)
        .fetch_optional(conn)
        .await
}

/// Insert or update a customer (upsert by id when present).
pub async fn upsert_customer(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    input: &CustomerInput,
) -> Result<Customer, sqlx::Error> {
    let id = input.id.unwrap_or_else(Uuid::now_v7);
    let existing = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM customers WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?;
    if existing.is_some() {
        sqlx::query(
            "UPDATE customers SET name = $3, ice = $4, if_number = $5, rc = $6, address = $7, city = $8,
                 phone = $9, email = $10, credit_limit = $11, updated_at = now()
             WHERE business_id = $1 AND id = $2",
        )
        .bind(business_id)
        .bind(id)
        .bind(input.name.trim())
        .bind(&input.ice)
        .bind(&input.if_number)
        .bind(&input.rc)
        .bind(&input.address)
        .bind(&input.city)
        .bind(&input.phone)
        .bind(&input.email)
        .bind(input.credit_limit.max(0))
        .execute(&mut *conn)
        .await?;
    } else {
        sqlx::query(
            "INSERT INTO customers (business_id, id, name, ice, if_number, rc, address, city, phone, email, credit_limit)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        )
        .bind(business_id)
        .bind(id)
        .bind(input.name.trim())
        .bind(&input.ice)
        .bind(&input.if_number)
        .bind(&input.rc)
        .bind(&input.address)
        .bind(&input.city)
        .bind(&input.phone)
        .bind(&input.email)
        .bind(input.credit_limit.max(0))
        .execute(&mut *conn)
        .await?;
    }
    let customer = sqlx::query_as::<_, Customer>(
        "SELECT business_id, id, name, name_ar, ice, if_number, rc, address, city, phone, email, credit_limit,
                payment_terms_days, notes, is_active, created_at, updated_at FROM customers WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(id)
    .fetch_one(&mut *conn)
    .await?;
    crate::record_sync_change(conn, business_id, "customer", Some(id), "upsert", &crate::json_value(&customer)).await?;
    audit(conn, business_id, actor, if existing.is_some() { "customer.updated" } else { "customer.created" }, "customer", Some(&id.to_string()), &serde_json::json!({"name": customer.name})).await?;
    Ok(customer)
}

/// Delete a customer only when they have no documents.
pub async fn delete_customer(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: Uuid,
) -> Result<Result<(), String>, sqlx::Error> {
    let used: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM documents WHERE business_id = $1 AND customer_id = $2",
    )
    .bind(business_id)
    .bind(id)
    .fetch_one(&mut *conn)
    .await?;
    if used > 0 {
        return Ok(Err("customer has documents".to_string()));
    }
    let result = sqlx::query("DELETE FROM customers WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(id)
        .execute(&mut *conn)
        .await?;
    if result.rows_affected() > 0 {
        crate::record_sync_change(conn, business_id, "customer", Some(id), "delete", &serde_json::json!({"id": id})).await?;
        audit(conn, business_id, actor, "customer.deleted", "customer", Some(&id.to_string()), &serde_json::json!({})).await?;
    }
    Ok(Ok(()))
}

/// List tax rates.
pub async fn list_tax_rates(
    conn: &mut PgConnection,
    business_id: Uuid,
) -> Result<Vec<TaxRateRow>, sqlx::Error> {
    sqlx::query_as::<_, TaxRateRow>(
        "SELECT * FROM tax_rates WHERE business_id = $1 ORDER BY rate_bp DESC, effective_from DESC",
    )
    .bind(business_id)
    .fetch_all(conn)
    .await
}

/// Insert or update a tax rate.
pub async fn upsert_tax_rate(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    input: &TaxRateInput,
) -> Result<TaxRateRow, sqlx::Error> {
    sqlx::query(
        "INSERT INTO tax_rates (business_id, id, effective_from, label, rate_bp, effective_to, exempt)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (business_id, id, effective_from)
         DO UPDATE SET label = EXCLUDED.label, rate_bp = EXCLUDED.rate_bp,
                       effective_to = EXCLUDED.effective_to, exempt = EXCLUDED.exempt",
    )
    .bind(business_id)
    .bind(&input.id)
    .bind(input.effective_from)
    .bind(&input.label)
    .bind(input.rate_bp)
    .bind(input.effective_to)
    .bind(input.exempt)
    .execute(&mut *conn)
    .await?;
    let row = sqlx::query_as::<_, TaxRateRow>(
        "SELECT * FROM tax_rates WHERE business_id = $1 AND id = $2 AND effective_from = $3",
    )
    .bind(business_id)
    .bind(&input.id)
    .bind(input.effective_from)
    .fetch_one(&mut *conn)
    .await?;
    crate::record_sync_change(conn, business_id, "tax_rate", None, "upsert", &crate::json_value(&row)).await?;
    audit(conn, business_id, actor, "tax_rate.upserted", "tax_rate", Some(&input.id), &serde_json::json!({"rate_bp": row.rate_bp})).await?;
    Ok(row)
}

/// Delete a tax rate version.
pub async fn delete_tax_rate(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: &str,
    effective_from: NaiveDate,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "DELETE FROM tax_rates WHERE business_id = $1 AND id = $2 AND effective_from = $3",
    )
    .bind(business_id)
    .bind(id)
    .bind(effective_from)
    .execute(&mut *conn)
    .await?;
    if result.rows_affected() > 0 {
        audit(conn, business_id, actor, "tax_rate.deleted", "tax_rate", Some(id), &serde_json::json!({"effective_from": effective_from})).await?;
    }
    Ok(result.rows_affected() > 0)
}

/// List products with optional search and category filter.
pub async fn list_products(
    conn: &mut PgConnection,
    business_id: Uuid,
    search: Option<&str>,
    category_id: Option<Uuid>,
    include_inactive: bool,
) -> Result<Vec<Product>, sqlx::Error> {
    let like = search
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{}%", s.replace('%', "\\%").replace('_', "\\_")));
    sqlx::query_as::<_, Product>(
        r#"SELECT * FROM products
           WHERE business_id = $1
             AND ($2::bool OR active)
             AND ($3::uuid IS NULL OR category_id = $3)
             AND ($4::text IS NULL OR name ILIKE $4 OR sku ILIKE $4 OR COALESCE(name_ar,'') ILIKE $4
                  OR EXISTS (SELECT 1 FROM unnest(barcodes) b WHERE b = $5))
           ORDER BY name LIMIT 2000"#,
    )
    .bind(business_id)
    .bind(include_inactive)
    .bind(category_id)
    .bind(&like)
    .bind(search.map(|s| s.trim()).unwrap_or(""))
    .fetch_all(conn)
    .await
}

/// Get one product.
pub async fn get_product(
    conn: &mut PgConnection,
    business_id: Uuid,
    id: Uuid,
) -> Result<Option<Product>, sqlx::Error> {
    sqlx::query_as::<_, Product>("SELECT * FROM products WHERE business_id = $1 AND id = $2")
        .bind(business_id)
        .bind(id)
        .fetch_optional(conn)
        .await
}

/// Find a product by exact barcode.
pub async fn find_product_by_barcode(
    conn: &mut PgConnection,
    business_id: Uuid,
    code: &str,
) -> Result<Option<Product>, sqlx::Error> {
    sqlx::query_as::<_, Product>(
        "SELECT * FROM products WHERE business_id = $1 AND $2 = ANY(barcodes) AND active LIMIT 1",
    )
    .bind(business_id)
    .bind(code)
    .fetch_optional(conn)
    .await
}

/// Insert or update a product. Returns (product, created).
pub async fn upsert_product(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    input: &ProductInput,
) -> Result<Result<Product, String>, sqlx::Error> {
    if input.name.trim().is_empty() {
        return Ok(Err("name is required".to_string()));
    }
    if input.sell_price < 0 || input.purchase_price < 0 {
        return Ok(Err("prices must be positive".to_string()));
    }
    let id = input.id.unwrap_or_else(Uuid::now_v7);
    let existing = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM products WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?;
    if existing.is_some() {
        sqlx::query(
            "UPDATE products SET name = $3, name_ar = $4, sku = $5, barcodes = $6, category_id = $7,
                 supplier_id = $8, unit = $9, purchase_price = $10, sell_price = $11, tax_rate_id = $12,
                 min_stock_milli = $13, reorder_qty_milli = $14, active = $15, expiry_date = $16,
                 updated_at = now()
             WHERE business_id = $1 AND id = $2",
        )
        .bind(business_id)
        .bind(id)
        .bind(input.name.trim())
        .bind(&input.name_ar)
        .bind(input.sku.trim())
        .bind(&input.barcodes)
        .bind(input.category_id)
        .bind(input.supplier_id)
        .bind(&input.unit)
        .bind(input.purchase_price)
        .bind(input.sell_price)
        .bind(&input.tax_rate_id)
        .bind(input.min_stock_milli)
        .bind(input.reorder_qty_milli)
        .bind(input.active)
        .bind(input.expiry_date)
        .execute(&mut *conn)
        .await?;
    } else {
        sqlx::query(
            "INSERT INTO products (business_id, id, name, name_ar, sku, barcodes, category_id, supplier_id,
                 unit, purchase_price, sell_price, tax_rate_id, min_stock_milli, reorder_qty_milli, active, expiry_date)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)",
        )
        .bind(business_id)
        .bind(id)
        .bind(input.name.trim())
        .bind(&input.name_ar)
        .bind(input.sku.trim())
        .bind(&input.barcodes)
        .bind(input.category_id)
        .bind(input.supplier_id)
        .bind(&input.unit)
        .bind(input.purchase_price)
        .bind(input.sell_price)
        .bind(&input.tax_rate_id)
        .bind(input.min_stock_milli)
        .bind(input.reorder_qty_milli)
        .bind(input.active)
        .bind(input.expiry_date)
        .execute(&mut *conn)
        .await?;
    }
    let product = sqlx::query_as::<_, Product>(
        "SELECT * FROM products WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(id)
    .fetch_one(&mut *conn)
    .await?;
    crate::record_sync_change(conn, business_id, "product", Some(id), "upsert", &crate::json_value(&product)).await?;
    audit(conn, business_id, actor, if existing.is_some() { "product.updated" } else { "product.created" }, "product", Some(&id.to_string()), &serde_json::json!({"name": product.name})).await?;
    Ok(Ok(product))
}

/// Soft-disable a product.
pub async fn deactivate_product(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: Uuid,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "UPDATE products SET active = false, updated_at = now() WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(id)
    .execute(&mut *conn)
    .await?;
    if result.rows_affected() > 0 {
        crate::record_sync_change(conn, business_id, "product", Some(id), "delete", &serde_json::json!({"id": id, "active": false})).await?;
        audit(conn, business_id, actor, "product.deactivated", "product", Some(&id.to_string()), &serde_json::json!({})).await?;
    }
    Ok(result.rows_affected() > 0)
}

/// List stock movements with optional product filter and limit.
pub async fn list_movements(
    conn: &mut PgConnection,
    business_id: Uuid,
    product_id: Option<Uuid>,
    limit: i64,
) -> Result<Vec<StockMovementRow>, sqlx::Error> {
    sqlx::query_as::<_, StockMovementRow>(
        "SELECT * FROM stock_movements
         WHERE business_id = $1 AND ($2::uuid IS NULL OR product_id = $2)
         ORDER BY at DESC, id DESC LIMIT $3",
    )
    .bind(business_id)
    .bind(product_id)
    .bind(limit.clamp(1, 2000))
    .fetch_all(conn)
    .await
}

/// Insert a movement. Returns false when it was a duplicate (id or idempotency key).
pub async fn insert_movement(
    conn: &mut PgConnection,
    business_id: Uuid,
    movement: &StockMovementRow,
) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "INSERT INTO stock_movements (business_id, id, product_id, at, kind, quantity_milli, unit_cost, reason, reference, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT DO NOTHING",
    )
    .bind(business_id)
    .bind(movement.id)
    .bind(movement.product_id)
    .bind(movement.at)
    .bind(&movement.kind)
    .bind(movement.quantity_milli)
    .bind(movement.unit_cost)
    .bind(&movement.reason)
    .bind(&movement.reference)
    .bind(&movement.idempotency_key)
    .execute(&mut *conn)
    .await?;
    Ok(result.rows_affected() > 0)
}

fn to_domain_movements(rows: &[StockMovementRow]) -> Result<Vec<StockMovement>, String> {
    rows.iter()
        .map(|row| {
            let kind = parse_kind(&row.kind)?;
            Ok(StockMovement {
                id: row.id.to_string(),
                product_id: row.product_id.to_string(),
                at: row.at.to_rfc3339(),
                kind,
                quantity_milli: QuantityMilli(row.quantity_milli),
                unit_cost: row.unit_cost.map(Centimes),
                reason: row.reason.clone(),
                reference: row.reference.clone(),
                idempotency_key: row.idempotency_key.clone(),
            })
        })
        .collect()
}

/// Compute stock positions from the ledger and join product data.
pub async fn stock_levels(
    conn: &mut PgConnection,
    business_id: Uuid,
    allow_negative_stock: bool,
) -> Result<Vec<StockLevel>, sqlx::Error> {
    let products = sqlx::query_as::<_, Product>(
        "SELECT * FROM products WHERE business_id = $1 ORDER BY name",
    )
    .bind(business_id)
    .fetch_all(&mut *conn)
    .await?;
    let rows = sqlx::query_as::<_, StockMovementRow>(
        "SELECT * FROM stock_movements WHERE business_id = $1 ORDER BY at ASC, id ASC",
    )
    .bind(business_id)
    .fetch_all(&mut *conn)
    .await?;
    let domain_movements = to_domain_movements(&rows).map_err(|e| sqlx::Error::Protocol(e))?;
    let stocks = apply_ledger(
        &domain_movements,
        LedgerOptions { allow_negative_stock },
    )
    .map_err(|e| sqlx::Error::Protocol(e.to_string()))?;
    let mut by_product = std::collections::HashMap::new();
    for stock in stocks {
        by_product.insert(stock.product_id.clone(), stock);
    }
    Ok(products
        .into_iter()
        .map(|product| {
            let stock = by_product.get(&product.id.to_string());
            let quantity = stock.map(|s| s.quantity_milli.value()).unwrap_or(0);
            let avg = stock.map(|s| s.average_cost.value()).unwrap_or(0);
            let value = stock.map(|s| s.value.value()).unwrap_or(0);
            StockLevel {
                low_stock: product.active && quantity < product.min_stock_milli,
                negative: quantity < 0,
                product_id: product.id,
                name: product.name,
                sku: product.sku,
                unit: product.unit,
                sell_price: product.sell_price,
                purchase_price: product.purchase_price,
                tax_rate_id: product.tax_rate_id,
                barcodes: product.barcodes,
                category_id: product.category_id,
                min_stock_milli: product.min_stock_milli,
                reorder_qty_milli: product.reorder_qty_milli,
                active: product.active,
                quantity_milli: quantity,
                average_cost: avg,
                value,
            }
        })
        .collect())
}

/// Verify that none of the given products ended up negative when negative stock is disallowed.
pub async fn check_negative_stock(
    conn: &mut PgConnection,
    business_id: Uuid,
    product_ids: &[Uuid],
) -> Result<Option<Uuid>, sqlx::Error> {
    let levels = stock_levels(conn, business_id, true).await?;
    for level in levels {
        if level.quantity_milli < 0 && product_ids.contains(&level.product_id) {
            return Ok(Some(level.product_id));
        }
    }
    Ok(None)
}

/// Convert DB tax rate rows to domain tax rates.
#[must_use]
pub fn to_domain_tax_rates(rows: &[TaxRateRow]) -> Vec<managie_domain::tax::TaxRate> {
    rows.iter()
        .map(|r| managie_domain::tax::TaxRate {
            id: r.id.clone(),
            label: r.label.clone(),
            rate_basis_points: r.rate_bp.max(0) as u32,
            effective_from: r.effective_from.to_string(),
            effective_to: r.effective_to.map(|d| d.to_string()),
            exempt: r.exempt,
        })
        .collect()
}

/// Build a stock movement row from input.
#[must_use]
pub fn movement_from_input(
    input: &MovementInput,
    now: DateTime<Utc>,
    default_kind: MovementKind,
) -> Result<StockMovementRow, String> {
    let kind = if input.kind.is_empty() { default_kind } else { parse_kind(&input.kind)? };
    let id = input.id.unwrap_or_else(Uuid::now_v7);
    Ok(StockMovementRow {
        business_id: Uuid::nil(),
        id,
        product_id: input.product_id,
        at: input.at.unwrap_or(now),
        kind: kind.as_str().to_string(),
        quantity_milli: input.quantity_milli,
        unit_cost: input.unit_cost,
        reason: input.reason.clone(),
        reference: input.reference.clone(),
        idempotency_key: input.idempotency_key.clone().or_else(|| Some(id.to_string())),
        created_at: now,
    })
}

/// Record a movement and its sync/audit entries. Enforces negative-stock policy.
/// Caller must hold the business row lock.
pub async fn record_movement(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    allow_negative_stock: bool,
    movement: &StockMovementRow,
) -> Result<Result<bool, String>, sqlx::Error> {
    let existed = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS(SELECT 1 FROM stock_movements WHERE business_id = $1 AND (id = $2 OR ($3::text IS NOT NULL AND idempotency_key = $3)))",
    )
    .bind(business_id)
    .bind(movement.id)
    .bind(&movement.idempotency_key)
    .fetch_one(&mut *conn)
    .await?;
    if existed {
        return Ok(Ok(false));
    }
    let inserted = insert_movement(conn, business_id, movement).await?;
    if !inserted {
        return Ok(Ok(false));
    }
    if !allow_negative_stock {
        if let Some(product) = check_negative_stock(conn, business_id, &[movement.product_id]).await? {
            return Ok(Err(format!("negative stock is not allowed for product {product}")));
        }
    }
    crate::record_sync_change(conn, business_id, "stock_movement", Some(movement.id), "create", &crate::json_value(movement)).await?;
    audit(conn, business_id, actor, "stock.movement", "stock_movement", Some(&movement.id.to_string()), &serde_json::json!({"product_id": movement.product_id, "kind": movement.kind, "quantity_milli": movement.quantity_milli})).await?;
    Ok(Ok(true))
}

/// Row type for supplier/customer statement queries.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct CountRow {
    /// Count value.
    pub count: i64,
}

/// Count products for a business.
pub async fn count_products(conn: &mut PgConnection, business_id: Uuid) -> Result<i64, sqlx::Error> {
    let row = sqlx::query("SELECT COUNT(*) AS count FROM products WHERE business_id = $1 AND active")
        .bind(business_id)
        .fetch_one(conn)
        .await?;
    Ok(row.get("count"))
}
