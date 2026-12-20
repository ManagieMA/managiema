//! Point-of-sale: sales with stock movements, split payments, invoices, and customer payments.

use crate::catalog::{list_tax_rates, to_domain_tax_rates};
use crate::documents::{self, PreparedLine};
use crate::models::{
    Business, Customer, DocumentDetail, Payment, PaymentAllocation, Sale, SaleDetail, SaleLine,
    SalePayment,
};
use crate::{audit, lock_business, record_sync_change};
use chrono::{DateTime, Utc};
use managie_domain::credit::allocate_payment;
use managie_domain::invoice::BusinessIdentity;
use managie_domain::money::{Centimes, QuantityMilli};
use managie_domain::credit::PaymentMethod;
use managie_domain::tax::{DocumentLineInput, TaxMode, compute_document, resolve_tax_rate};
use managie_domain::time::casablanca_date_key;
use serde::{Deserialize, Serialize};
use sqlx::{PgConnection, Row};
use utoipa::ToSchema;
use uuid::Uuid;

/// Sale line input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SaleLineInput {
    /// Product id.
    pub product_id: Uuid,
    /// Quantity in thousandths.
    pub quantity_milli: i64,
    /// Optional unit price override (centimes).
    #[serde(default)]
    pub unit_price: Option<i64>,
}

/// Tender input (one entry per payment method used).
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SalePaymentInput {
    /// Method.
    pub method: String,
    /// Amount tendered.
    pub amount: i64,
}

/// Sale creation input (used by REST and sync push).
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SaleInput {
    /// Optional client-generated id (offline sync).
    #[serde(default)]
    pub id: Option<Uuid>,
    /// Customer id (required for credit and invoices).
    #[serde(default)]
    pub customer_id: Option<Uuid>,
    /// Lines.
    pub lines: Vec<SaleLineInput>,
    /// Payments tendered (empty = credit sale for the customer).
    #[serde(default)]
    pub payments: Vec<SalePaymentInput>,
    /// Note.
    #[serde(default)]
    pub note: Option<String>,
    /// Force issuing an invoice even when fully paid.
    #[serde(default)]
    pub create_invoice: bool,
    /// Due date offset in days for the invoice (default 30).
    #[serde(default)]
    pub due_days: Option<i64>,
    /// Idempotency key (also accepted from the Idempotency-Key header).
    #[serde(default)]
    pub idempotency_key: Option<String>,
    /// Optional explicit sale time (offline).
    #[serde(default)]
    pub at: Option<DateTime<Utc>>,
    /// Optional client-generated pay-link token (22 base62 chars, offline credit ticket).
    #[serde(default)]
    pub pay_token: Option<String>,
}

/// Payment input.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PaymentInput {
    /// Optional client id.
    #[serde(default)]
    pub id: Option<Uuid>,
    /// Customer id.
    pub customer_id: Uuid,
    /// Amount in centimes.
    pub amount: i64,
    /// Method.
    pub method: String,
    /// Reference (cheque number...).
    #[serde(default)]
    pub reference: Option<String>,
    /// Note.
    #[serde(default)]
    pub note: Option<String>,
    /// Idempotency key.
    #[serde(default)]
    pub idempotency_key: Option<String>,
    /// Explicit time.
    #[serde(default)]
    pub at: Option<DateTime<Utc>>,
}

/// Payment result with allocations.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct PaymentResult {
    /// Payment row.
    pub payment: Payment,
    /// FIFO allocations.
    pub allocations: Vec<PaymentAllocation>,
    /// Customer balance after the payment.
    pub customer_balance: i64,
}

const SALE_COLUMNS: &str = "business_id, id, ref AS ref_, customer_id, cash_session_id, created_by, at,
    payment_method, subtotal, tax, total, paid, change_due, note";

fn method_str(m: PaymentMethod) -> &'static str {
    m.as_str()
}

