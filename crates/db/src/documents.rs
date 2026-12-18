//! Sales documents: drafts, gapless issue, immutability, credit notes.

use crate::catalog::{list_tax_rates, to_domain_tax_rates};
use crate::models::{Business, Customer, Document, DocumentDetail, DocumentLine, SaleLine};
use crate::{audit, lock_business, record_sync_change};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use managie_domain::invoice::{
    BusinessIdentity, DocumentType, InvoiceTemplateData, Party, PaymentStatus, payment_status,
    remaining_amount, validate_invoice_template,
};
use managie_domain::money::{Centimes, QuantityMilli};
use managie_domain::numbering::{default_prefix, format_document_number};
use managie_domain::tax::{DocumentLineInput, TaxMode, compute_document, resolve_tax_rate};
use managie_domain::time::casablanca_parts;
use serde::{Deserialize, Serialize};
use sqlx::{PgConnection, Row};
use utoipa::ToSchema;
use uuid::Uuid;

/// Line input for a document.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct DocumentLineInputDto {
    /// Optional line id.
    #[serde(default)]
    pub id: Option<Uuid>,
    /// Product id (optional for free-text lines).
    #[serde(default)]
    pub product_id: Option<Uuid>,
    /// Description override.
    #[serde(default)]
    pub description: Option<String>,
    /// Quantity in thousandths.
    pub quantity_milli: i64,
    /// Unit price in centimes.
    pub unit_price: i64,
    /// Tax rate id override.
    #[serde(default)]
    pub tax_rate_id: Option<String>,
    /// Tax mode override (`ttc`, `ht`, `exempt`).
    #[serde(default)]
    pub tax_mode: Option<String>,
}

/// Input to create or update a document.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct DocumentInput {
    /// Optional client-generated id.
    #[serde(default)]
    pub id: Option<Uuid>,
    /// Document type.
    pub doc_type: String,
    /// Customer id.
    #[serde(default)]
    pub customer_id: Option<Uuid>,
    /// Due date.
    #[serde(default)]
    pub due_date: Option<NaiveDate>,
    /// Payment terms.
    #[serde(default)]
    pub payment_terms: Option<String>,
    /// Notes.
    #[serde(default)]
    pub notes: Option<String>,
    /// Tax mode for lines without an override.
    #[serde(default)]
    pub tax_mode: Option<String>,
    /// Lines.
    pub lines: Vec<DocumentLineInputDto>,
    /// Issue immediately after creation.
    #[serde(default)]
    pub issue: bool,
}

/// Ready-to-insert line with computed totals.
#[derive(Debug, Clone)]
pub struct PreparedLine {
    /// Line id.
    pub id: Uuid,
    /// Position.
    pub position: i32,
    /// Product id.
    pub product_id: Option<Uuid>,
    /// Description.
    pub description: String,
    /// Quantity.
    pub quantity_milli: i64,
    /// Unit price.
    pub unit_price: i64,
    /// Tax rate id.
    pub tax_rate_id: String,
    /// Effective tax basis points.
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

const DOCUMENT_SELECT: &str = r#"
SELECT d.business_id, d.id, d.doc_type, d.number, d.status, d.customer_id, d.sale_id, d.parent_id,
       d.issued_at, d.due_date, d.payment_terms, d.notes, d.currency, d.tax_mode, d.seller, d.buyer,
       d.total_net, d.total_tax, d.total_gross, d.created_by, d.created_at, d.updated_at,
       (COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                 WHERE pa.business_id = d.business_id AND pa.document_id = d.id), 0)
        + COALESCE((SELECT SUM(cn.total_gross) FROM documents cn
                 WHERE cn.business_id = d.business_id AND cn.parent_id = d.id
                   AND cn.doc_type = 'avoir' AND cn.status = 'issued'), 0))::bigint AS paid
FROM documents d
"#;

/// Convert a business row to the printed legal identity.
#[must_use]
pub fn identity_from_business(business: &Business) -> BusinessIdentity {
    BusinessIdentity {
        name: business.name.clone(),
        legal_form: business.legal_form.clone(),
        capital: business.capital.clone(),
        address: business.address.clone(),
        city: business.city.clone(),
        ice: business.ice.clone(),
        if_number: business.if_number.clone(),
        rc: business.rc.clone(),
        rc_tribunal: business.rc_tribunal.clone(),
        patente: business.patente.clone(),
        cnss: business.cnss.clone(),
        rib: business.rib.clone(),
        phone: business.phone.clone(),
        email: business.email.clone(),
        subject_to_tva: business.subject_to_tva,
    }
}

