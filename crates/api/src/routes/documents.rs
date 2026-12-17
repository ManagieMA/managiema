//! Sales documents: drafts, issue, credit notes, PDF and structured export.

use crate::error::{ApiError, Problem};
use crate::extract::Tenant;
use crate::state::AppState;
use axum::Json;
use axum::body::Bytes;
use axum::extract::{Path, Query, State};
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};
use chrono::{Datelike, Utc};
use managie_db::documents::{self, DocumentInput};
use managie_db::models::DocumentDetail;
use managie_documents::{PdfInvoice, PdfLine, PdfTaxBucket, render_invoice_pdf};
use managie_domain::invoice::{BusinessIdentity, DocumentType, Party};
use managie_domain::money::{MoneyLocale, format_money_plain};
use managie_domain::permissions::Permission;
use managie_domain::time::format_casablanca_date;
use managie_domain::words::amount_in_words;
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use utoipa::ToSchema;
use uuid::Uuid;

/// List documents.
#[utoipa::path(get, path = "/v1/documents", tag = "documents",
    params(("doc_type" = Option<String>, Query, description = "facture, avoir, devis, ..."), ("status" = Option<String>, Query, description = "draft or issued"), ("customer_id" = Option<Uuid>, Query, description = "Customer filter"), ("limit" = Option<i64>, Query, description = "Max rows")),
    responses((status = 200, body = Vec<managie_db::models::Document>)), security(("bearer_auth" = [])))]
pub async fn list_documents(State(state): State<AppState>, tenant: Tenant, Query(q): Query<HashMap<String, String>>) -> Result<Json<Vec<managie_db::models::Document>>, ApiError> {
    let customer_id = match q.get("customer_id").filter(|s| !s.is_empty()) {
        Some(raw) => Some(Uuid::parse_str(raw).map_err(|_| ApiError::validation("invalid customer_id"))?),
        None => None,
    };
    let limit = q.get("limit").and_then(|v| v.parse::<i64>().ok()).unwrap_or(100);
    let doc_type = q.get("doc_type").map(|s| s.as_str()).filter(|s| !s.is_empty());
    if let Some(t) = doc_type {
        DocumentType::parse(t).map_err(|e| ApiError::validation(e.to_string()))?;
    }
    let status = q.get("status").map(|s| s.as_str()).filter(|s| matches!(*s, "draft" | "issued"));
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rows = documents::list_documents(&mut tx, tenant.business_id, doc_type, status, customer_id, limit).await?;
    tx.commit().await?;
    Ok(Json(rows))
}