async fn load_sale_lines(conn: &mut PgConnection, business_id: Uuid, sale_id: Uuid) -> Result<Vec<SaleLine>, sqlx::Error> {
    sqlx::query_as::<_, SaleLine>(
        "SELECT * FROM sale_lines WHERE business_id = $1 AND sale_id = $2 ORDER BY id",
    )
    .bind(business_id)
    .bind(sale_id)
    .fetch_all(conn)
    .await
}

async fn load_sale_payments(conn: &mut PgConnection, business_id: Uuid, sale_id: Uuid) -> Result<Vec<SalePayment>, sqlx::Error> {
    sqlx::query_as::<_, SalePayment>(
        "SELECT * FROM sale_payments WHERE business_id = $1 AND sale_id = $2 ORDER BY id",
    )
    .bind(business_id)
    .bind(sale_id)
    .fetch_all(conn)
    .await
}

/// Load a sale with lines, payments and linked invoice.
pub async fn get_sale(
    conn: &mut PgConnection,
    business_id: Uuid,
    sale_id: Uuid,
) -> Result<Option<SaleDetail>, sqlx::Error> {
    let query = format!("SELECT {SALE_COLUMNS} FROM sales WHERE business_id = $1 AND id = $2");
    let Some(sale) = sqlx::query_as::<_, Sale>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(sale_id)
        .fetch_optional(&mut *conn)
        .await?
    else {
        return Ok(None);
    };
    let lines = load_sale_lines(conn, business_id, sale_id).await?;
    let payments = load_sale_payments(conn, business_id, sale_id).await?;
    let invoice = sqlx::query_as::<_, (Uuid, Option<String>)>(
        "SELECT id, number FROM documents WHERE business_id = $1 AND sale_id = $2 AND doc_type = 'facture' ORDER BY created_at LIMIT 1",
    )
    .bind(business_id)
    .bind(sale_id)
    .fetch_optional(&mut *conn)
    .await?;
    let (invoice_id, invoice_number) = match invoice {
        Some((id, number)) => (Some(id), number),
        None => (None, None),
    };
    Ok(Some(SaleDetail {
        sale,
        lines,
        payments,
        invoice_id,
        invoice_number,
    }))
}

/// List recent sales.
pub async fn list_sales(
    conn: &mut PgConnection,
    business_id: Uuid,
    from: Option<DateTime<Utc>>,
    to: Option<DateTime<Utc>>,
    limit: i64,
) -> Result<Vec<SaleDetail>, sqlx::Error> {
    let query = format!(
        "SELECT {SALE_COLUMNS} FROM sales WHERE business_id = $1
         AND ($2::timestamptz IS NULL OR at >= $2)
         AND ($3::timestamptz IS NULL OR at < $3)
         ORDER BY at DESC, id DESC LIMIT $4"
    );
    let sales = sqlx::query_as::<_, Sale>(sqlx::AssertSqlSafe(query.as_str()))
        .bind(business_id)
        .bind(from)
        .bind(to)
        .bind(limit.clamp(1, 500))
        .fetch_all(&mut *conn)
        .await?;
    let mut out = Vec::with_capacity(sales.len());
    for sale in sales {
        if let Some(detail) = get_sale(conn, business_id, sale.id).await? {
            out.push(detail);
        }
    }
    Ok(out)
}

