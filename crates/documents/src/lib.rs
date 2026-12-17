//! Minimal, dependency-free PDF 1.4 writer for invoices and receipts.
//!
//! Renders Latin text (French/English) with the built-in Helvetica fonts.
//! Arabic shaping requires an embedded shaping-capable font and is not
//! implemented yet; the structured JSON export keeps the Arabic data.

#![forbid(unsafe_code)]
#![deny(missing_docs)]

use managie_domain::invoice::{BusinessIdentity, DocumentType, Party};
use managie_domain::money::{format_money_plain, quantity_label, MoneyLocale};
use managie_domain::words::amount_in_words;

/// One printed line on the document.
#[derive(Debug, Clone)]
pub struct PdfLine {
    /// Description (product name).
    pub description: String,
    /// Quantity in thousandths.
    pub quantity_milli: i64,
    /// Unit price in centimes.
    pub unit_price: i64,
    /// VAT rate label (`TVA 20 %`, `Exonéré`).
    pub tax_label: String,
    /// Net (HT) amount in centimes.
    pub net: i64,
    /// Tax amount in centimes.
    pub tax: i64,
    /// Gross (TTC) amount in centimes.
    pub gross: i64,
}

/// Tax bucket printed in the totals section.
#[derive(Debug, Clone)]
pub struct PdfTaxBucket {
    /// Rate label.
    pub label: String,
    /// Net amount in centimes.
    pub net: i64,
    /// Tax amount in centimes.
    pub tax: i64,
}

/// All data needed to render a document PDF.
#[derive(Debug, Clone)]
pub struct PdfInvoice {
    /// Document type.
    pub doc_type: DocumentType,
    /// Document number (may be `BROUILLON` for drafts).
    pub number: String,
    /// Issue date `dd/MM/yyyy`.
    pub issue_date: String,
    /// Due date `dd/MM/yyyy` when relevant.
    pub due_date: Option<String>,
    /// Seller legal identity.
    pub seller: BusinessIdentity,
    /// Buyer identity.
    pub buyer: Option<Party>,
    /// Lines.
    pub lines: Vec<PdfLine>,
    /// VAT buckets.
    pub tax_buckets: Vec<PdfTaxBucket>,
    /// Total net (HT).
    pub total_net: i64,
    /// Total tax (TVA).
    pub total_tax: i64,
    /// Total gross (TTC).
    pub total_gross: i64,
    /// Payment terms text.
    pub payment_terms: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// True when the business is not subject to TVA.
    pub tax_exempt_mention: bool,
    /// Optional label for amount already paid (documents with payments).
    pub paid: Option<i64>,
    /// Optional remaining amount.
    pub remaining: Option<i64>,
}

fn sanitize_text(input: &str) -> String {
    input
        .chars()
        .map(|c| match c {
            '(' | ')' | '\\' => ' ',
            c if c.is_ascii() => c,
            '\u{2019}' | '\u{2018}' => '\'',
            '\u{201c}' | '\u{201d}' => '"',
            '\u{2013}' | '\u{2014}' => '-',
            '\u{00a0}' | '\u{202f}' => ' ',
            c if c == 'é' || c == 'è' || c == 'ê' || c == 'à' || c == 'ç' || c == 'ô' || c == 'û' || c == 'î' || c == 'É' => c,
            _ => ' ',
        })
        .collect()
}

fn escape_pdf_text(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace('(', "\\(")
        .replace(')', "\\)")
}

fn truncate_chars(input: &str, max: usize) -> String {
    if input.chars().count() <= max {
        input.to_string()
    } else {
        format!("{}...", input.chars().take(max.saturating_sub(3)).collect::<String>())
    }
}

fn money(centimes: i64) -> String {
    format_money_plain(MoneyLocale::Fr, centimes)
}

struct PageWriter {
    content: String,
    y: f32,
}

impl PageWriter {
    fn new() -> Self {
        Self {
            content: String::new(),
            y: 802.0,
        }
    }

    fn text_at(&mut self, x: f32, y: f32, size: f32, bold: bool, text: &str) {
        let font = if bold { "/F2" } else { "/F1" };
        self.content.push_str(&format!(
            "BT {font} {size} Tf {x} {y} Td ({}) Tj ET\n",
            escape_pdf_text(&sanitize_text(text))
        ));
    }

    fn line(&mut self, x1: f32, y: f32, x2: f32, width: f32) {
        self.content.push_str(&format!(
            "0.88 0.89 0.94 RG {width} w {x1} {y} m {x2} {y} l S\n"
        ));
    }