/// Convert a customer row to the printed buyer identity.
#[must_use]
pub fn party_from_customer(customer: &Customer) -> Party {
    Party {
        name: customer.name.clone(),
        ice: customer.ice.clone(),
        if_number: customer.if_number.clone(),
        rc: customer.rc.clone(),
        address: customer.address.clone(),
        phone: customer.phone.clone(),
        email: customer.email.clone(),
    }
}

/// Next gapless counter value for a business/document type/year.
/// Uses a locked counter row (UPSERT) in the caller's transaction.
pub async fn next_counter(
    conn: &mut PgConnection,
    business_id: Uuid,
    doc_type: &str,
    year: i32,
) -> Result<i64, sqlx::Error> {
    let row = sqlx::query(
        "INSERT INTO document_counters (business_id, doc_type, year, last_number)
         VALUES ($1, $2, $3, 1)
         ON CONFLICT (business_id, doc_type, year)
         DO UPDATE SET last_number = document_counters.last_number + 1
         RETURNING last_number",
    )
    .bind(business_id)
    .bind(doc_type)
    .bind(year)
    .fetch_one(&mut *conn)
    .await?;
    let value: i32 = row.try_get("last_number")?;
    Ok(i64::from(value))
}

/// Resolve lines for a document using product defaults and configured TVA rates.
pub async fn prepare_lines(
    conn: &mut PgConnection,
    business: &Business,
    doc_date: &str,
    tax_mode_default: &str,
    inputs: &[DocumentLineInputDto],
) -> Result<Vec<PreparedLine>, String> {
    let rate_rows = list_tax_rates(conn, business.id)
        .await
        .map_err(|e| e.to_string())?;
    let rates = to_domain_tax_rates(&rate_rows);
    let mut domain_lines = Vec::with_capacity(inputs.len());
    let mut meta: Vec<(Option<Uuid>, String, String)> = Vec::with_capacity(inputs.len());
    for (index, input) in inputs.iter().enumerate() {
        if input.quantity_milli <= 0 {
            return Err(format!("line {}: quantity must be positive", index + 1));
        }
        if input.unit_price < 0 {
            return Err(format!("line {}: price must be non-negative", index + 1));
        }
        let (product_id, description, default_rate_id) = match input.product_id {
            Some(pid) => {
                let product = sqlx::query_as::<_, crate::models::Product>(
                    "SELECT * FROM products WHERE business_id = $1 AND id = $2",
                )
                .bind(business.id)
                .bind(pid)
                .fetch_optional(&mut *conn)
                .await
                .map_err(|e| e.to_string())?
                .ok_or_else(|| format!("line {}: product not found", index + 1))?;
                (
                    Some(pid),
                    input.description.clone().unwrap_or(product.name),
                    product.tax_rate_id,
                )
            }
            None => {
                let description = input
                    .description
                    .clone()
                    .filter(|d| !d.trim().is_empty())
                    .ok_or_else(|| format!("line {}: description required", index + 1))?;
                (None, description, "tva20".to_string())
            }
        };
        let rate_id = input.tax_rate_id.clone().unwrap_or(default_rate_id);
        let mode_str = input
            .tax_mode
            .clone()
            .unwrap_or_else(|| tax_mode_default.to_string());
        let mut mode = TaxMode::parse(&mode_str).map_err(|e| e.to_string())?;
        let effective_bp = if mode == TaxMode::Exempt || !business.subject_to_tva {
            mode = TaxMode::Exempt;
            0
        } else {
            match resolve_tax_rate(&rates, &rate_id, doc_date) {
                Some(rate) => {
                    if rate.exempt || rate.rate_basis_points == 0 {
                        0
                    } else {
                        rate.rate_basis_points
                    }
                }
                None => return Err(format!("line {}: tax rate '{rate_id}' not found for {doc_date}", index + 1)),
            }
        };
        let line_id = input.id.unwrap_or_else(Uuid::now_v7).to_string();
        domain_lines.push(DocumentLineInput {
            id: line_id,
            unit_price: Centimes(input.unit_price),
            quantity_milli: QuantityMilli(input.quantity_milli),
            tax_rate_basis_points: effective_bp,
            tax_mode: mode,
        });
        meta.push((product_id, description, rate_id));
    }
    let totals = compute_document(&domain_lines).map_err(|e| e.to_string())?;
    let prepared = totals
        .lines
        .iter()
        .enumerate()
        .map(|(index, computed)| {
            let (product_id, description, rate_id) = meta[index].clone();
            let input = &inputs[index];
            let mode = domain_lines[index].tax_mode.as_str().to_string();
            PreparedLine {
                id: Uuid::parse_str(&computed.id).unwrap_or_else(|_| Uuid::now_v7()),
                position: index as i32,
                product_id,
                description,
                quantity_milli: input.quantity_milli,
                unit_price: input.unit_price,
                tax_rate_id: if computed.tax_rate_basis_points == 0 && !business.subject_to_tva {
                    "exempt".to_string()
                } else {
                    rate_id
                },
                tax_bp: computed.tax_rate_basis_points as i32,
                tax_mode: mode,
                net: computed.net.value(),
                tax: computed.tax.value(),
                gross: computed.gross.value(),
            }
        })
        .collect();
    Ok(prepared)
}

