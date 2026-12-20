//! Database row models shared with the API (also used as OpenAPI schemas).

use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

/// User profile (never includes the password hash).
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct User {
    /// User id.
    pub id: Uuid,
    /// Email address.
    pub email: String,
    /// Display name.
    pub name: String,
    /// Creation time.
    pub created_at: DateTime<Utc>,
}

/// Business (tenant) with legal identity and settings.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Business {
    /// Business id (tenant id).
    pub id: Uuid,
    /// Trade name.
    pub name: String,
    /// Legal form.
    pub legal_form: Option<String>,
    /// Share capital text.
    pub capital: Option<String>,
    /// Street address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// ICE (15 digits).
    pub ice: Option<String>,
    /// Identifiant fiscal.
    pub if_number: Option<String>,
    /// Registre de commerce.
    pub rc: Option<String>,
    /// Tribunal of the RC.
    pub rc_tribunal: Option<String>,
    /// Patente.
    pub patente: Option<String>,
    /// CNSS.
    pub cnss: Option<String>,
    /// Bank RIB.
    pub rib: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Email.
    pub email: Option<String>,
    /// Subject to TVA.
    pub subject_to_tva: bool,
    /// Business type preset.
    pub business_type: String,
    /// Enabled modules.
    pub modules: Vec<String>,
    /// Allow negative stock.
    pub allow_negative_stock: bool,
    /// Default tax mode (`ttc`, `ht`, `exempt`).
    pub default_tax_mode: String,
    /// Invoice number prefix.
    pub invoice_prefix: String,
    /// Credit enforcement policy (`off`, `warn`, `block`).
    pub credit_policy: String,
    /// Ticket payment provider (`manual` or `mock`).
    pub pay_provider: String,
    /// Business-wide printing defaults (templates, toggles).
    #[schema(value_type = Object)]
    pub print_settings: serde_json::Value,
    /// Default credit payment deadline in days.
    pub pay_deadline_days: i32,
    /// Demo tenant flag.
    pub is_demo: bool,
    /// Last demo reset date (Casablanca).
    pub demo_reset_on: Option<NaiveDate>,
    /// Cell identifier for future sharding.
    pub cell_id: String,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Update time.
    pub updated_at: DateTime<Utc>,
}

/// Membership of a user in a business.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Membership {
    /// Business id.
    pub business_id: Uuid,
    /// User id.
    pub user_id: Uuid,
    /// Role (`owner`, `manager`, `cashier`, `accountant`).
    pub role: String,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// True when a cashier PIN is set.
    pub has_pin: bool,
}

/// Business plus the current user's role.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct BusinessAccess {
    /// The business.
    pub business: Business,
    /// Role of the user in this business.
    pub role: String,
    /// True when a cashier PIN is set for the user.
    pub has_pin: bool,
}

/// Product category.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Category {
    /// Business id.
    pub business_id: Uuid,
    /// Category id.
    pub id: Uuid,
    /// French/primary name.
    pub name: String,
    /// Arabic name.
    pub name_ar: Option<String>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Update time.
    pub updated_at: DateTime<Utc>,
}

/// Supplier.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Supplier {
    /// Business id.
    pub business_id: Uuid,
    /// Supplier id.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Arabic name.
    pub name_ar: Option<String>,
    /// City.
    pub city: Option<String>,
    /// Street address.
    pub address: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Email.
    pub email: Option<String>,
    /// ICE.
    pub ice: Option<String>,
    /// Identifiant fiscal.
    pub if_number: Option<String>,
    /// Registre de commerce.
    pub rc: Option<String>,
    /// Patente.
    pub patente: Option<String>,
    /// CNSS.
    pub cnss: Option<String>,
    /// Bank RIB.
    pub rib: Option<String>,
    /// Default payment terms in days.
    pub payment_terms_days: i32,
    /// Notes.
    pub notes: Option<String>,
    /// Active flag.
    pub is_active: bool,
    /// Creation time.
    pub created_at: DateTime<Utc>,
}