/// Create a sale. Caller must hold the business row lock in this transaction.
pub async fn create_sale_locked(
    conn: &mut PgConnection,
    business: &Business,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    input: &SaleInput,
) -> Result<Result<SaleDetail, String>, sqlx::Error> {
    if input.lines.is_empty() {
        return Ok(Err("at least one line is required".to_string()));
    }
    let idem = input
        .idempotency_key
        .clone()
        .or_else(|| input.id.map(|id| id.to_string()));
    if let Some(key) = &idem {
        let existing: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM sales WHERE business_id = $1 AND (idempotency_key = $2 OR ($3::uuid IS NOT NULL AND id = $3)) LIMIT 1",
        )
        .bind(business.id)
        .bind(key)
        .bind(input.id)
        .fetch_optional(&mut *conn)
        .await?;
        if let Some(sale_id) = existing {
            if let Some(detail) = get_sale(conn, business.id, sale_id).await? {
                return Ok(Ok(detail));
            }
        }
    }

    if let Some(token) = input.pay_token.as_deref() {
        let valid = token.len() == 22 && token.chars().all(|c| c.is_ascii_alphanumeric());
        if !valid {
            return Ok(Err("pay_token must be 22 base62 characters".to_string()));
        }
    }
    let at = input.at.unwrap_or(now);
    let date_key = casablanca_date_key(at);
    let rate_rows = list_tax_rates(conn, business.id).await?;
    let rates = to_domain_tax_rates(&rate_rows);
    let default_mode = TaxMode::parse(&business.default_tax_mode).unwrap_or(TaxMode::Ttc);

    // Resolve products and compute lines.
    struct Meta {
        product_id: Uuid,
        name: String,
        quantity_milli: i64,
        unit_price: i64,
        tax_rate_id: String,
        tax_mode: TaxMode,
        effective_bp: u32,
    }
    let mut metas: Vec<Meta> = Vec::with_capacity(input.lines.len());
    let mut domain_lines: Vec<DocumentLineInput> = Vec::with_capacity(input.lines.len());
    for (index, line) in input.lines.iter().enumerate() {
        if line.quantity_milli <= 0 {
            return Ok(Err(format!("line {}: quantity must be positive", index + 1)));
        }
        let Some(product) = sqlx::query_as::<_, crate::models::Product>(
            "SELECT * FROM products WHERE business_id = $1 AND id = $2",
        )
        .bind(business.id)
        .bind(line.product_id)
        .fetch_optional(&mut *conn)
        .await?
        else {
            return Ok(Err(format!("line {}: product not found", index + 1)));
        };
        let unit_price = line.unit_price.unwrap_or(product.sell_price);
        if unit_price < 0 {
            return Ok(Err(format!("line {}: price must be non-negative", index + 1)));
        }
        let mode = if business.subject_to_tva { default_mode } else { TaxMode::Exempt };
        let effective_bp = if mode == TaxMode::Exempt {
            0
        } else {
            match resolve_tax_rate(&rates, &product.tax_rate_id, &date_key) {
                Some(rate) if !rate.exempt => rate.rate_basis_points,
                Some(_) => 0,
                None => {
                    return Ok(Err(format!(
                        "line {}: tax rate '{}' not found for {date_key}",
                        index + 1,
                        product.tax_rate_id
                    )))
                }
            }
        };
        let line_id = Uuid::now_v7().to_string();
        domain_lines.push(DocumentLineInput {
            id: line_id,
            unit_price: Centimes(unit_price),
            quantity_milli: QuantityMilli(line.quantity_milli),
            tax_rate_basis_points: effective_bp,
            tax_mode: mode,
        });
        metas.push(Meta {
            product_id: product.id,
            name: product.name,
            quantity_milli: line.quantity_milli,
            unit_price,
            tax_rate_id: product.tax_rate_id,
            tax_mode: mode,
            effective_bp,
        });
    }
    let totals = match compute_document(&domain_lines) {
        Ok(t) => t,
        Err(e) => return Ok(Err(e.to_string())),
    };
    let sale_id = input.id.unwrap_or_else(Uuid::now_v7);
    let total = totals.total_gross.value();
    let subtotal = totals.total_net.value();
    let tax = totals.total_tax.value();

    // Validate tenders. Credit is derived server-side from the unpaid remainder so a
    // client-sent credit line can never invent debt. Stored tender rows are normalized
    // to the money actually kept (net of change) for exact cash/report totals.
    let mut non_credit_tenders: Vec<(String, i64)> = Vec::new();
    let mut tendered = 0_i64;
    for payment in &input.payments {
        let method = match PaymentMethod::parse(&payment.method) {
            Ok(m) => m,
            Err(e) => return Ok(Err(e.to_string())),
        };
        if payment.amount < 0 {
            return Ok(Err("payment amount must be non-negative".to_string()));
        }
        if payment.amount == 0 || method == PaymentMethod::Credit {
            continue;
        }
        tendered = tendered.saturating_add(payment.amount);
        non_credit_tenders.push((method_str(method).to_string(), payment.amount));
    }
    let applied = tendered.min(total);
    let change_due = (tendered - applied).max(0);
    let credit_due = (total - applied).max(0);
    let has_credit = credit_due > 0;
    // Change is handed back in cash first, then from other tenders if needed.
    let mut change_left = change_due;
    if change_left > 0 {
        for (method, amount) in non_credit_tenders.iter_mut().filter(|(m, _)| m == "cash") {
            let cut = (*amount).min(change_left);
            *amount -= cut;
            change_left -= cut;
        }
        for (_, amount) in non_credit_tenders.iter_mut() {
            if change_left == 0 {
                break;
            }
            let cut = (*amount).min(change_left);
            *amount -= cut;
            change_left -= cut;
        }
    }
    let mut tender_rows: Vec<(String, i64)> = non_credit_tenders
        .into_iter()
        .filter(|(_, amount)| *amount > 0)
        .collect();
    if credit_due > 0 {
        tender_rows.push(("credit".to_string(), credit_due));
    }
    if has_credit && input.customer_id.is_none() {
        return Ok(Err("a customer is required for credit sales".to_string()));
    }
    let invoice_needed = has_credit || input.create_invoice;
    if invoice_needed && input.customer_id.is_none() {
        return Ok(Err("a customer is required to issue an invoice".to_string()));
    }
    let customer = match input.customer_id {
        Some(cid) => match sqlx::query_as::<_, Customer>(
            "SELECT business_id, id, name, name_ar, ice, if_number, rc, address, city, phone, email, credit_limit,
                    payment_terms_days, notes, is_active, created_at, updated_at FROM customers WHERE business_id = $1 AND id = $2",
        )
        .bind(business.id)
        .bind(cid)
        .fetch_optional(&mut *conn)
        .await?
        {
            Some(c) => Some(c),
            None => return Ok(Err("customer not found".to_string())),
        },
        None => None,
    };

    // Credit policy: `off` refuses credit, `block` enforces the customer's credit limit (0 = no limit).
    if credit_due > 0 {
        let Some(customer) = customer.as_ref() else {
            return Ok(Err("a customer is required for credit sales".to_string()));
        };
        match business.credit_policy.as_str() {
            "off" => return Ok(Err("credit sales are disabled for this business".to_string())),
            "warn" => {}
            _ => {
                if customer.credit_limit > 0 {
                    let balance = customer_balance(conn, business.id, customer.id).await?;
                    if balance.saturating_add(credit_due) > customer.credit_limit {
                        return Ok(Err(format!(
                            "credit limit exceeded for {}: outstanding {} + new credit {} is above the limit of {}",
                            customer.name, balance, credit_due, customer.credit_limit
                        )));
                    }
                }
            }
        }
    }

    // Sale reference and open cash session. Include the Casablanca year so the yearly
    // counter reset can never collide with a previous year's reference.
    let parts = managie_domain::time::casablanca_parts(at);
    let seq = match documents::next_counter(conn, business.id, "sale_ref", parts.year).await {
        Ok(s) => s,
        Err(e) => return Err(e),
    };
    let sale_ref = format!("V-{}-{}", parts.year, 1000 + seq);
    let open_session: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM cash_sessions WHERE business_id = $1 AND status = 'open' LIMIT 1",
    )
    .bind(business.id)
    .fetch_optional(&mut *conn)
    .await?;

    let non_credit_methods: Vec<&str> = tender_rows
        .iter()
        .filter(|(m, _)| m != "credit")
        .map(|(m, _)| m.as_str())
        .collect();
    let payment_summary = if has_credit && applied == 0 {
        "credit".to_string()
    } else if has_credit || non_credit_methods.len() > 1 {
        "mixed".to_string()
    } else {
        non_credit_methods
            .first()
            .map(|s| (*s).to_string())
            .unwrap_or_else(|| "cash".to_string())
    };

    sqlx::query(
        "INSERT INTO sales (business_id, id, ref, customer_id, cash_session_id, created_by, at, payment_method,
             subtotal, tax, total, paid, change_due, note, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)",
    )
    .bind(business.id)
    .bind(sale_id)
    .bind(&sale_ref)
    .bind(input.customer_id)
    .bind(open_session)
    .bind(actor)
    .bind(at)
    .bind(&payment_summary)
    .bind(subtotal)
    .bind(tax)
    .bind(total)
    .bind(applied)
    .bind(change_due)
    .bind(&input.note)
    .bind(&idem)
    .execute(&mut *conn)
    .await?;

    let mut computed_lines: Vec<SaleLine> = Vec::with_capacity(metas.len());
    for (index, computed) in totals.lines.iter().enumerate() {
        let meta = &metas[index];
        let line = SaleLine {
            business_id: business.id,
            sale_id,
            id: Uuid::parse_str(&computed.id).unwrap_or_else(|_| Uuid::now_v7()),
            product_id: Some(meta.product_id),
            name: meta.name.clone(),
            quantity_milli: meta.quantity_milli,
            unit_price: meta.unit_price,
            tax_rate_id: meta.tax_rate_id.clone(),
            tax_bp: meta.effective_bp as i32,
            tax_mode: meta.tax_mode.as_str().to_string(),
            net: computed.net.value(),
            tax: computed.tax.value(),
            gross: computed.gross.value(),
        };
        sqlx::query(
            "INSERT INTO sale_lines (business_id, sale_id, id, product_id, name, quantity_milli, unit_price,
                 tax_rate_id, tax_bp, tax_mode, net, tax, gross)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
        )
        .bind(business.id)
        .bind(sale_id)
        .bind(line.id)
        .bind(line.product_id)
        .bind(&line.name)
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
        // Append-only stock movement (sale).
        let movement_id = Uuid::now_v7();
        let inserted = sqlx::query(
            "INSERT INTO stock_movements (business_id, id, product_id, at, kind, quantity_milli, reference, idempotency_key)
             VALUES ($1,$2,$3,$4,'sale',$5,$6,$7) ON CONFLICT DO NOTHING",
        )
        .bind(business.id)
        .bind(movement_id)
        .bind(meta.product_id)
        .bind(at)
        .bind(-meta.quantity_milli)
        .bind(&sale_ref)
        .bind(format!("sale:{sale_id}:{}", line.id))
        .execute(&mut *conn)
        .await?;
        if inserted.rows_affected() > 0 {
            let movement_payload = serde_json::json!({
                "id": movement_id, "product_id": meta.product_id, "at": at, "kind": "sale",
                "quantity_milli": -meta.quantity_milli, "reference": sale_ref
            });
            record_sync_change(conn, business.id, "stock_movement", Some(movement_id), "create", &movement_payload).await?;
        }
        computed_lines.push(line);
    }

    // Tender rows.
    for (method, amount) in &tender_rows {
        sqlx::query(
            "INSERT INTO sale_payments (business_id, sale_id, id, method, amount) VALUES ($1,$2,$3,$4,$5)",
        )
        .bind(business.id)
        .bind(sale_id)
        .bind(Uuid::now_v7())
        .bind(method)
        .bind(amount)
        .execute(&mut *conn)
        .await?;
    }

    // Negative stock policy.
    if !business.allow_negative_stock {
        let product_ids: Vec<Uuid> = metas.iter().map(|m| m.product_id).collect();
        if let Some(product) = crate::catalog::check_negative_stock(conn, business.id, &product_ids).await? {
            return Ok(Err(format!("negative stock is not allowed for product {product}")));
        }
    }

    // Offline credit ticket with a client-generated pay token: register the link now.
    if credit_due > 0 {
        if let Some(token) = input.pay_token.as_deref().filter(|t| !t.is_empty()) {
            let hash = crate::pay::hash_token(token);
            crate::pay::register_link_for_new_sale(conn, business.id, sale_id, &hash).await?;
        }
    }

    // Invoice + customer payment allocation when needed.
    if invoice_needed {
        let customer = customer.expect("validated customer");
        let due_days = input.due_days.unwrap_or(30);
        let invoice = documents::create_invoice_from_sale(
            conn,
            business,
            actor,
            at,
            sale_id,
            customer.id,
            &computed_lines,
            due_days,
        )
        .await?;
        match invoice {
            Ok(detail) => {
                if applied > 0 {
                    let payment_id = Uuid::now_v7();
                    let primary_method = non_credit_methods
                        .first()
                        .map(|s| (*s).to_string())
                        .unwrap_or_else(|| "cash".to_string());
                    sqlx::query(
                        "INSERT INTO payments (business_id, id, customer_id, amount, method, at, note, created_by, idempotency_key)
                         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
                    )
                    .bind(business.id)
                    .bind(payment_id)
                    .bind(customer.id)
                    .bind(applied)
                    .bind(&primary_method)
                    .bind(at)
                    .bind(format!("Paiement vente {sale_ref}"))
                    .bind(actor)
                    .bind(format!("sale-payment:{sale_id}"))
                    .execute(&mut *conn)
                    .await?;
                    sqlx::query(
                        "INSERT INTO payment_allocations (business_id, payment_id, document_id, amount)
                         VALUES ($1,$2,$3,$4)",
                    )
                    .bind(business.id)
                    .bind(payment_id)
                    .bind(detail.document.id)
                    .bind(applied)
                    .execute(&mut *conn)
                    .await?;
                    audit(
                        conn,
                        business.id,
                        actor,
                        "payment.received",
                        "payment",
                        Some(&payment_id.to_string()),
                        &serde_json::json!({"amount": applied, "method": primary_method, "invoice": detail.document.number}),
                    )
                    .await?;
                }
            }
            Err(message) => return Ok(Err(message)),
        }
    }

    audit(
        conn,
        business.id,
        actor,
        "sale.created",
        "sale",
        Some(&sale_id.to_string()),
        &serde_json::json!({"ref": sale_ref, "total": total, "invoice": invoice_needed}),
    )
    .await?;
    let detail = get_sale(conn, business.id, sale_id).await?;
    if let Some(d) = &detail {
        record_sync_change(conn, business.id, "sale", Some(sale_id), "create", &crate::json_value(d)).await?;
    }
    Ok(match detail {
        Some(d) => Ok(d),
        None => Err("sale not found after insert".to_string()),
    })
}