async fn insert_lines(
    conn: &mut PgConnection,
    business_id: Uuid,
    document_id: Uuid,
    lines: &[PreparedLine],
) -> Result<(), sqlx::Error> {
    for line in lines {
        sqlx::query(
            "INSERT INTO document_lines (business_id, document_id, id, position, product_id, description,
                 quantity_milli, unit_price, tax_rate_id, tax_bp, tax_mode, net, tax, gross)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
        )
        .bind(business_id)
        .bind(document_id)
        .bind(line.id)
        .bind(line.position)
        .bind(line.product_id)
        .bind(&line.description)
        .bind(line.quantity_milli)
        .bind(line.unit_price)
        .bind(&line.tax_rate_id)
        .bind(line.tax_bp)
        .bind(&line.tax_mode)
        .bind(line.net)
        .bind(line.tax)
        .bind(line.gross)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
}

/// List documents with optional filters.
pub async fn list_documents(
    conn: &mut PgConnection,
    business_id: Uuid,
    doc_type: Option<&str>,
    status: Option<&str>,
    customer_id: Option<Uuid>,
    limit: i64,
) -> Result<Vec<Document>, sqlx::Error> {
    let query = format!(
        "{DOCUMENT_SELECT} WHERE d.business_id = $1
         AND ($2::text IS NULL OR d.doc_type = $2)
         AND ($3::text IS NULL OR d.status = $3)
         AND ($4::uuid IS NULL OR d.customer_id = $4)
         ORDER BY COALESCE(d.issued_at, d.created_at) DESC, d.id DESC LIMIT $5"
    );
    sqlx::query_as::<_, Document>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(doc_type)
        .bind(status)
        .bind(customer_id)
        .bind(limit.clamp(1, 500))
        .fetch_all(conn)
        .await
}

/// Fetch a document with its lines and payment status.
pub async fn get_document(
    conn: &mut PgConnection,
    business_id: Uuid,
    id: Uuid,
) -> Result<Option<DocumentDetail>, sqlx::Error> {
    let query = format!("{DOCUMENT_SELECT} WHERE d.business_id = $1 AND d.id = $2");
    let Some(document) = sqlx::query_as::<_, Document>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?
    else {
        return Ok(None);
    };
    let lines = sqlx::query_as::<_, DocumentLine>(
        "SELECT * FROM document_lines WHERE business_id = $1 AND document_id = $2 ORDER BY position, id",
    )
    .bind(business_id)
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    let status = if document.status == "draft" {
        "open".to_string()
    } else {
        match payment_status(Centimes(document.total_gross), Centimes(document.paid)) {
            PaymentStatus::Unpaid => "unpaid",
            PaymentStatus::Partial => "partial",
            PaymentStatus::Paid => "paid",
        }
        .to_string()
    };
    let remaining = remaining_amount(Centimes(document.total_gross), Centimes(document.paid)).value();
    Ok(Some(DocumentDetail {
        document,
        lines,
        payment_status: status,
        remaining,
    }))
}

async fn load_lines(conn: &mut PgConnection, business_id: Uuid, document_id: Uuid) -> Result<Vec<DocumentLine>, sqlx::Error> {
    sqlx::query_as::<_, DocumentLine>(
        "SELECT * FROM document_lines WHERE business_id = $1 AND document_id = $2 ORDER BY position, id",
    )
    .bind(business_id)
    .bind(document_id)
    .fetch_all(conn)
    .await
}

fn validate_seller(business: &Business) -> Result<BusinessIdentity, String> {
    let identity = identity_from_business(business);
    if identity.name.trim().is_empty() {
        return Err("seller name is required".to_string());
    }
    if business.subject_to_tva {
        let ice = identity.ice.clone().unwrap_or_default();
        if !managie_domain::identifiers::is_valid_ice(&ice) {
            return Err("a valid 15-digit ICE is required on invoices for TVA-subject businesses".to_string());
        }
    }
    Ok(identity)
}

