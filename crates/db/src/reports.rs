//! Reports: period summary, TVA by rate, stock valuation, ageing, and CSV exports.

use crate::catalog::{stock_levels, to_domain_tax_rates};
use crate::catalog::list_tax_rates;
use crate::documents::{UnpaidInvoice, unpaid_invoices};
use crate::models::StockLevel;
use chrono::{DateTime, NaiveDate, Utc};
use managie_domain::csv::to_csv;
use managie_domain::money::{MoneyLocale, format_money_plain};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection, Row};
use utoipa::ToSchema;

/// Daily sales series point.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct DailyPoint {
    /// Casablanca date (`YYYY-MM-DD`).
    pub day: String,
    /// Number of sales.
    pub sales_count: i64,
    /// Gross total.
    pub total: i64,
    /// Net total.
    pub net: i64,
    /// Tax total.
    pub tax: i64,
}

/// Payment method total.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct MethodSummary {
    /// Method.
    pub method: String,
    /// Number of tenders.
    pub count: i64,
    /// Amount.
    pub amount: i64,
}

/// Top product row.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct TopProduct {
    /// Product name.
    pub name: String,
    /// Quantity in thousandths.
    pub quantity_milli: i64,
    /// Gross revenue.
    pub revenue_gross: i64,
    /// Net revenue.
    pub revenue_net: i64,
    /// Estimated margin (net - purchase cost of quantity).
    pub margin: i64,
}

/// Period summary report.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct SummaryReport {
    /// Start of period.
    pub from: DateTime<Utc>,
    /// End of period (exclusive).
    pub to: DateTime<Utc>,
    /// Number of sales.
    pub sales_count: i64,
    /// Total net (HT).
    pub total_net: i64,
    /// Total tax.
    pub total_tax: i64,
    /// Total gross (TTC).
    pub total_gross: i64,
    /// Total paid.
    pub total_paid: i64,
    /// Daily series.
    pub daily: Vec<DailyPoint>,
    /// Totals by payment method.
    pub by_method: Vec<MethodSummary>,
    /// Top products.
    pub top_products: Vec<TopProduct>,
}

/// TVA line per rate.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct TvaLine {
    /// Effective rate in basis points.
    pub tax_bp: i32,
    /// Tax rate id.
    pub tax_rate_id: String,
    /// Net amount.
    pub net: i64,
    /// Tax amount.
    pub tax: i64,
    /// Gross amount.
    pub gross: i64,
    /// Number of sale lines.
    pub line_count: i64,
}

/// TVA report.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct TvaReport {
    /// Start of period.
    pub from: DateTime<Utc>,
    /// End of period (exclusive).
    pub to: DateTime<Utc>,
    /// Lines per rate.
    pub lines: Vec<TvaLine>,
    /// Total net.
    pub total_net: i64,
    /// Total tax.
    pub total_tax: i64,
    /// Total gross.
    pub total_gross: i64,
}

/// Stock valuation report.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ValuationReport {
    /// Stock levels with CMUP.
    pub items: Vec<StockLevel>,
    /// Total quantity value in centimes.
    pub total_value: i64,
    /// Number of products.
    pub product_count: i64,
    /// Number of low-stock products.
    pub low_stock_count: i64,
    /// Number of negative-stock products.
    pub negative_count: i64,
}

/// Ageing bucket row.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct AgeingCustomer {
    /// Customer id.
    pub customer_id: Option<uuid::Uuid>,
    /// Customer name.
    pub customer_name: Option<String>,
    /// Not yet due.
    pub current: i64,
    /// 1-30 days overdue.
    pub days_1_30: i64,
    /// 31-60 days overdue.
    pub days_31_60: i64,
    /// 61+ days overdue.
    pub days_61_plus: i64,
    /// Total due.
    pub total: i64,
}

/// Ageing report.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct AgeingReport {
    /// As-of date.
    pub as_of: NaiveDate,
    /// Per-customer buckets.
    pub customers: Vec<AgeingCustomer>,
    /// Total not yet due.
    pub total_current: i64,
    /// Total 1-30.
    pub total_days_1_30: i64,
    /// Total 31-60.
    pub total_days_31_60: i64,
    /// Total 61+.
    pub total_days_61_plus: i64,
    /// Grand total.
    pub total: i64,
    /// Unpaid invoices detail.
    pub invoices: Vec<UnpaidInvoice>,
}