/// Create a document (draft by default; `issue: true` issues immediately with gapless numbering).
#[utoipa::path(post, path = "/v1/documents", tag = "documents", request_body = DocumentInput,
    responses((status = 201, body = DocumentDetail), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn create_document(State(state): State<AppState>, tenant: Tenant, Json(input): Json<DocumentInput>) -> Result<(StatusCode, Json<DocumentDetail>), ApiError> {
    let doc_type = DocumentType::parse(&input.doc_type).map_err(|e| ApiError::validation(e.to_string()))?;
    let permission = match doc_type {
        DocumentType::Avoir => Permission::InvoicesCredit,
        DocumentType::Facture => Permission::InvoicesIssue,
        _ => Permission::SalesCreate,
    };
    tenant.require(permission)?;
    if input.issue && matches!(doc_type, DocumentType::Facture | DocumentType::Avoir) && doc_type == DocumentType::Avoir {
        return Err(ApiError::validation("credit notes must be created from an issued invoice"));
    }
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let issue = input.issue;
    match documents::create_document_locked(&mut tx, tenant.business_id, Some(tenant.user_id), Utc::now(), &input, issue).await? {
        Ok(detail) => {
            tx.commit().await?;
            Ok((StatusCode::CREATED, Json(detail)))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// Get a document with lines and payment status.
#[utoipa::path(get, path = "/v1/documents/{id}", tag = "documents", responses((status = 200, body = DocumentDetail), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn get_document(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<DocumentDetail>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let detail = documents::get_document(&mut tx, tenant.business_id, id).await?.ok_or_else(|| ApiError::not_found("document not found"))?;
    tx.commit().await?;
    Ok(Json(detail))
}

/// Update a draft document (issued documents are immutable).
#[utoipa::path(patch, path = "/v1/documents/{id}", tag = "documents", request_body = DocumentInput,
    responses((status = 200, body = DocumentDetail), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn update_document(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>, Json(input): Json<DocumentInput>) -> Result<Json<DocumentDetail>, ApiError> {
    tenant.require(Permission::SalesCreate)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    match documents::update_draft(&mut tx, &business, Some(tenant.user_id), Utc::now(), id, &input).await? {
        Ok(detail) => {
            tx.commit().await?;
            Ok(Json(detail))
        }
        Err(message) => {
            tx.rollback().await?;
            if message.contains("immutable") {
                Err(ApiError::conflict(message))
            } else if message.contains("not found") {
                Err(ApiError::not_found(message))
            } else {
                Err(ApiError::validation(message))
            }
        }
    }
}

/// Delete a draft document.
#[utoipa::path(delete, path = "/v1/documents/{id}", tag = "documents", responses((status = 204), (status = 409, body = Problem)), security(("bearer_auth" = [])))]
pub async fn delete_document(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<StatusCode, ApiError> {
    tenant.require(Permission::SalesCreate)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let _ = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    match documents::delete_draft(&mut tx, tenant.business_id, Some(tenant.user_id), id).await? {
        Ok(()) => {
            tx.commit().await?;
            Ok(StatusCode::NO_CONTENT)
        }
        Err(message) => {
            tx.rollback().await?;
            if message.contains("immutable") || message.contains("cannot be deleted") {
                Err(ApiError::conflict(message))
            } else {
                Err(ApiError::not_found(message))
            }
        }
    }
}

/// Issue a draft document (assigns a gapless number in the same transaction).
#[utoipa::path(post, path = "/v1/documents/{id}/issue", tag = "documents",
    responses((status = 200, body = DocumentDetail), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn issue_document(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<DocumentDetail>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let doc_type: Option<String> = sqlx::query_scalar("SELECT doc_type FROM documents WHERE business_id = $1 AND id = $2")
        .bind(tenant.business_id)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
    match doc_type.as_deref() {
        Some("avoir") => tenant.require(Permission::InvoicesCredit)?,
        Some("facture") => tenant.require(Permission::InvoicesIssue)?,
        Some(_) => tenant.require(Permission::SalesCreate)?,
        None => return Err(ApiError::not_found("document not found")),
    }
    match documents::issue_document_locked(&mut tx, tenant.business_id, Some(tenant.user_id), Utc::now(), id).await? {
        Ok(detail) => {
            tx.commit().await?;
            Ok(Json(detail))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

/// Credit note input.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreditNoteInput {
    /// Reason.
    #[serde(default)]
    pub reason: Option<String>,
}

/// Create an issued credit note (avoir) from an issued invoice.
#[utoipa::path(post, path = "/v1/documents/{id}/credit-note", tag = "documents", request_body = CreditNoteInput,
    responses((status = 201, body = DocumentDetail), (status = 400, body = Problem)), security(("bearer_auth" = [])))]
pub async fn credit_note(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>, Json(input): Json<CreditNoteInput>) -> Result<(StatusCode, Json<DocumentDetail>), ApiError> {
    tenant.require(Permission::InvoicesCredit)?;
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    match documents::create_credit_note(&mut tx, tenant.business_id, Some(tenant.user_id), Utc::now(), id, input.reason).await? {
        Ok(detail) => {
            tx.commit().await?;
            Ok((StatusCode::CREATED, Json(detail)))
        }
        Err(message) => {
            tx.rollback().await?;
            Err(ApiError::validation(message))
        }
    }
}

async fn tax_labels(state: &AppState, tenant: &Tenant) -> Result<HashMap<i32, String>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let rates = managie_db::catalog::list_tax_rates(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    let mut map = HashMap::new();
    for rate in rates {
        map.entry(rate.rate_bp).or_insert(rate.label);
    }
    Ok(map)
}

fn label_for(map: &HashMap<i32, String>, bps: i32) -> String {
    if bps <= 0 {
        return "Exonéré".to_string();
    }
    map.get(&bps).cloned().unwrap_or_else(|| {
        if bps % 100 == 0 {
            format!("TVA {} %", bps / 100)
        } else {
            format!("TVA {:.2} %", bps as f64 / 100.0)
        }
    })
}

/// Render a document as PDF (Latin text; Arabic shaping pending).
#[utoipa::path(get, path = "/v1/documents/{id}/pdf", tag = "documents", responses((status = 200), (status = 404, body = Problem)), security(("bearer_auth" = [])))]
pub async fn document_pdf(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Response, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let business = managie_db::lock_business(&mut tx, tenant.business_id).await?;
    let detail = documents::get_document(&mut tx, tenant.business_id, id).await?.ok_or_else(|| ApiError::not_found("document not found"))?;
    let rates = managie_db::catalog::list_tax_rates(&mut tx, tenant.business_id).await?;
    tx.commit().await?;
    let mut rate_map = HashMap::new();
    for rate in &rates {
        rate_map.entry(rate.rate_bp).or_insert(rate.label.clone());
    }
    let doc_type = DocumentType::parse(&detail.document.doc_type).unwrap_or(DocumentType::Facture);
    let seller: BusinessIdentity = serde_json::from_value(detail.document.seller.clone())
        .unwrap_or_else(|_| documents::identity_from_business(&business));
    let buyer: Option<Party> = detail
        .document
        .buyer
        .clone()
        .and_then(|v| serde_json::from_value(v).ok());
    let pdf_lines: Vec<PdfLine> = detail
        .lines
        .iter()
        .map(|l| PdfLine {
            description: l.description.clone(),
            quantity_milli: l.quantity_milli,
            unit_price: l.unit_price,
            tax_label: label_for(&rate_map, l.tax_bp),
            net: l.net,
            tax: l.tax,
            gross: l.gross,
        })
        .collect();
    let mut buckets: std::collections::BTreeMap<i32, (i64, i64)> = std::collections::BTreeMap::new();
    for l in &detail.lines {
        let entry = buckets.entry(l.tax_bp).or_insert((0, 0));
        entry.0 += l.net;
        entry.1 += l.tax;
    }
    let tax_buckets: Vec<PdfTaxBucket> = buckets
        .iter()
        .map(|(bps, (net, tax))| PdfTaxBucket { label: label_for(&rate_map, *bps), net: *net, tax: *tax })
        .collect();
    let issued_at = detail.document.issued_at.unwrap_or_else(Utc::now);
    let issue_date = format_casablanca_date(issued_at);
    let due_date = detail.document.due_date.map(|d| format!("{:02}/{:02}/{:04}", d.day(), d.month(), d.year()));
    let invoice = PdfInvoice {
        doc_type,
        number: detail.document.number.clone().unwrap_or_else(|| "BROUILLON".to_string()),
        issue_date,
        due_date,
        seller,
        buyer,
        lines: pdf_lines,
        tax_buckets,
        total_net: detail.document.total_net,
        total_tax: detail.document.total_tax,
        total_gross: detail.document.total_gross,
        payment_terms: detail.document.payment_terms.clone(),
        notes: detail.document.notes.clone(),
        tax_exempt_mention: !business.subject_to_tva || detail.document.tax_mode == "exempt",
        paid: if detail.document.status == "issued" && matches!(doc_type, DocumentType::Facture) {
            Some(detail.document.paid)
        } else {
            None
        },
        remaining: if detail.document.status == "issued" && matches!(doc_type, DocumentType::Facture) {
            Some(detail.remaining)
        } else {
            None
        },
    };
    let bytes = render_invoice_pdf(&invoice);
    let filename = format!("{}.pdf", detail.document.number.clone().unwrap_or_else(|| "brouillon".to_string()).replace(['/', ' '], "-"));
    Ok((
        [
            (header::CONTENT_TYPE, "application/pdf".to_string()),
            (header::CONTENT_DISPOSITION, format!("inline; filename=\"{filename}\"")),
        ],
        bytes,
    )
        .into_response())
}

/// Structured JSON export of a document (for e-invoicing readiness and archiving).
#[utoipa::path(get, path = "/v1/documents/{id}/export.json", tag = "documents", responses((status = 200)), security(("bearer_auth" = [])))]
pub async fn document_export(State(state): State<AppState>, tenant: Tenant, Path(id): Path<Uuid>) -> Result<Json<serde_json::Value>, ApiError> {
    let mut tx = state.db.begin_tenant(tenant.business_id).await?;
    let detail = documents::get_document(&mut tx, tenant.business_id, id).await?.ok_or_else(|| ApiError::not_found("document not found"))?;
    tx.commit().await?;
    let body = json!({
        "document": detail.document,
        "lines": detail.lines,
        "payment_status": detail.payment_status,
        "remaining": detail.remaining,
        "amount_in_words": {
            "fr": amount_in_words("fr", managie_domain::Centimes(detail.document.total_gross)),
            "ar": amount_in_words("ar", managie_domain::Centimes(detail.document.total_gross)),
        },
        "formatted": {
            "total_net": format_money_plain(MoneyLocale::Fr, detail.document.total_net),
            "total_tax": format_money_plain(MoneyLocale::Fr, detail.document.total_tax),
            "total_gross": format_money_plain(MoneyLocale::Fr, detail.document.total_gross),
        },
        "legal_mentions_template": [
            "Mentions légales obligatoires à valider par l'expert-comptable avant impression.",
        ],
    });
    Ok(Json(body))
}

#[allow(dead_code)]
fn _bytes(_: Bytes) {}