/// Insert a draft (or immediately issue it) in the current tenant transaction.
/// The caller must hold the business row lock.
pub async fn create_document(
    conn: &mut PgConnection,
    business: &Business,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    input: &DocumentInput,
) -> Result<Result<DocumentDetail, String>, sqlx::Error> {
    let doc_type = match DocumentType::parse(&input.doc_type) {
        Ok(t) => t,
        Err(e) => return Ok(Err(e.to_string())),
    };
    let date_key = managie_domain::time::casablanca_date_key(now);
    let tax_mode = input
        .tax_mode
        .clone()
        .unwrap_or_else(|| business.default_tax_mode.clone());
    if !matches!(tax_mode.as_str(), "ttc" | "ht" | "exempt") {
        return Ok(Err("invalid tax mode".to_string()));
    }
    let lines = match prepare_lines(conn, business, &date_key, &tax_mode, &input.lines).await {
        Ok(l) => l,
        Err(e) => return Ok(Err(e)),
    };
    if lines.is_empty() {
        return Ok(Err("at least one line is required".to_string()));
    }
    let customer = match input.customer_id {
        Some(cid) => {
            let row = sqlx::query_as::<_, Customer>(
                "SELECT business_id, id, name, name_ar, ice, if_number, rc, address, city, phone, email, credit_limit,
                        payment_terms_days, notes, is_active, created_at, updated_at FROM customers WHERE business_id = $1 AND id = $2",
            )
            .bind(business.id)
            .bind(cid)
            .fetch_optional(&mut *conn)
            .await?;
            match row {
                Some(c) => Some(c),
                None => return Ok(Err("customer not found".to_string())),
            }
        }
        None => None,
    };
    let total_net: i64 = lines.iter().map(|l| l.net).sum();
    let total_tax: i64 = lines.iter().map(|l| l.tax).sum();
    let total_gross: i64 = lines.iter().map(|l| l.gross).sum();
    let doc_id = input.id.unwrap_or_else(Uuid::now_v7);
    let seller = serde_json::to_value(identity_from_business(business)).unwrap_or_default();
    let buyer = customer
        .as_ref()
        .map(|c| serde_json::to_value(party_from_customer(c)).unwrap_or_default());
    let inserted = sqlx::query(
        "INSERT INTO documents (business_id, id, doc_type, status, customer_id, due_date, payment_terms, notes,
             tax_mode, seller, buyer, total_net, total_tax, total_gross, created_by)
         VALUES ($1,$2,$3,'draft',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (business_id, id) DO NOTHING",
    )
    .bind(business.id)
    .bind(doc_id)
    .bind(doc_type.as_str())
    .bind(input.customer_id)
    .bind(input.due_date)
    .bind(&input.payment_terms)
    .bind(&input.notes)
    .bind(&tax_mode)
    .bind(&seller)
    .bind(&buyer)
    .bind(total_net)
    .bind(total_tax)
    .bind(total_gross)
    .bind(actor)
    .execute(&mut *conn)
    .await?;
    if inserted.rows_affected() == 0 {
        // Idempotent create: return the existing document.
        return Ok(match get_document(conn, business.id, doc_id).await? {
            Some(detail) => Ok(detail),
            None => Err("document conflict".to_string()),
        });
    }
    insert_lines(conn, business.id, doc_id, &lines).await?;
    audit(
        conn,
        business.id,
        actor,
        "document.created",
        "document",
        Some(&doc_id.to_string()),
        &serde_json::json!({"doc_type": doc_type.as_str(), "total_gross": total_gross}),
    )
    .await?;
    if input.issue {
        return issue_document(conn, business, actor, now, doc_id).await;
    }
    let detail = get_document(conn, business.id, doc_id).await?;
    if let Some(d) = &detail {
        record_sync_change(conn, business.id, "document", Some(doc_id), "upsert", &crate::json_value(d)).await?;
    }
    Ok(match detail {
        Some(d) => Ok(d),
        None => Err("document not found after insert".to_string()),
    })
}