/// Record a customer payment and allocate it FIFO to issued invoices.
pub async fn record_payment_locked(
    conn: &mut PgConnection,
    business_id: Uuid,
    actor: Option<Uuid>,
    now: DateTime<Utc>,
    input: &PaymentInput,
) -> Result<Result<PaymentResult, String>, sqlx::Error> {
    let _business = lock_business(conn, business_id).await?;
    let idem = input
        .idempotency_key
        .clone()
        .or_else(|| input.id.map(|id| id.to_string()));
    if let Some(key) = &idem {
        let existing: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM payments WHERE business_id = $1 AND (idempotency_key = $2 OR ($3::uuid IS NOT NULL AND id = $3)) LIMIT 1",
        )
        .bind(business_id)
        .bind(key)
        .bind(input.id)
        .fetch_optional(&mut *conn)
        .await?;
        if let Some(payment_id) = existing {
            let payment = sqlx::query_as::<_, Payment>(
                "SELECT business_id, id, customer_id, amount, method, at, reference, note, cash_session_id, created_by FROM payments WHERE business_id = $1 AND id = $2",
            )
            .bind(business_id)
            .bind(payment_id)
            .fetch_one(&mut *conn)
            .await?;
            let allocations = sqlx::query_as::<_, PaymentAllocation>(
                "SELECT * FROM payment_allocations WHERE business_id = $1 AND payment_id = $2",
            )
            .bind(business_id)
            .bind(payment_id)
            .fetch_all(&mut *conn)
            .await?;
            let balance = customer_balance(conn, business_id, input.customer_id).await?;
            return Ok(Ok(PaymentResult { payment, allocations, customer_balance: balance }));
        }
    }
    if input.amount <= 0 {
        return Ok(Err("payment amount must be positive".to_string()));
    }
    let method = match PaymentMethod::parse(&input.method) {
        Ok(m) if m != PaymentMethod::Credit => m,
        Ok(_) => return Ok(Err("use a real payment method to receive a payment".to_string())),
        Err(e) => return Ok(Err(e.to_string())),
    };
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM customers WHERE business_id = $1 AND id = $2)",
    )
    .bind(business_id)
    .bind(input.customer_id)
    .fetch_one(&mut *conn)
    .await?;
    if !exists {
        return Ok(Err("customer not found".to_string()));
    }
    let balances = documents::customer_invoice_balances(conn, business_id, input.customer_id).await?;
    let allocation = match allocate_payment(&balances, Centimes(input.amount)) {
        Ok(a) => a,
        Err(e) => return Ok(Err(e.to_string())),
    };
    if allocation.unallocated.value() > 0 {
        return Ok(Err("payment exceeds the customer's outstanding balance".to_string()));
    }
    let at = input.at.unwrap_or(now);
    let payment_id = input.id.unwrap_or_else(Uuid::now_v7);
    // Cash received from a customer belongs to the open cash session so the Z report includes it.
    let cash_session: Option<Uuid> = if method == PaymentMethod::Cash {
        sqlx::query_scalar(
            "SELECT id FROM cash_sessions WHERE business_id = $1 AND status = 'open' LIMIT 1",
        )
        .bind(business_id)
        .fetch_optional(&mut *conn)
        .await?
    } else {
        None
    };
    sqlx::query(
        "INSERT INTO payments (business_id, id, customer_id, amount, method, at, reference, note, cash_session_id, created_by, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    )
    .bind(business_id)
    .bind(payment_id)
    .bind(input.customer_id)
    .bind(input.amount)
    .bind(method.as_str())
    .bind(at)
    .bind(&input.reference)
    .bind(&input.note)
    .bind(cash_session)
    .bind(actor)
    .bind(&idem)
    .execute(&mut *conn)
    .await?;
    let mut allocations = Vec::new();
    for alloc in &allocation.allocations {
        let document_id = Uuid::parse_str(&alloc.invoice_id).map_err(|e| sqlx::Error::Protocol(e.to_string()))?;
        sqlx::query(
            "INSERT INTO payment_allocations (business_id, payment_id, document_id, amount)
             VALUES ($1,$2,$3,$4)",
        )
        .bind(business_id)
        .bind(payment_id)
        .bind(document_id)
        .bind(alloc.amount.value())
        .execute(&mut *conn)
        .await?;
        allocations.push(PaymentAllocation {
            business_id,
            payment_id,
            document_id,
            amount: alloc.amount.value(),
        });
    }
    let payment = sqlx::query_as::<_, Payment>(
        "SELECT business_id, id, customer_id, amount, method, at, reference, note, cash_session_id, created_by FROM payments WHERE business_id = $1 AND id = $2",
    )
    .bind(business_id)
    .bind(payment_id)
    .fetch_one(&mut *conn)
    .await?;
    audit(
        conn,
        business_id,
        actor,
        "payment.received",
        "payment",
        Some(&payment_id.to_string()),
        &serde_json::json!({"amount": input.amount, "method": method.as_str(), "customer_id": input.customer_id}),
    )
    .await?;
    let result = PaymentResult {
        payment,
        allocations,
        customer_balance: customer_balance(conn, business_id, input.customer_id).await?,
    };
    record_sync_change(conn, business_id, "payment", Some(payment_id), "create", &crate::json_value(&result)).await?;
    Ok(Ok(result))
}