/// Period summary of sales.
pub async fn summary(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    from: DateTime<Utc>,
    to: DateTime<Utc>,
) -> Result<SummaryReport, sqlx::Error> {
    let totals = sqlx::query(
        "SELECT COUNT(*)::bigint AS sales_count, COALESCE(SUM(subtotal),0)::bigint AS total_net,
                COALESCE(SUM(tax),0)::bigint AS total_tax, COALESCE(SUM(total),0)::bigint AS total_gross,
                COALESCE(SUM(paid),0)::bigint AS total_paid
         FROM sales WHERE business_id = $1 AND at >= $2 AND at < $3",
    )
    .bind(business_id)
    .bind(from)
    .bind(to)
    .fetch_one(&mut *conn)
    .await?;
    let daily = sqlx::query_as::<_, DailyPoint>(
        "SELECT to_char((at AT TIME ZONE 'Africa/Casablanca')::date, 'YYYY-MM-DD') AS day,
                COUNT(*)::bigint AS sales_count, COALESCE(SUM(total),0)::bigint AS total,
                COALESCE(SUM(subtotal),0)::bigint AS net, COALESCE(SUM(tax),0)::bigint AS tax
         FROM sales WHERE business_id = $1 AND at >= $2 AND at < $3
         GROUP BY 1 ORDER BY 1",
    )
    .bind(business_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *conn)
    .await?;
    let by_method = sqlx::query_as::<_, MethodSummary>(
        "SELECT sp.method, COUNT(*)::bigint AS count, COALESCE(SUM(sp.amount),0)::bigint AS amount
         FROM sale_payments sp JOIN sales s ON s.business_id = sp.business_id AND s.id = sp.sale_id
         WHERE sp.business_id = $1 AND s.at >= $2 AND s.at < $3
         GROUP BY sp.method ORDER BY amount DESC",
    )
    .bind(business_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *conn)
    .await?;
    let top_products = sqlx::query_as::<_, TopProduct>(
        "SELECT l.name, COALESCE(SUM(l.quantity_milli),0)::bigint AS quantity_milli,
                COALESCE(SUM(l.gross),0)::bigint AS revenue_gross,
                COALESCE(SUM(l.net),0)::bigint AS revenue_net,
                COALESCE(SUM(l.net - ROUND(COALESCE(p.purchase_price,0)::numeric * l.quantity_milli::numeric / 1000.0)),0)::bigint AS margin
         FROM sale_lines l
         JOIN sales s ON s.business_id = l.business_id AND s.id = l.sale_id
         LEFT JOIN products p ON p.business_id = l.business_id AND p.id = l.product_id
         WHERE l.business_id = $1 AND s.at >= $2 AND s.at < $3
         GROUP BY l.name ORDER BY revenue_gross DESC LIMIT 10",
    )
    .bind(business_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *conn)
    .await?;
    Ok(SummaryReport {
        from,
        to,
        sales_count: totals.get("sales_count"),
        total_net: totals.get("total_net"),
        total_tax: totals.get("total_tax"),
        total_gross: totals.get("total_gross"),
        total_paid: totals.get("total_paid"),
        daily,
        by_method,
        top_products,
    })
}

/// TVA by rate for a period (based on sale lines).
pub async fn tva_report(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    from: DateTime<Utc>,
    to: DateTime<Utc>,
) -> Result<TvaReport, sqlx::Error> {
    let lines = sqlx::query_as::<_, TvaLine>(
        "SELECT tax_bp, tax_rate_id, COALESCE(SUM(net),0)::bigint AS net,
                COALESCE(SUM(tax),0)::bigint AS tax, COALESCE(SUM(gross),0)::bigint AS gross,
                COUNT(*)::bigint AS line_count
         FROM (
           SELECT l.tax_bp, l.tax_rate_id, l.net, l.tax, l.gross
           FROM sale_lines l JOIN sales s ON s.business_id = l.business_id AND s.id = l.sale_id
           WHERE l.business_id = $1 AND s.at >= $2 AND s.at < $3
           UNION ALL
           SELECT l.tax_bp, l.tax_rate_id, -l.net, -l.tax, -l.gross
           FROM document_lines l JOIN documents d ON d.business_id = l.business_id AND d.id = l.document_id
           WHERE l.business_id = $1 AND d.doc_type = 'avoir' AND d.status = 'issued'
             AND d.issued_at >= $2 AND d.issued_at < $3
         ) x
         GROUP BY tax_bp, tax_rate_id ORDER BY tax_bp DESC",
    )
    .bind(business_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *conn)
    .await?;
    let total_net = lines.iter().map(|l| l.net).sum();
    let total_tax = lines.iter().map(|l| l.tax).sum();
    let total_gross = lines.iter().map(|l| l.gross).sum();
    Ok(TvaReport { from, to, lines, total_net, total_tax, total_gross })
}