/// Update a draft document (issued documents cannot change).
pub async fn update_draft(
    conn: &mut PgConnection,
    business: &Business,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    id: Uuid,
    input: &DocumentInput,
) -> Result<Result<DocumentDetail, String>, sqlx::Error> {
    let status: Option<String> = sqlx::query_scalar(
        "SELECT status FROM documents WHERE business_id = $1 AND id = $2 FOR UPDATE",
    )
    .bind(business.id)
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?;
    match status.as_deref() {
        None => return Ok(Err("document not found".to_string())),
        Some("issued") => return Ok(Err("issued documents are immutable; create a credit note instead".to_string())),
        _ => {}
    }
    let date_key = managie_domain::time::casablanca_date_key(now);
    let tax_mode = input.tax_mode.clone().unwrap_or_else(|| business.default_tax_mode.clone());
    let lines = match prepare_lines(conn, business, &date_key, &tax_mode, &input.lines).await {
        Ok(l) => l,
        Err(e) => return Ok(Err(e)),
    };
    if lines.is_empty() {
        return Ok(Err("at least one line is required".to_string()));
    }
    let customer = match input.customer_id {
        Some(cid) => sqlx::query_as::<_, Customer>(
            "SELECT business_id, id, name, name_ar, ice, if_number, rc, address, city, phone, email, credit_limit,
                    payment_terms_days, notes, is_active, created_at, updated_at FROM customers WHERE business_id = $1 AND id = $2",
        )
        .bind(business.id)
        .bind(cid)
        .fetch_optional(&mut *conn)
        .await?,
        None => None,
    };
    let total_net: i64 = lines.iter().map(|l| l.net).sum();
    let total_tax: i64 = lines.iter().map(|l| l.tax).sum();
    let total_gross: i64 = lines.iter().map(|l| l.gross).sum();
    let buyer = customer.as_ref().map(|c| serde_json::to_value(party_from_customer(c)).unwrap_or_default());
    sqlx::query(
        "UPDATE documents SET customer_id = $3, due_date = $4, payment_terms = $5, notes = $6,
             tax_mode = $7, buyer = $8, total_net = $9, total_tax = $10, total_gross = $11, updated_at = now()
         WHERE business_id = $1 AND id = $2 AND status = 'draft'",
    )
    .bind(business.id)
    .bind(id)
    .bind(input.customer_id)
    .bind(input.due_date)
    .bind(&input.payment_terms)
    .bind(&input.notes)
    .bind(&tax_mode)
    .bind(&buyer)
    .bind(total_net)
    .bind(total_tax)
    .bind(total_gross)
    .execute(&mut *conn)
    .await?;
    sqlx::query("DELETE FROM document_lines WHERE business_id = $1 AND document_id = $2")
        .bind(business.id)
        .bind(id)
        .execute(&mut *conn)
        .await?;
    insert_lines(conn, business.id, id, &lines).await?;
    audit(conn, business.id, actor, "document.updated", "document", Some(&id.to_string()), &serde_json::json!({"total_gross": total_gross})).await?;
    let detail = get_document(conn, business.id, id).await?;
    if let Some(d) = &detail {
        record_sync_change(conn, business.id, "document", Some(id), "upsert", &crate::json_value(d)).await?;
    }
    Ok(match detail {
        Some(d) => Ok(d),
        None => Err("document not found".to_string()),
    })
}