/// Customer (client). `balance` is computed from unpaid invoices when requested.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Customer {
    /// Business id.
    pub business_id: Uuid,
    /// Customer id.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Arabic name.
    pub name_ar: Option<String>,
    /// ICE (B2B).
    pub ice: Option<String>,
    /// Identifiant fiscal.
    pub if_number: Option<String>,
    /// Registre de commerce.
    pub rc: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Email.
    pub email: Option<String>,
    /// Credit limit in centimes.
    pub credit_limit: i64,
    /// Default payment terms in days.
    pub payment_terms_days: i32,
    /// Notes.
    pub notes: Option<String>,
    /// Active flag.
    pub is_active: bool,
    /// Outstanding balance in centimes (computed).
    #[sqlx(default)]
    pub balance: i64,
    /// Overdue amount in centimes (computed).
    #[sqlx(default)]
    pub overdue: i64,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Update time.
    pub updated_at: DateTime<Utc>,
}

/// Tax rate row.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct TaxRateRow {
    /// Business id.
    pub business_id: Uuid,
    /// Rate id (e.g. `tva20`).
    pub id: String,
    /// Inclusive start date.
    pub effective_from: NaiveDate,
    /// Label.
    pub label: String,
    /// Rate in basis points.
    pub rate_bp: i32,
    /// Exclusive end date.
    pub effective_to: Option<NaiveDate>,
    /// Exempt flag.
    pub exempt: bool,
}

/// Product.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Product {
    /// Business id.
    pub business_id: Uuid,
    /// Product id.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Arabic name.
    pub name_ar: Option<String>,
    /// SKU.
    pub sku: String,
    /// Barcodes (EAN-13, EAN-8, Code128, QR content).
    pub barcodes: Vec<String>,
    /// Category id.
    pub category_id: Option<Uuid>,
    /// Supplier id.
    pub supplier_id: Option<Uuid>,
    /// Unit (`piece`, `kg`, `litre`, `pack`).
    pub unit: String,
    /// Purchase price (centimes).
    pub purchase_price: i64,
    /// Sell price (centimes, TTC).
    pub sell_price: i64,
    /// Tax rate id.
    pub tax_rate_id: String,
    /// Low-stock threshold in thousandths.
    pub min_stock_milli: i64,
    /// Reorder quantity in thousandths.
    pub reorder_qty_milli: i64,
    /// Active flag.
    pub active: bool,
    /// Optional expiry date.
    pub expiry_date: Option<NaiveDate>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Update time.
    pub updated_at: DateTime<Utc>,
}

/// Stock movement row.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct StockMovementRow {
    /// Business id.
    pub business_id: Uuid,
    /// Movement id.
    pub id: Uuid,
    /// Product id.
    pub product_id: Uuid,
    /// Event time.
    pub at: DateTime<Utc>,
    /// Kind.
    pub kind: String,
    /// Signed quantity in thousandths.
    pub quantity_milli: i64,
    /// Unit cost (centimes).
    pub unit_cost: Option<i64>,
    /// Reason.
    pub reason: Option<String>,
    /// Reference.
    pub reference: Option<String>,
    /// Idempotency key.
    pub idempotency_key: Option<String>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
}

/// Stock position joined with product data.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct StockLevel {
    /// Product id.
    pub product_id: Uuid,
    /// Name.
    pub name: String,
    /// SKU.
    pub sku: String,
    /// Unit.
    pub unit: String,
    /// Sell price (centimes).
    pub sell_price: i64,
    /// Purchase price (centimes).
    pub purchase_price: i64,
    /// Tax rate id.
    pub tax_rate_id: String,
    /// Barcodes.
    pub barcodes: Vec<String>,
    /// Category id.
    pub category_id: Option<Uuid>,
    /// Minimum stock (thousandths).
    pub min_stock_milli: i64,
    /// Reorder quantity (thousandths).
    pub reorder_qty_milli: i64,
    /// Active flag.
    pub active: bool,
    /// Quantity in thousandths.
    pub quantity_milli: i64,
    /// Weighted average cost (CMUP) in centimes.
    pub average_cost: i64,
    /// Value in centimes.
    pub value: i64,
    /// Negative stock.
    pub negative: bool,
    /// Low stock flag.
    pub low_stock: bool,
}

