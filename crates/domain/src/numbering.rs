//! Gapless sequential document numbering (`PREFIX-YYYY-NNNN`).

use crate::error::DomainError;
use crate::invoice::DocumentType;
use serde::{Deserialize, Serialize};

/// Validate a document prefix: one uppercase letter followed by up to 9 A-Z0-9.
pub fn validate_prefix(prefix: &str) -> Result<(), DomainError> {
    let bytes = prefix.as_bytes();
    let valid = !bytes.is_empty()
        && bytes.len() <= 10
        && bytes[0].is_ascii_uppercase()
        && bytes
            .iter()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit());
    if valid {
        Ok(())
    } else {
        Err(DomainError::InvalidDocumentNumber(format!(
            "invalid prefix: {prefix}"
        )))
    }
}

/// Format a document number: `PREFIX-YYYY-NNNN` (zero-padded to at least 4 digits).
pub fn format_document_number(
    prefix: &str,
    year: i32,
    sequence: i64,
) -> Result<String, DomainError> {
    validate_prefix(prefix)?;
    if !(2000..=9999).contains(&year) {
        return Err(DomainError::InvalidDocumentNumber(format!(
            "invalid year: {year}"
        )));
    }
    if sequence < 1 || sequence > 99_999_999 {
        return Err(DomainError::InvalidDocumentNumber(format!(
            "invalid sequence: {sequence}"
        )));
    }
    Ok(format!("{prefix}-{year}-{sequence:04}"))
}

/// Counter state for a business/type/year.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct SequenceCounter {
    /// Year the counter belongs to.
    pub year: i32,
    /// Last issued sequence number.
    pub last_number: i64,
}

/// Compute the next counter value and number for a year (resets each year).
#[must_use]
pub fn next_sequence(counter: Option<SequenceCounter>, year: i32) -> (SequenceCounter, i64) {
    match counter {
        Some(current) if current.year == year => {
            let next = current.last_number + 1;
            (SequenceCounter { year, last_number: next }, next)
        }
        _ => (SequenceCounter { year, last_number: 1 }, 1),
    }
}

/// Default prefix for a document type.
#[must_use]
pub fn default_prefix(doc_type: DocumentType) -> &'static str {
    doc_type.default_prefix()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_numbers() {
        assert_eq!(format_document_number("FA", 2026, 1).unwrap(), "FA-2026-0001");
        assert_eq!(
            format_document_number("FA", 2026, 12345).unwrap(),
            "FA-2026-12345"
        );
        assert!(format_document_number("fa", 2026, 1).is_err());
        assert!(format_document_number("F", 1999, 1).is_err());
        assert!(format_document_number("F", 2026, 0).is_err());
        assert!(format_document_number("", 2026, 1).is_err());
    }

    #[test]
    fn resets_each_year() {
        let (c1, n1) = next_sequence(None, 2026);
        assert_eq!((c1.last_number, n1), (1, 1));
        let (c2, n2) = next_sequence(Some(c1), 2026);
        assert_eq!((c2.last_number, n2), (2, 2));
        let (c3, n3) = next_sequence(Some(c2), 2027);
        assert_eq!((c3.year, c3.last_number, n3), (2027, 1, 1));
    }
}