/// Issue a draft: validates, allocates a gapless number in the same transaction,
/// and marks it issued (DB trigger blocks later changes). Idempotent for issued docs.
pub async fn issue_document(
    conn: &mut PgConnection,
    business: &Business,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    id: Uuid,
) -> Result<Result<DocumentDetail, String>, sqlx::Error> {
    let row = sqlx::query("SELECT status, doc_type FROM documents WHERE business_id = $1 AND id = $2 FOR UPDATE")
        .bind(business.id)
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?;
    let Some(row) = row else {
        return Ok(Err("document not found".to_string()));
    };
    let status: String = row.get("status");
    let doc_type_str: String = row.get("doc_type");
    if status == "issued" {
        return Ok(match get_document(conn, business.id, id).await? {
            Some(detail) => Ok(detail),
            None => Err("document not found".to_string()),
        });
    }
    let doc_type = match DocumentType::parse(&doc_type_str) {
        Ok(t) => t,
        Err(e) => return Ok(Err(e.to_string())),
    };
    let seller_identity = match validate_seller(business) {
        Ok(s) => s,
        Err(e) => return Ok(Err(e)),
    };
    let lines = load_lines(conn, business.id, id).await?;
    if lines.is_empty() {
        return Ok(Err("at least one line is required".to_string()));
    }
    let template = InvoiceTemplateData {
        doc_type,
        seller: seller_identity,
        buyer: None,
        lines: lines
            .iter()
            .map(|l| DocumentLineInput {
                id: l.id.to_string(),
                unit_price: Centimes(l.unit_price),
                quantity_milli: QuantityMilli(l.quantity_milli),
                tax_rate_basis_points: l.tax_bp.max(0) as u32,
                tax_mode: TaxMode::parse(&l.tax_mode).unwrap_or(TaxMode::Ttc),
            })
            .collect(),
    };
    let issues = validate_invoice_template(&template);
    if !issues.is_empty() {
        return Ok(Err(format!("document validation failed: {}", issues.join(", "))));
    }
    let parts = casablanca_parts(now);
    let prefix = if doc_type == DocumentType::Facture {
        if managie_domain::numbering::validate_prefix(&business.invoice_prefix).is_ok() {
            business.invoice_prefix.as_str()
        } else {
            default_prefix(doc_type)
        }
    } else {
        default_prefix(doc_type)
    };
    if !doc_type.is_numbered_on_issue() && doc_type != DocumentType::Ticket {
        // Devis / commande / BL also receive a reference at issue for traceability.
    }
    let sequence = next_counter(conn, business.id, doc_type.as_str(), parts.year).await?;
    let number = match format_document_number(prefix, parts.year, sequence) {
        Ok(n) => n,
        Err(e) => return Ok(Err(e.to_string())),
    };
    let today = chrono::NaiveDate::from_ymd_opt(parts.year, parts.month, parts.day);
    let due_date: Option<NaiveDate> = if doc_type == DocumentType::Facture {
        let default_due = today.map(|d| d + Duration::days(30));
        let existing: Option<NaiveDate> =
            sqlx::query_scalar("SELECT due_date FROM documents WHERE business_id = $1 AND id = $2")
                .bind(business.id)
                .bind(id)
                .fetch_one(&mut *conn)
                .await?;
        existing.or(default_due)
    } else {
        sqlx::query_scalar("SELECT due_date FROM documents WHERE business_id = $1 AND id = $2")
            .bind(business.id)
            .bind(id)
            .fetch_one(&mut *conn)
            .await?
    };
    sqlx::query(
        "UPDATE documents SET number = $3, status = 'issued', issued_at = $4, due_date = $5,
             total_net = $6, total_tax = $7, total_gross = $8, updated_at = now()
         WHERE business_id = $1 AND id = $2 AND status = 'draft'",
    )
    .bind(business.id)
    .bind(id)
    .bind(&number)
    .bind(now)
    .bind(due_date)
    .bind(lines.iter().map(|l| l.net).sum::<i64>())
    .bind(lines.iter().map(|l| l.tax).sum::<i64>())
    .bind(lines.iter().map(|l| l.gross).sum::<i64>())
    .execute(&mut *conn)
    .await?;
    audit(
        conn,
        business.id,
        actor,
        "document.issued",
        "document",
        Some(&id.to_string()),
        &serde_json::json!({"number": number, "doc_type": doc_type.as_str()}),
    )
    .await?;
    let detail = get_document(conn, business.id, id).await?;
    if let Some(d) = &detail {
        record_sync_change(conn, business.id, "document", Some(id), "upsert", &crate::json_value(d)).await?;
    }
    Ok(match detail {
        Some(d) => Ok(d),
        None => Err("document not found".to_string()),
    })
}

/// Create (optionally issue) a document inside the current transaction.
pub async fn create_document_locked(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    input: &DocumentInput,
    issue: bool,
) -> Result<Result<DocumentDetail, String>, sqlx::Error> {
    let business = lock_business(conn, business_id).await?;
    let mut input = input.clone();
    input.issue = issue;
    create_document(conn, &business, actor, now, &input).await
}

/// Issue a document by id inside a tenant transaction (locks the business).
pub async fn issue_document_locked(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    id: Uuid,
) -> Result<Result<DocumentDetail, String>, sqlx::Error> {
    let business = lock_business(conn, business_id).await?;
    issue_document(conn, &business, actor, now, id).await
}

/// Create an issued credit note (avoir) from an issued invoice.
pub async fn create_credit_note(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    invoice_id: Uuid,
    reason: Option<String>,
) -> Result<Result<DocumentDetail, String>, sqlx::Error> {
    let business = lock_business(conn, business_id).await?;
    let Some(invoice) = get_document(conn, business_id, invoice_id).await? else {
        return Ok(Err("invoice not found".to_string()));
    };
    if invoice.document.doc_type != "facture" || invoice.document.status != "issued" {
        return Ok(Err("credit notes can only be created from issued invoices".to_string()));
    }
    let already_credited: i64 = sqlx::query_scalar(
        "SELECT COALESCE(SUM(total_gross), 0)::bigint FROM documents
         WHERE business_id = $1 AND parent_id = $2 AND doc_type = 'avoir' AND status = 'issued'",
    )
    .bind(business_id)
    .bind(invoice_id)
    .fetch_one(&mut *conn)
    .await?;
    if already_credited > 0 || invoice.document.total_gross <= 0 {
        return Ok(Err("this invoice already has a credit note".to_string()));
    }
    let lines: Vec<PreparedLine> = invoice
        .lines
        .iter()
        .map(|l| PreparedLine {
            id: Uuid::now_v7(),
            position: l.position,
            product_id: l.product_id,
            description: l.description.clone(),
            quantity_milli: l.quantity_milli,
            unit_price: l.unit_price,
            tax_rate_id: l.tax_rate_id.clone(),
            tax_bp: l.tax_bp,
            tax_mode: l.tax_mode.clone(),
            net: l.net,
            tax: l.tax,
            gross: l.gross,
        })
        .collect();
    let doc_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO documents (business_id, id, doc_type, status, customer_id, parent_id, payment_terms, notes,
             tax_mode, seller, buyer, total_net, total_tax, total_gross, created_by)
         VALUES ($1,$2,'avoir','draft',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
    )
    .bind(business.id)
    .bind(doc_id)
    .bind(invoice.document.customer_id)
    .bind(invoice_id)
    .bind(&invoice.document.payment_terms)
    .bind(&reason)
    .bind(&invoice.document.tax_mode)
    .bind(&invoice.document.seller)
    .bind(&invoice.document.buyer)
    .bind(invoice.document.total_net)
    .bind(invoice.document.total_tax)
    .bind(invoice.document.total_gross)
    .bind(actor)
    .execute(&mut *conn)
    .await?;
    insert_lines(conn, business.id, doc_id, &lines).await?;
    audit(
        conn,
        business.id,
        actor,
        "document.credit_note_created",
        "document",
        Some(&doc_id.to_string()),
        &serde_json::json!({"parent_id": invoice_id}),
    )
    .await?;
    let issued = issue_document(conn, &business, actor, now, doc_id).await?;
    Ok(issued)
}

