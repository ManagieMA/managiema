//! Moroccan identifiers: ICE, E.164 phone numbers.

use crate::error::DomainError;

/// Strip spaces and dashes from an ICE string.
#[must_use]
pub fn normalize_ice(input: &str) -> String {
    input
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | '\t' | '\u{00a0}'))
        .collect()
}

/// ICE is exactly 15 digits. Format only; it does not prove the number exists.
#[must_use]
pub fn is_valid_ice(input: &str) -> bool {
    let normalized = normalize_ice(input);
    normalized.len() == 15 && normalized.bytes().all(|b| b.is_ascii_digit())
}

/// Validate and normalize an ICE or return an error.
pub fn validate_ice(input: &str) -> Result<String, DomainError> {
    if is_valid_ice(input) {
        Ok(normalize_ice(input))
    } else {
        Err(DomainError::InvalidIdentifier(format!(
            "invalid ICE (15 digits expected): {input}"
        )))
    }
}

/// Parse a Moroccan number to E.164 (`+212[5-7]XXXXXXXX`).
/// Accepts `+212`, `212` and national `0`-prefixed forms.
pub fn normalize_moroccan_phone(input: &str) -> Result<String, DomainError> {
    let digits: String = input
        .chars()
        .filter(|c| !matches!(c, ' ' | '(' | ')' | '.' | '-' | '\u{00a0}'))
        .collect();
    let national = if let Some(rest) = digits.strip_prefix("+212") {
        Some(rest)
    } else if let Some(rest) = digits.strip_prefix("212") {
        Some(rest)
    } else if let Some(rest) = digits.strip_prefix('0') {
        Some(rest)
    } else {
        None
    };
    match national {
        Some(n)
            if n.len() == 9
                && matches!(n.as_bytes()[0], b'5' | b'6' | b'7')
                && n.bytes().all(|b| b.is_ascii_digit()) =>
        {
            Ok(format!("+212{n}"))
        }
        _ => Err(DomainError::InvalidIdentifier(format!(
            "invalid Moroccan phone: {input}"
        ))),
    }
}

/// Display a Moroccan E.164 number in national format: `06 12 34 56 78`.
#[must_use]
pub fn format_moroccan_phone(e164: &str) -> String {
    let Some(rest) = e164.strip_prefix("+212") else {
        return e164.to_string();
    };
    if rest.len() != 9
        || !matches!(rest.as_bytes()[0], b'5' | b'6' | b'7')
        || !rest.bytes().all(|b| b.is_ascii_digit())
    {
        return e164.to_string();
    }
    let national = format!("0{rest}");
    national
        .as_bytes()
        .chunks(2)
        .map(|chunk| std::str::from_utf8(chunk).unwrap_or(""))
        .collect::<Vec<_>>()
        .join(" ")
}

/// Verify EAN-13 or EAN-8 check digit (used for barcode validation).
#[must_use]
pub fn is_valid_ean(input: &str) -> bool {
    let digits: Vec<u32> = input.chars().filter_map(|c| c.to_digit(10)).collect();
    if digits.len() != 13 && digits.len() != 8 {
        return false;
    }
    if input.len() != digits.len() {
        return false;
    }
    let (check, body) = digits.split_last().expect("non-empty");
    let sum: u32 = body
        .iter()
        .rev()
        .enumerate()
        .map(|(i, d)| d * if i % 2 == 0 { 3 } else { 1 })
        .sum();
    (10 - sum % 10) % 10 == *check
}

/// WhatsApp click-to-chat link for a Moroccan number and prefilled message.
#[must_use]
pub fn whatsapp_link(e164: &str, message: &str) -> String {
    let digits: String = e164.chars().filter(char::is_ascii_digit).collect();
    let encoded: String = message
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            b' ' => "%20".to_string(),
            other => format!("%{other:02X}"),
        })
        .collect();
    format!("https://wa.me/{digits}?text={encoded}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ice_validation() {
        assert!(is_valid_ice("001234567000089"));
        assert!(is_valid_ice("00 123 456 700 0089"));
        assert!(!is_valid_ice("12345678900008"));
        assert!(!is_valid_ice("00123456700008A"));
    }

    #[test]
    fn phone_normalization() {
        assert_eq!(normalize_moroccan_phone("06 12 34 56 78").unwrap(), "+212612345678");
        assert_eq!(normalize_moroccan_phone("+212661247890").unwrap(), "+212661247890");
        assert_eq!(normalize_moroccan_phone("212522123456").unwrap(), "+212522123456");
        assert!(normalize_moroccan_phone("+33612345678").is_err());
        assert_eq!(format_moroccan_phone("+212612345678"), "06 12 34 56 78");
    }

    #[test]
    fn ean13_check_digit() {
        assert!(is_valid_ean("4006381333931"));
        assert!(is_valid_ean("96385074"));
        assert!(!is_valid_ean("4006381333932"));
        assert!(!is_valid_ean("abc"));
    }

    #[test]
    fn whatsapp_link_encodes() {
        assert_eq!(
            whatsapp_link("+212612345678", "Bonjour A B"),
            "https://wa.me/212612345678?text=Bonjour%20A%20B"
        );
    }
}
