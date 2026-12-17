//! Invoice document validation and payment status.

use crate::error::DomainError;
use crate::money::Centimes;
use crate::tax::{DocumentLineInput, DocumentTotals, compute_document};
use serde::{Deserialize, Serialize};

/// Document type.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DocumentType {
    /// Quote (devis).
    Devis,
    /// Purchase order (bon de commande).
    Commande,
    /// Delivery note (bon de livraison).
    Bl,
    /// Invoice (facture).
    Facture,
    /// Credit note (facture d'avoir).
    Avoir,
    /// Cash receipt (ticket de caisse).
    Ticket,
}

impl DocumentType {
    /// Parse from wire string.
    pub fn parse(value: &str) -> Result<Self, DomainError> {
        match value {
            "devis" => Ok(Self::Devis),
            "commande" => Ok(Self::Commande),
            "bl" => Ok(Self::Bl),
            "facture" => Ok(Self::Facture),
            "avoir" => Ok(Self::Avoir),
            "ticket" => Ok(Self::Ticket),
            other => Err(DomainError::Validation(format!(
                "invalid document type: {other}"
            ))),
        }
    }

    /// Wire representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Devis => "devis",
            Self::Commande => "commande",
            Self::Bl => "bl",
            Self::Facture => "facture",
            Self::Avoir => "avoir",
            Self::Ticket => "ticket",
        }
    }

    /// Default number prefix.
    #[must_use]
    pub const fn default_prefix(self) -> &'static str {
        match self {
            Self::Devis => "DV",
            Self::Commande => "BC",
            Self::Bl => "BL",
            Self::Facture => "FA",
            Self::Avoir => "AV",
            Self::Ticket => "TK",
        }
    }

    /// Documents whose issued form is immutable and numbered gaplessly.
    #[must_use]
    pub const fn is_numbered_on_issue(self) -> bool {
        matches!(self, Self::Facture | Self::Avoir | Self::Ticket)
    }
}

/// Seller legal identity printed on documents.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BusinessIdentity {
    /// Raison sociale / trade name.
    pub name: String,
    /// Legal form (SARL, SA, auto-entrepreneur...).
    #[serde(default)]
    pub legal_form: Option<String>,
    /// Share capital display text.
    #[serde(default)]
    pub capital: Option<String>,
    /// Street address.
    #[serde(default)]
    pub address: Option<String>,
    /// City.
    #[serde(default)]
    pub city: Option<String>,
    /// ICE (15 digits).
    #[serde(default)]
    pub ice: Option<String>,
    /// Identifiant fiscal.
    #[serde(default)]
    pub if_number: Option<String>,
    /// Registre de commerce.
    #[serde(default)]
    pub rc: Option<String>,
    /// Tribunal for RC.
    #[serde(default)]
    pub rc_tribunal: Option<String>,
    /// Patente.
    #[serde(default)]
    pub patente: Option<String>,
    /// CNSS.
    #[serde(default)]
    pub cnss: Option<String>,
    /// Bank RIB.
    #[serde(default)]
    pub rib: Option<String>,
    /// Phone.
    #[serde(default)]
    pub phone: Option<String>,
    /// Email.
    #[serde(default)]
    pub email: Option<String>,
    /// Whether the business is subject to TVA.
    #[serde(default)]
    pub subject_to_tva: bool,
}

/// Buyer identity on documents.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Party {
    /// Name.
    pub name: String,
    /// ICE (15 digits) for B2B.
    #[serde(default)]
    pub ice: Option<String>,
    /// Identifiant fiscal.
    #[serde(default)]
    pub if_number: Option<String>,
    /// Registre de commerce.
    #[serde(default)]
    pub rc: Option<String>,
    /// Address.
    #[serde(default)]
    pub address: Option<String>,
    /// Phone.
    #[serde(default)]
    pub phone: Option<String>,
    /// Email.
    #[serde(default)]
    pub email: Option<String>,
}

/// Data needed to validate a document template.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct InvoiceTemplateData {
    /// Document type.
    pub doc_type: DocumentType,
    /// Seller identity.
    pub seller: BusinessIdentity,
    /// Buyer identity.
    #[serde(default)]
    pub buyer: Option<Party>,
    /// Lines.
    pub lines: Vec<DocumentLineInput>,
}

/// Validate a document before issue; returns the list of invalid field paths.
#[must_use]
pub fn validate_invoice_template(data: &InvoiceTemplateData) -> Vec<String> {
    let mut issues = Vec::new();
    if data.seller.name.trim().is_empty() {
        issues.push("seller.name".to_string());
    }
    if data.seller.subject_to_tva {
        if let Some(ice) = &data.seller.ice {
            if !crate::identifiers::is_valid_ice(ice) {
                issues.push("seller.ice".to_string());
            }
        }
        if data.seller.ice.as_deref().is_none_or(|v| v.trim().is_empty()) {
            issues.push("seller.ice".to_string());
        }
    }
    if let Some(ice) = &data.buyer.as_ref().and_then(|b| b.ice.clone()) {
        if !ice.trim().is_empty() && !crate::identifiers::is_valid_ice(ice) {
            issues.push("buyer.ice".to_string());
        }
    }
    if data.lines.is_empty() {
        issues.push("lines".to_string());
    }
    for line in &data.lines {
        if line.quantity_milli.value() == 0 {
            issues.push(format!("line.{}.quantity", line.id));
        }
        if line.unit_price.value() < 0 {
            issues.push(format!("line.{}.price", line.id));
        }
    }
    issues.sort();
    issues.dedup();
    issues
}

/// Compute invoice totals.
pub fn invoice_totals(data: &InvoiceTemplateData) -> Result<DocumentTotals, DomainError> {
    compute_document(&data.lines)
}

/// Payment status of a document.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentStatus {
    /// Nothing paid.
    Unpaid,
    /// Partially paid.
    Partial,
    /// Fully paid.
    Paid,
}

/// Payment status derived from total and paid amounts.
#[must_use]
pub fn payment_status(total: Centimes, paid: Centimes) -> PaymentStatus {
    if paid.value() <= 0 {
        PaymentStatus::Unpaid
    } else if paid.value() >= total.value() {
        PaymentStatus::Paid
    } else {
        PaymentStatus::Partial
    }
}

/// Remaining amount due, never negative.
#[must_use]
pub fn remaining_amount(total: Centimes, paid: Centimes) -> Centimes {
    Centimes((total.value() - paid.value()).max(0))
}