/// Insert an issued facture from a sale (used by POS). Must be called in the
/// same transaction with the business row locked.
pub async fn create_invoice_from_sale(
    conn: &mut PgConnection,
    business: &Business,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    sale_id: Uuid,
    customer_id: Uuid,
    sale_lines: &[SaleLine],
    due_days: i64,
) -> Result<Result<DocumentDetail, String>, sqlx::Error> {
    let Some(customer) = sqlx::query_as::<_, Customer>(
        "SELECT business_id, id, name, name_ar, ice, if_number, rc, address, city, phone, email, credit_limit,
                payment_terms_days, notes, is_active, created_at, updated_at FROM customers WHERE business_id = $1 AND id = $2",
    )
    .bind(business.id)
    .bind(customer_id)
    .fetch_optional(&mut *conn)
    .await?
    else {
        return Ok(Err("customer not found".to_string()));
    };
    let lines: Vec<PreparedLine> = sale_lines
        .iter()
        .enumerate()
        .map(|(index, l)| PreparedLine {
            id: Uuid::now_v7(),
            position: index as i32,
            product_id: l.product_id,
            description: l.name.clone(),
            quantity_milli: l.quantity_milli,
            unit_price: l.unit_price,
            tax_rate_id: l.tax_rate_id.clone(),
            tax_bp: l.tax_bp,
            tax_mode: l.tax_mode.clone(),
            net: l.net,
            tax: l.tax,
            gross: l.gross,
        })
        .collect();
    let parts = casablanca_parts(now);
    let today = chrono::NaiveDate::from_ymd_opt(parts.year, parts.month, parts.day)
        .unwrap_or_else(|| now.date_naive());
    let due_date = today + Duration::days(due_days.clamp(0, 365));
    let doc_id = Uuid::now_v7();
    let seller = serde_json::to_value(identity_from_business(business)).unwrap_or_default();
    let buyer = serde_json::to_value(party_from_customer(&customer)).unwrap_or_default();
    let total_net: i64 = lines.iter().map(|l| l.net).sum();
    let total_tax: i64 = lines.iter().map(|l| l.tax).sum();
    let total_gross: i64 = lines.iter().map(|l| l.gross).sum();
    sqlx::query(
        "INSERT INTO documents (business_id, id, doc_type, status, customer_id, sale_id, due_date, payment_terms,
             tax_mode, seller, buyer, total_net, total_tax, total_gross, created_by)
         VALUES ($1,$2,'facture','draft',$3,$4,$5,'Paiement à 30 jours',$6,$7,$8,$9,$10,$11,$12)",
    )
    .bind(business.id)
    .bind(doc_id)
    .bind(customer_id)
    .bind(sale_id)
    .bind(due_date)
    .bind(&business.default_tax_mode)
    .bind(&seller)
    .bind(&buyer)
    .bind(total_net)
    .bind(total_tax)
    .bind(total_gross)
    .bind(actor)
    .execute(&mut *conn)
    .await?;
    insert_lines(conn, business.id, doc_id, &lines).await?;
    let issued = issue_document(conn, business, actor, now, doc_id).await?;
    Ok(issued)
}