/// Sale header.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Sale {
    /// Business id.
    pub business_id: Uuid,
    /// Sale id.
    pub id: Uuid,
    /// Human reference (`V-2026-1042`).
    #[sqlx(rename = "ref_")]
    pub ref_: String,
    /// Customer id.
    pub customer_id: Option<Uuid>,
    /// Cash session id.
    pub cash_session_id: Option<Uuid>,
    /// Cashier user id.
    pub created_by: Option<Uuid>,
    /// Sale time.
    pub at: DateTime<Utc>,
    /// Payment method summary.
    pub payment_method: String,
    /// Subtotal (HT) in centimes.
    pub subtotal: i64,
    /// Tax in centimes.
    pub tax: i64,
    /// Total (TTC) in centimes.
    pub total: i64,
    /// Paid in centimes.
    pub paid: i64,
    /// Change due in centimes.
    pub change_due: i64,
    /// Note.
    pub note: Option<String>,
}

/// Sale line.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct SaleLine {
    /// Business id.
    pub business_id: Uuid,
    /// Sale id.
    pub sale_id: Uuid,
    /// Line id.
    pub id: Uuid,
    /// Product id.
    pub product_id: Option<Uuid>,
    /// Product name snapshot.
    pub name: String,
    /// Quantity in thousandths.
    pub quantity_milli: i64,
    /// Unit price.
    pub unit_price: i64,
    /// Tax rate id.
    pub tax_rate_id: String,
    /// Tax basis points.
    pub tax_bp: i32,
    /// Tax mode.
    pub tax_mode: String,
    /// Net amount.
    pub net: i64,
    /// Tax amount.
    pub tax: i64,
    /// Gross amount.
    pub gross: i64,
}

/// Payment made against a sale (tender breakdown).
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct SalePayment {
    /// Business id.
    pub business_id: Uuid,
    /// Sale id.
    pub sale_id: Uuid,
    /// Payment line id.
    pub id: Uuid,
    /// Method.
    pub method: String,
    /// Amount.
    pub amount: i64,
}

/// Sale with lines, payments and optional invoice reference.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SaleDetail {
    /// Sale header.
    pub sale: Sale,
    /// Lines.
    pub lines: Vec<SaleLine>,
    /// Tender lines.
    pub payments: Vec<SalePayment>,
    /// Linked invoice id when one was issued.
    pub invoice_id: Option<Uuid>,
    /// Linked invoice number.
    pub invoice_number: Option<String>,
}

/// Issued or draft document.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Document {
    /// Business id.
    pub business_id: Uuid,
    /// Document id.
    pub id: Uuid,
    /// Type (`facture`, `avoir`, `devis`, ...).
    pub doc_type: String,
    /// Number (null while draft).
    pub number: Option<String>,
    /// Status (`draft`, `issued`).
    pub status: String,
    /// Customer id.
    pub customer_id: Option<Uuid>,
    /// Sale id.
    pub sale_id: Option<Uuid>,
    /// Parent document id (credit note -> invoice).
    pub parent_id: Option<Uuid>,
    /// Issue time.
    pub issued_at: Option<DateTime<Utc>>,
    /// Due date.
    pub due_date: Option<NaiveDate>,
    /// Payment terms.
    pub payment_terms: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Currency.
    pub currency: String,
    /// Tax mode.
    pub tax_mode: String,
    /// Seller snapshot.
    pub seller: serde_json::Value,
    /// Buyer snapshot.
    pub buyer: Option<serde_json::Value>,
    /// Total net.
    pub total_net: i64,
    /// Total tax.
    pub total_tax: i64,
    /// Total gross.
    pub total_gross: i64,
    /// Creator user id.
    pub created_by: Option<Uuid>,
    /// Creation time.
    pub created_at: DateTime<Utc>,
    /// Update time.
    pub updated_at: DateTime<Utc>,
    /// Amount paid via allocations (computed).
    #[sqlx(default)]
    pub paid: i64,
}