/// Current outstanding balance of a customer.
pub async fn customer_balance(
    conn: &mut PgConnection,
    business_id: Uuid,
    customer_id: Uuid,
) -> Result<i64, sqlx::Error> {
    let row = sqlx::query(
        "SELECT COALESCE(SUM(GREATEST(d.total_gross
             - COALESCE((SELECT SUM(pa.amount) FROM payment_allocations pa
                 WHERE pa.business_id = d.business_id AND pa.document_id = d.id), 0)
             - COALESCE((SELECT SUM(cn.total_gross) FROM documents cn
                 WHERE cn.business_id = d.business_id AND cn.parent_id = d.id AND cn.doc_type = 'avoir' AND cn.status = 'issued'), 0)
             , 0)), 0)::bigint AS balance
         FROM documents d
         WHERE d.business_id = $1 AND d.customer_id = $2 AND d.doc_type = 'facture' AND d.status = 'issued'",
    )
    .bind(business_id)
    .bind(customer_id)
    .fetch_one(conn)
    .await?;
    Ok(row.get("balance"))
}

/// List payments (newest first).
pub async fn list_payments(
    conn: &mut PgConnection,
    business_id: Uuid,
    customer_id: Option<Uuid>,
    limit: i64,
) -> Result<Vec<Payment>, sqlx::Error> {
    sqlx::query_as::<_, Payment>(
        "SELECT business_id, id, customer_id, amount, method, at, reference, note, cash_session_id, created_by
         FROM payments WHERE business_id = $1 AND ($2::uuid IS NULL OR customer_id = $2)
         ORDER BY at DESC, id DESC LIMIT $3",
    )
    .bind(business_id)
    .bind(customer_id)
    .bind(limit.clamp(1, 500))
    .fetch_all(conn)
    .await
}