/// Delete a draft document only.
pub async fn delete_draft(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    id: Uuid,
) -> Result<Result<(), String>, sqlx::Error> {
    let status: Option<String> = sqlx::query_scalar(
        "SELECT status FROM documents WHERE business_id = $1 AND id = $2 FOR UPDATE",
    )
    .bind(business_id)
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?;
    match status.as_deref() {
        None => Ok(Err("document not found".to_string())),
        Some("issued") => Ok(Err("issued documents cannot be deleted".to_string())),
        _ => {
            sqlx::query("DELETE FROM document_lines WHERE business_id = $1 AND document_id = $2")
                .bind(business_id)
                .bind(id)
                .execute(&mut *conn)
                .await?;
            sqlx::query("DELETE FROM documents WHERE business_id = $1 AND id = $2 AND status = 'draft'")
                .bind(business_id)
                .bind(id)
                .execute(&mut *conn)
                .await?;
            audit(conn, business_id, actor, "document.draft_deleted", "document", Some(&id.to_string()), &serde_json::json!({})).await?;
            record_sync_change(conn, business_id, "document", Some(id), "delete", &serde_json::json!({"id": id})).await?;
            Ok(Ok(()))
        }
    }
}

/// Invoice balances for a customer (issued factures only) used by payment allocation.
pub async fn customer_invoice_balances(
    conn: &mut PgConnection,
    business_id: Uuid,
    customer_id: Uuid,
) -> Result<Vec<managie_domain::credit::InvoiceBalance>, sqlx::Error> {
    let query = format!(
        "{DOCUMENT_SELECT} WHERE d.business_id = $1 AND d.customer_id = $2
         AND d.doc_type = 'facture' AND d.status = 'issued' ORDER BY d.due_date, d.issued_at, d.id"
    );
    let docs = sqlx::query_as::<_, Document>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(customer_id)
        .fetch_all(&mut *conn)
        .await?;
    Ok(docs
        .into_iter()
        .map(|d| managie_domain::credit::InvoiceBalance {
            id: d.id.to_string(),
            issued_at: d.issued_at.map(|t| t.to_rfc3339()).unwrap_or_default(),
            due_date: d.due_date.map(|d| d.to_string()).unwrap_or_default(),
            total: Centimes(d.total_gross),
            paid: Centimes(d.paid),
        })
        .collect())
}

/// List unpaid issued invoices with customer names and bucket info (ageing).
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow, ToSchema)]
pub struct UnpaidInvoice {
    /// Document id.
    pub document_id: Uuid,
    /// Number.
    pub number: Option<String>,
    /// Customer id.
    pub customer_id: Option<Uuid>,
    /// Customer name.
    pub customer_name: Option<String>,
    /// Due date.
    pub due_date: Option<NaiveDate>,
    /// Total.
    pub total_gross: i64,
    /// Paid.
    pub paid: i64,
    /// Remaining.
    pub remaining: i64,
    /// Days overdue (negative = not yet due).
    pub days_overdue: i32,
}

/// Unpaid invoices for ageing.
pub async fn unpaid_invoices(
    conn: &mut PgConnection,
    business_id: Uuid,
    today: NaiveDate,
) -> Result<Vec<UnpaidInvoice>, sqlx::Error> {
    let query = r#"
        SELECT d.id AS document_id, d.number, d.customer_id, c.name AS customer_name, d.due_date,
               d.total_gross,
               (COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                         WHERE pa.business_id = d.business_id AND pa.document_id = d.id), 0)
                + COALESCE((SELECT SUM(cn.total_gross) FROM documents cn
                         WHERE cn.business_id = d.business_id AND cn.parent_id = d.id
                           AND cn.doc_type = 'avoir' AND cn.status = 'issued'), 0))::bigint AS paid,
               (d.total_gross - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                         WHERE pa.business_id = d.business_id AND pa.document_id = d.id), 0)
                - COALESCE((SELECT SUM(cn.total_gross) FROM documents cn
                         WHERE cn.business_id = d.business_id AND cn.parent_id = d.id
                           AND cn.doc_type = 'avoir' AND cn.status = 'issued'), 0))::bigint AS remaining,
               ($2::date - d.due_date)::int AS days_overdue
        FROM documents d LEFT JOIN customers c ON c.business_id = d.business_id AND c.id = d.customer_id
        WHERE d.business_id = $1 AND d.doc_type = 'facture' AND d.status = 'issued'
          AND d.total_gross > COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                         WHERE pa.business_id = d.business_id AND pa.document_id = d.id), 0)
                        + COALESCE((SELECT SUM(cn.total_gross) FROM documents cn
                         WHERE cn.business_id = d.business_id AND cn.parent_id = d.id
                           AND cn.doc_type = 'avoir' AND cn.status = 'issued'), 0)
        ORDER BY d.due_date, c.name
    "#;
    sqlx::query_as::<_, UnpaidInvoice>(query)
        .bind(business_id)
        .bind(today)
        .fetch_all(conn)
        .await
}