    fn ensure_space(&mut self, needed: f32, pages: &mut Vec<PageWriter>) {
        if self.y - needed < 56.0 {
            let next = PageWriter::new();
            let old = std::mem::replace(self, next);
            pages.push(old);
        }
    }
}

/// Render the invoice/receipt as PDF bytes.
#[must_use]
pub fn render_invoice_pdf(inv: &PdfInvoice) -> Vec<u8> {
    let mut pages: Vec<PageWriter> = Vec::new();
    let mut page = PageWriter::new();
    let left = 40.0_f32;
    let right = 555.0_f32;

    // Header: brand + title + number
    page.text_at(left, page.y, 18.0, true, &inv.seller.name);
    let title = match inv.doc_type {
        DocumentType::Facture => "FACTURE",
        DocumentType::Avoir => "FACTURE D'AVOIR",
        DocumentType::Devis => "DEVIS",
        DocumentType::Commande => "BON DE COMMANDE",
        DocumentType::Bl => "BON DE LIVRAISON",
        DocumentType::Ticket => "TICKET DE CAISSE",
    };
    page.text_at(430.0, page.y, 16.0, true, title);
    page.y -= 20.0;
    let legal_line = [
        inv.seller.legal_form.as_deref().unwrap_or(""),
        inv.seller.capital.as_deref().map(|c| format!("Capital {c}")).unwrap_or_default().as_str(),
    ]
    .into_iter()
    .filter(|s| !s.is_empty())
    .collect::<Vec<_>>()
    .join(" - ");
    if !legal_line.is_empty() {
        page.text_at(left, page.y, 9.0, false, &legal_line);
    }
    page.text_at(430.0, page.y, 10.0, true, &format!("N° {}", inv.number));
    page.y -= 14.0;
    if let Some(addr) = &inv.seller.address {
        let city = inv.seller.city.as_deref().unwrap_or("");
        page.text_at(left, page.y, 9.0, false, &format!("{addr} {city}"));
    }
    page.text_at(430.0, page.y, 9.0, false, &format!("Date: {}", inv.issue_date));
    page.y -= 12.0;
    if let Some(ice) = &inv.seller.ice {
        page.text_at(left, page.y, 9.0, false, &format!("ICE: {ice}"));
    }
    if let Some(due) = &inv.due_date {
        page.text_at(430.0, page.y, 9.0, false, &format!("Échéance: {due}"));
    }
    page.y -= 12.0;
    let seller_ids: Vec<String> = [
        inv.seller.if_number.as_ref().map(|v| format!("IF: {v}")),
        inv.seller.rc.as_ref().map(|v| match &inv.seller.rc_tribunal {
            Some(t) => format!("RC: {v} ({t})"),
            None => format!("RC: {v}"),
        }),
        inv.seller.patente.as_ref().map(|v| format!("Patente: {v}")),
        inv.seller.cnss.as_ref().map(|v| format!("CNSS: {v}")),
        inv.seller.rib.as_ref().map(|v| format!("RIB: {v}")),
        inv.seller.phone.as_ref().map(|v| format!("Tél: {v}")),
        inv.seller.email.as_ref().map(|v| format!("Email: {v}")),
    ]
    .into_iter()
    .flatten()
    .collect();
    if !seller_ids.is_empty() {
        page.text_at(left, page.y, 8.0, false, &seller_ids.join("  |  "));
        page.y -= 12.0;
    }

    page.y -= 6.0;
    page.line(left, page.y, right, 1.0);
    page.y -= 18.0;

    if let Some(buyer) = &inv.buyer {
        if !buyer.name.trim().is_empty() {
            page.text_at(left, page.y, 9.0, true, "Client");
            page.text_at(left + 50.0, page.y, 9.0, false, &buyer.name);
            let mut line2 = Vec::new();
            if let Some(ice) = &buyer.ice {
                line2.push(format!("ICE: {ice}"));
            }
            if let Some(ifn) = &buyer.if_number {
                line2.push(format!("IF: {ifn}"));
            }
            if let Some(phone) = &buyer.phone {
                line2.push(format!("Tél: {phone}"));
            }
            if !line2.is_empty() {
                page.y -= 12.0;
                page.text_at(left, page.y, 8.5, false, &line2.join("  |  "));
            }
            page.y -= 16.0;
        }
    }

    // Table header
    page.text_at(left, page.y, 8.5, true, "DÉSIGNATION");
    page.text_at(330.0, page.y, 8.5, true, "QTÉ");
    page.text_at(380.0, page.y, 8.5, true, "P.U.");
    page.text_at(440.0, page.y, 8.5, true, "TVA");
    page.text_at(495.0, page.y, 8.5, true, "TOTAL TTC");
    page.y -= 6.0;
    page.line(left, page.y, right, 0.8);
    page.y -= 14.0;

    for line in &inv.lines {
        page.ensure_space(16.0, &mut pages);
        let qty = quantity_label(line.quantity_milli);
        page.text_at(left, page.y, 8.5, false, &truncate_chars(&line.description, 52));
        page.text_at(330.0, page.y, 8.5, false, &qty);
        page.text_at(380.0, page.y, 8.5, false, &money(line.unit_price));
        page.text_at(440.0, page.y, 8.5, false, &line.tax_label);
        page.text_at(495.0, page.y, 8.5, false, &money(line.gross));
        page.y -= 14.0;
    }

    page.ensure_space(120.0, &mut pages);
    page.y -= 4.0;
    page.line(left, page.y, right, 0.8);
    page.y -= 16.0;
    let totals_x = 360.0;
    page.text_at(totals_x, page.y, 9.0, false, "Total HT");
    page.text_at(495.0, page.y, 9.0, false, &money(inv.total_net));
    page.y -= 14.0;
    for bucket in &inv.tax_buckets {
        if bucket.tax == 0 && bucket.net == 0 {
            continue;
        }
        page.text_at(totals_x, page.y, 9.0, false, &format!("TVA {} ({})", bucket.label, money(bucket.net)));
        page.text_at(495.0, page.y, 9.0, false, &money(bucket.tax));
        page.y -= 14.0;
    }
    page.text_at(totals_x, page.y, 11.0, true, "Total TTC");
    page.text_at(495.0, page.y, 11.0, true, &money(inv.total_gross));
    page.y -= 18.0;
    if let Some(paid) = inv.paid {
        page.text_at(totals_x, page.y, 9.0, false, "Payé");
        page.text_at(495.0, page.y, 9.0, false, &money(paid));
        page.y -= 13.0;
    }
    if let Some(remaining) = inv.remaining {
        page.text_at(totals_x, page.y, 9.0, true, "Reste à payer");
        page.text_at(495.0, page.y, 9.0, true, &money(remaining));
        page.y -= 13.0;
    }

    page.y -= 6.0;
    page.text_at(left, page.y, 9.0, true, "Arrêté au montant de:");
    page.y -= 13.0;
    page.text_at(left, page.y, 9.0, false, &truncate_chars(&amount_in_words("fr", managie_domain::Centimes(inv.total_gross)), 120));
    page.y -= 18.0;

    if inv.tax_exempt_mention {
        page.text_at(left, page.y, 8.5, false, "Entreprise non assujettie à la TVA.");
        page.y -= 13.0;
    }
    if let Some(terms) = &inv.payment_terms {
        page.text_at(left, page.y, 8.5, false, &format!("Conditions de paiement: {}", truncate_chars(terms, 90)));
        page.y -= 13.0;
    }
    if let Some(notes) = &inv.notes {
        page.text_at(left, page.y, 8.5, false, &truncate_chars(&format!("Notes: {notes}"), 110));
        page.y -= 13.0;
    }
    page.text_at(left, 30.0, 7.5, false, &truncate_chars(
        "Document généré par managie.ma - Mentions légales à valider par un expert-comptable.",
        120,
    ));
    pages.push(page);

    with_pages(&pages, &format!("managie - {}", inv.number))
}