/// Stock valuation (CMUP).
pub async fn valuation(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    allow_negative_stock: bool,
) -> Result<ValuationReport, sqlx::Error> {
    let items = stock_levels(conn, business_id, allow_negative_stock).await?;
    let total_value = items.iter().filter(|i| i.active).map(|i| i.value).sum();
    let product_count = items.iter().filter(|i| i.active).count() as i64;
    let low_stock_count = items.iter().filter(|i| i.low_stock).count() as i64;
    let negative_count = items.iter().filter(|i| i.negative).count() as i64;
    Ok(ValuationReport { items, total_value, product_count, low_stock_count, negative_count })
}

/// Ageing of customer invoices.
pub async fn ageing(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    today: NaiveDate,
) -> Result<AgeingReport, sqlx::Error> {
    let invoices = unpaid_invoices(conn, business_id, today).await?;
    let mut map: std::collections::BTreeMap<Option<uuid::Uuid>, AgeingCustomer> = std::collections::BTreeMap::new();
    for invoice in &invoices {
        let entry = map
            .entry(invoice.customer_id)
            .or_insert_with(|| AgeingCustomer {
                customer_id: invoice.customer_id,
                customer_name: invoice.customer_name.clone(),
                current: 0,
                days_1_30: 0,
                days_31_60: 0,
                days_61_plus: 0,
                total: 0,
            });
        if invoice.days_overdue <= 0 {
            entry.current += invoice.remaining;
        } else if invoice.days_overdue <= 30 {
            entry.days_1_30 += invoice.remaining;
        } else if invoice.days_overdue <= 60 {
            entry.days_31_60 += invoice.remaining;
        } else {
            entry.days_61_plus += invoice.remaining;
        }
        entry.total += invoice.remaining;
    }
    let customers: Vec<AgeingCustomer> = map.into_values().collect();
    Ok(AgeingReport {
        as_of: today,
        total_current: customers.iter().map(|c| c.current).sum(),
        total_days_1_30: customers.iter().map(|c| c.days_1_30).sum(),
        total_days_31_60: customers.iter().map(|c| c.days_31_60).sum(),
        total_days_61_plus: customers.iter().map(|c| c.days_61_plus).sum(),
        total: customers.iter().map(|c| c.total).sum(),
        customers,
        invoices,
    })
}

fn money(c: i64) -> String {
    format_money_plain(MoneyLocale::Fr, c)
}

/// CSV export of sale lines for accountants (formula-injection safe).
pub async fn export_sales_csv(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    from: DateTime<Utc>,
    to: DateTime<Utc>,
) -> Result<String, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT to_char(s.at AT TIME ZONE 'Africa/Casablanca', 'DD/MM/YYYY HH24:MI') AS date,
                s.ref AS sale_ref, s.payment_method, COALESCE(c.name, '') AS customer,
                l.name AS product, l.quantity_milli, l.unit_price, l.tax_bp, l.net, l.tax, l.gross, l.tax_mode
         FROM sale_lines l
         JOIN sales s ON s.business_id = l.business_id AND s.id = l.sale_id
         LEFT JOIN customers c ON c.business_id = s.business_id AND c.id = s.customer_id
         WHERE l.business_id = $1 AND s.at >= $2 AND s.at < $3
         ORDER BY s.at, s.id, l.id",
    )
    .bind(business_id)
    .bind(from)
    .bind(to)
    .fetch_all(&mut *conn)
    .await?;
    let mut csv_rows: Vec<Vec<String>> = vec![vec![
        "Date".into(), "Vente".into(), "Paiement".into(), "Client".into(), "Produit".into(),
        "Quantité".into(), "Prix unitaire (centimes)".into(), "TVA (bps)".into(), "HT (centimes)".into(),
        "TVA (centimes)".into(), "TTC (centimes)".into(), "Mode TVA".into(),
    ]];
    for row in rows {
        let qty: i64 = row.get("quantity_milli");
        csv_rows.push(vec![
            row.get("date"),
            row.get("sale_ref"),
            row.get("payment_method"),
            row.get("customer"),
            row.get("product"),
            format!("{}", qty as f64 / 1000.0),
            row.get::<i64, _>("unit_price").to_string(),
            row.get::<i32, _>("tax_bp").to_string(),
            row.get::<i64, _>("net").to_string(),
            row.get::<i64, _>("tax").to_string(),
            row.get::<i64, _>("gross").to_string(),
            row.get("tax_mode"),
        ]);
    }
    let mut out = to_csv(&csv_rows);
    out.push_str("\r\n");
    Ok(out)
}