/// Rows for the POS ticket print payload (seller identity + payload).
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SaleTicket {
    /// Sale detail.
    pub sale: SaleDetail,
    /// Seller identity snapshot for printing.
    #[schema(value_type = Object)]
    pub seller: BusinessIdentity,
    /// Invoice detail when issued.
    pub invoice: Option<DocumentDetail>,
    /// Amount still due on this ticket (server derived, includes online payments).
    pub amount_due: i64,
    /// Payments received online or confirmed by the owner for this ticket.
    pub ticket_payments: Vec<crate::pay::TicketPayment>,
    /// Active pay link (when one exists); the plaintext token is never returned here.
    pub pay_link: Option<crate::pay::PayLinkView>,
}

/// Resolve a sale ticket payload with invoice detail.
pub async fn get_sale_ticket(
    conn: &mut PgConnection,
    business: &Business,
    sale_id: Uuid,
) -> Result<Option<SaleTicket>, sqlx::Error> {
    let Some(sale) = get_sale(conn, business.id, sale_id).await? else {
        return Ok(None);
    };
    let invoice = match sale.invoice_id {
        Some(id) => documents::get_document(conn, business.id, id).await?,
        None => None,
    };
    let amount_due = crate::pay::sale_due(conn, business.id, sale_id).await?.unwrap_or(0);
    let ticket_payments = crate::pay::list_ticket_payments(conn, business.id, Some(sale_id), None, 100).await?;
    let pay_link = match crate::pay::active_link(conn, business.id, sale_id).await? {
        Some(link) => Some(crate::pay::PayLinkView {
            id: link.id,
            sale_id: link.sale_id,
            status: link.status,
            amount_due,
            created_at: link.created_at,
            revoked_at: link.revoked_at,
        }),
        None => None,
    };
    Ok(Some(SaleTicket {
        sale,
        seller: documents::identity_from_business(business),
        invoice,
        amount_due,
        ticket_payments,
        pay_link,
    }))
}