fn with_pages(pages: &[PageWriter], title: &str) -> Vec<u8> {
    // Objects: 1 catalog, 2 pages, 3 font regular, 4 font bold, then per page: page obj + content obj.
    let mut objects: Vec<String> = Vec::new();
    let page_count = pages.len();
    let first_page_obj = 5;
    let mut kids = String::new();
    for index in 0..page_count {
        let page_obj = first_page_obj + index * 2;
        kids.push_str(&format!("{page_obj} 0 R "));
    }
    objects.push("<< /Type /Catalog /Pages 2 0 R >>".to_string());
    objects.push(format!(
        "<< /Type /Pages /Kids [{}] /Count {page_count} >>",
        kids.trim()
    ));
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>".to_string());
    objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>".to_string());
    for (index, page) in pages.iter().enumerate() {
        let content_obj = first_page_obj + index * 2 + 1;
        objects.push(format!(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {content_obj} 0 R >>"
        ));
        let stream = &page.content;
        objects.push(format!(
            "<< /Length {} >>\nstream\n{}endstream",
            stream.len(),
            stream
        ));
    }
    let info_obj = first_page_obj + page_count * 2;
    objects.push(format!(
        "<< /Title ({}) /Producer (managie.ma) >>",
        escape_pdf_text(&sanitize_text(title))
    ));

    let mut out: Vec<u8> = Vec::new();
    out.extend_from_slice(b"%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    let mut offsets: Vec<usize> = Vec::new();
    for (i, object) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend_from_slice(format!("{} 0 obj\n{}\nendobj\n", i + 1, object).as_bytes());
    }
    let xref_offset = out.len();
    out.extend_from_slice(format!("xref\n0 {}\n", objects.len() + 1).as_bytes());
    out.extend_from_slice(b"0000000000 65535 f \n");
    for offset in &offsets {
        out.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    out.extend_from_slice(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R /Info {} 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n",
            objects.len() + 1,
            info_obj
        )
        .as_bytes(),
    );
    out
}

