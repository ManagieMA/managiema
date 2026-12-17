//! Error taxonomy shared by the domain and mapped to HTTP problem documents.

use thiserror::Error;

/// Errors returned by pure domain operations. Errors are values.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum DomainError {
    /// A monetary amount was not a valid integer or out of range.
    #[error("invalid amount: {0}")]
    InvalidAmount(String),
    /// A quantity was not an integer number of thousandths.
    #[error("invalid quantity: {0}")]
    InvalidQuantity(String),
    /// A tax rate definition is invalid.
    #[error("invalid tax rate: {0}")]
    InvalidTaxRate(String),
    /// A document number prefix, year or sequence is invalid.
    #[error("invalid document number: {0}")]
    InvalidDocumentNumber(String),
    /// A generic validation failure with a field name.
    #[error("validation failed: {0}")]
    Validation(String),
    /// Negative stock is not allowed by the business settings.
    #[error("negative stock is not allowed for product {0}")]
    NegativeStock(String),
    /// An arithmetic overflow occurred.
    #[error("arithmetic overflow")]
    Overflow,
    /// An identifier (ICE, phone) is invalid.
    #[error("invalid identifier: {0}")]
    InvalidIdentifier(String),
}

impl DomainError {
    /// Stable machine-readable code used in API problem details.
    #[must_use]
    pub fn code(&self) -> &'static str {
        match self {
            Self::InvalidAmount(_) => "invalid_amount",
            Self::InvalidQuantity(_) => "invalid_quantity",
            Self::InvalidTaxRate(_) => "invalid_tax_rate",
            Self::InvalidDocumentNumber(_) => "invalid_document_number",
            Self::Validation(_) => "validation_failed",
            Self::NegativeStock(_) => "negative_stock",
            Self::Overflow => "overflow",
            Self::InvalidIdentifier(_) => "invalid_identifier",
        }
    }
}