/// Document line.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct DocumentLine {
    /// Business id.
    pub business_id: Uuid,
    /// Document id.
    pub document_id: Uuid,
    /// Line id.
    pub id: Uuid,
    /// Position.
    pub position: i32,
    /// Product id.
    pub product_id: Option<Uuid>,
    /// Description.
    pub description: String,
    /// Quantity in thousandths.
    pub quantity_milli: i64,
    /// Unit price.
    pub unit_price: i64,
    /// Tax rate id.
    pub tax_rate_id: String,
    /// Tax basis points.
    pub tax_bp: i32,
    /// Tax mode.
    pub tax_mode: String,
    /// Net.
    pub net: i64,
    /// Tax.
    pub tax: i64,
    /// Gross.
    pub gross: i64,
}

/// Document with lines and computed payment status.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct DocumentDetail {
    /// Document header.
    pub document: Document,
    /// Lines.
    pub lines: Vec<DocumentLine>,
    /// Payment status (`unpaid`, `partial`, `paid`, or `open` for drafts).
    pub payment_status: String,
    /// Remaining amount.
    pub remaining: i64,
}

/// Customer payment.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct Payment {
    /// Business id.
    pub business_id: Uuid,
    /// Payment id.
    pub id: Uuid,
    /// Customer id.
    pub customer_id: Uuid,
    /// Amount.
    pub amount: i64,
    /// Method.
    pub method: String,
    /// Time.
    pub at: DateTime<Utc>,
    /// Reference.
    pub reference: Option<String>,
    /// Note.
    pub note: Option<String>,
    /// Cash session open when the payment was recorded (if any).
    pub cash_session_id: Option<Uuid>,
    /// Creator.
    pub created_by: Option<Uuid>,
}

/// Allocation of a payment to an invoice.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct PaymentAllocation {
    /// Business id.
    pub business_id: Uuid,
    /// Payment id.
    pub payment_id: Uuid,
    /// Document id.
    pub document_id: Uuid,
    /// Amount.
    pub amount: i64,
}

/// Cash register session.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct CashSession {
    /// Business id.
    pub business_id: Uuid,
    /// Session id.
    pub id: Uuid,
    /// Opened by user.
    pub opened_by: Uuid,
    /// Opened at.
    pub opened_at: DateTime<Utc>,
    /// Opening float.
    pub opening_float: i64,
    /// Closed by user.
    pub closed_by: Option<Uuid>,
    /// Closed at.
    pub closed_at: Option<DateTime<Utc>>,
    /// Counted cash.
    pub counted_cash: Option<i64>,
    /// Expected cash.
    pub expected_cash: Option<i64>,
    /// Difference.
    pub difference: Option<i64>,
    /// Status (`open`, `closed`).
    pub status: String,
    /// Notes.
    pub notes: Option<String>,
}

/// Cash in/out movement inside a session.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct CashMovement {
    /// Business id.
    pub business_id: Uuid,
    /// Movement id.
    pub id: Uuid,
    /// Session id.
    pub session_id: Uuid,
    /// Time.
    pub at: DateTime<Utc>,
    /// Kind (`in`, `out`).
    pub kind: String,
    /// Amount.
    pub amount: i64,
    /// Reason.
    pub reason: Option<String>,
    /// Creator.
    pub created_by: Option<Uuid>,
}

/// Audit log entry.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct AuditEntry {
    /// Business id.
    pub business_id: Uuid,
    /// Entry id.
    pub id: i64,
    /// Time.
    pub at: DateTime<Utc>,
    /// Actor.
    pub actor_user_id: Option<Uuid>,
    /// Action.
    pub action: String,
    /// Entity type.
    pub entity: String,
    /// Entity id.
    pub entity_id: Option<String>,
    /// Payload.
    pub payload: serde_json::Value,
    /// Previous hash.
    pub prev_hash: String,
    /// Row hash.
    pub hash: String,
}

/// Sync change feed entry.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct SyncChange {
    /// Business id.
    pub business_id: Uuid,
    /// Cursor sequence.
    pub seq: i64,
    /// Time.
    pub at: DateTime<Utc>,
    /// Entity type.
    pub entity: String,
    /// Entity id.
    pub entity_id: Option<Uuid>,
    /// Operation (`upsert`, `delete`, `create`).
    pub op: String,
    /// Payload.
    pub payload: serde_json::Value,
}