/// CSV export of the TVA report.
pub async fn export_tva_csv(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    from: DateTime<Utc>,
    to: DateTime<Utc>,
) -> Result<String, sqlx::Error> {
    let report = tva_report(conn, business_id, from, to).await?;
    let rate_rows = list_tax_rates(conn, business_id).await?;
    let rates = to_domain_tax_rates(&rate_rows);
    let mut rows: Vec<Vec<String>> = vec![vec![
        "Taux".into(), "Net (centimes)".into(), "TVA (centimes)".into(), "TTC (centimes)".into(), "Lignes".into(),
    ]];
    for line in &report.lines {
        let label = rates
            .iter()
            .find(|r| r.rate_basis_points == line.tax_bp.max(0) as u32)
            .map(|r| r.label.clone())
            .unwrap_or_else(|| format!("{} %", line.tax_bp as f64 / 100.0));
        rows.push(vec![
            label,
            line.net.to_string(),
            line.tax.to_string(),
            line.gross.to_string(),
            line.line_count.to_string(),
        ]);
    }
    rows.push(vec![
        "TOTAL".into(),
        report.total_net.to_string(),
        report.total_tax.to_string(),
        report.total_gross.to_string(),
        String::new(),
    ]);
    let mut out = to_csv(&rows);
    out.push_str("\r\n");
    Ok(out)
}

/// CSV export of the ageing report.
pub async fn export_ageing_csv(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    today: NaiveDate,
) -> Result<String, sqlx::Error> {
    let report = ageing(conn, business_id, today).await?;
    let mut rows: Vec<Vec<String>> = vec![vec![
        "Client".into(), "Facture".into(), "Échéance".into(), "Total (DH)".into(), "Payé (DH)".into(),
        "Reste (DH)".into(), "Jours de retard".into(),
    ]];
    for inv in &report.invoices {
        rows.push(vec![
            inv.customer_name.clone().unwrap_or_else(|| "Client comptoir".to_string()),
            inv.number.clone().unwrap_or_default(),
            inv.due_date.map(|d| d.to_string()).unwrap_or_default(),
            money(inv.total_gross),
            money(inv.paid),
            money(inv.remaining),
            inv.days_overdue.to_string(),
        ]);
    }
    let mut out = to_csv(&rows);
    out.push_str("\r\n");
    Ok(out)
}

/// CSV export of stock valuation.
pub async fn export_stock_csv(
    conn: &mut PgConnection,
    business_id: uuid::Uuid,
    allow_negative_stock: bool,
) -> Result<String, sqlx::Error> {
    let report = valuation(conn, business_id, allow_negative_stock).await?;
    let mut rows: Vec<Vec<String>> = vec![vec![
        "Produit".into(), "SKU".into(), "Quantité".into(), "Unité".into(), "Prix achat (DH)".into(),
        "CMUP (DH)".into(), "Valeur (DH)".into(), "Stock mini".into(), "Alerte".into(),
    ]];
    for item in report.items.iter().filter(|i| i.active) {
        rows.push(vec![
            item.name.clone(),
            item.sku.clone(),
            format!("{}", item.quantity_milli as f64 / 1000.0),
            item.unit.clone(),
            money(item.purchase_price),
            money(item.average_cost),
            money(item.value),
            format!("{}", item.min_stock_milli as f64 / 1000.0),
            if item.low_stock { "oui".into() } else { "non".into() },
        ]);
    }
    let mut out = to_csv(&rows);
    out.push_str("\r\n");
    Ok(out)
}