/// Render a short thermal-style receipt (plain text lines layout as small PDF).
#[must_use]
pub fn render_receipt_pdf(
    business_name: &str,
    sale_ref: &str,
    date: &str,
    lines: &[(String, String)],
    total: &str,
) -> Vec<u8> {
    let mut page = PageWriter::new();
    let mut y = 800.0_f32;
    page.text_at(40.0, y, 14.0, true, business_name);
    y -= 20.0;
    page.text_at(40.0, y, 9.0, false, &format!("Ticket {sale_ref} - {date}"));
    y -= 8.0;
    page.line(40.0, y, 300.0, 0.8);
    y -= 16.0;
    for (label, value) in lines {
        page.text_at(40.0, y, 9.0, false, &truncate_chars(label, 40));
        page.text_at(260.0, y, 9.0, false, value);
        y -= 13.0;
    }
    y -= 4.0;
    page.line(40.0, y, 300.0, 0.8);
    y -= 16.0;
    page.text_at(40.0, y, 11.0, true, &format!("TOTAL {total}"));
    with_pages(&[page], &format!("Ticket {sale_ref}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> PdfInvoice {
        PdfInvoice {
            doc_type: DocumentType::Facture,
            number: "FA-2026-0001".to_string(),
            issue_date: "17/12/2026".to_string(),
            due_date: Some("16/01/2027".to_string()),
            seller: BusinessIdentity {
                name: "Épicerie Al Baraka".to_string(),
                legal_form: Some("SARL".to_string()),
                capital: Some("100 000 DH".to_string()),
                address: Some("12, rue de la Liberté".to_string()),
                city: Some("Casablanca".to_string()),
                ice: Some("001234567000089".to_string()),
                if_number: Some("12345678".to_string()),
                rc: Some("123456".to_string()),
                rc_tribunal: Some("Casablanca".to_string()),
                patente: Some("12345678".to_string()),
                cnss: Some("1234567".to_string()),
                rib: Some("011780000012345678901234".to_string()),
                phone: Some("+212522123456".to_string()),
                email: Some("contact@albaraka.example".to_string()),
                subject_to_tva: true,
            },
            buyer: Some(Party {
                name: "Supérette Nour".to_string(),
                ice: Some("001234567000089".to_string()),
                ..Party::default()
            }),
            lines: vec![PdfLine {
                description: "Huile de table Lesieur 5L".to_string(),
                quantity_milli: 2000,
                unit_price: 8900,
                tax_label: "TVA 20 %".to_string(),
                net: 14833,
                tax: 2967,
                gross: 17800,
            }],
            tax_buckets: vec![PdfTaxBucket {
                label: "TVA 20 %".to_string(),
                net: 14833,
                tax: 2967,
            }],
            total_net: 14833,
            total_tax: 2967,
            total_gross: 17800,
            payment_terms: Some("Paiement à 30 jours".to_string()),
            notes: None,
            tax_exempt_mention: false,
            paid: Some(5000),
            remaining: Some(12800),
        }
    }

    #[test]
    fn renders_valid_pdf_structure_with_text() {
        let bytes = render_invoice_pdf(&sample());
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.starts_with("%PDF-1.4"));
        assert!(text.contains("FA-2026-0001"));
        assert!(text.contains("FACTURE"));
        assert!(text.contains("Total TTC"));
        assert!(text.contains("178,00 DH"));
        assert!(text.ends_with("%%EOF\n"));
    }

    #[test]
    fn escapes_parentheses_in_names() {
        let mut inv = sample();
        inv.seller.name = "Test (SARL) \\ ok".to_string();
        let bytes = render_invoice_pdf(&inv);
        let text = String::from_utf8_lossy(&bytes);
        assert!(text.contains("Test"));
    }
}
