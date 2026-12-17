//! Integer money (centimes) and fixed-point quantities (thousandths).

use crate::error::DomainError;
use serde::{Deserialize, Serialize};
use std::fmt;
use std::ops::{Add, AddAssign, Neg, Sub};

/// Locale for the shared money formatter.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MoneyLocale {
    /// French: `12 363,00 DH`
    Fr,
    /// English: `MAD 12,363.00`
    En,
    /// Arabic with Western digits: `12 363,00 د.م.`
    Ar,
}

/// Integer number of Moroccan centimes. Never use floating point for money.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
#[serde(transparent)]
pub struct Centimes(
    /// Raw integer number of centimes.
    pub i64,
);

impl Centimes {
    /// Zero centimes.
    pub const ZERO: Self = Self(0);

    /// Build from a raw integer number of centimes.
    #[must_use]
    pub const fn from_i64(value: i64) -> Self {
        Self(value)
    }

    /// Return the raw integer number of centimes.
    #[must_use]
    pub const fn value(self) -> i64 {
        self.0
    }

    /// Checked addition.
    pub fn checked_add(self, other: Self) -> Result<Self, DomainError> {
        self.0
            .checked_add(other.0)
            .map(Self)
            .ok_or(DomainError::Overflow)
    }

    /// Checked subtraction.
    pub fn checked_sub(self, other: Self) -> Result<Self, DomainError> {
        self.0
            .checked_sub(other.0)
            .map(Self)
            .ok_or(DomainError::Overflow)
    }

    /// Checked multiplication by a quantity in thousandths, rounded half away from zero.
    pub fn mul_quantity(self, quantity: QuantityMilli) -> Result<Self, DomainError> {
        let numerator = i128::from(self.0) * i128::from(quantity.value());
        Ok(Self(divide_round_half_up_i128(numerator, 1000)?))
    }

    /// Multiply by a rate in basis points (2000 = 20.00%), rounded half away from zero.
    pub fn mul_basis_points(self, basis_points: u32) -> Result<Self, DomainError> {
        let numerator = i128::from(self.0) * i128::from(basis_points);
        Ok(Self(divide_round_half_up_i128(numerator, 10_000)?))
    }

    /// Sum an iterator of amounts, failing on overflow.
    pub fn sum_iter<I: IntoIterator<Item = Self>>(items: I) -> Result<Self, DomainError> {
        let mut total: i64 = 0;
        for item in items {
            total = total.checked_add(item.0).ok_or(DomainError::Overflow)?;
        }
        Ok(Self(total))
    }
}

impl fmt::Display for Centimes {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl Add for Centimes {
    type Output = Self;
    fn add(self, rhs: Self) -> Self::Output {
        Self(self.0.saturating_add(rhs.0))
    }
}

impl AddAssign for Centimes {
    fn add_assign(&mut self, rhs: Self) {
        self.0 = self.0.saturating_add(rhs.0);
    }
}

impl Sub for Centimes {
    type Output = Self;
    fn sub(self, rhs: Self) -> Self::Output {
        Self(self.0.saturating_sub(rhs.0))
    }
}

impl Neg for Centimes {
    type Output = Self;
    fn neg(self) -> Self::Output {
        Self(-self.0)
    }
}

/// A quantity in thousandths of a unit: 1000 = one unit, 3500 = 3.5 kg.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize, Default)]
#[serde(transparent)]
pub struct QuantityMilli(
    /// Raw integer number of thousandths.
    pub i64,
);

impl QuantityMilli {
    /// Zero quantity.
    pub const ZERO: Self = Self(0);

    /// Build from a raw integer number of thousandths.
    #[must_use]
    pub const fn from_i64(value: i64) -> Self {
        Self(value)
    }

    /// Return the raw number of thousandths.
    #[must_use]
    pub const fn value(self) -> i64 {
        self.0
    }

    /// Negate the quantity.
    #[must_use]
    pub const fn negated(self) -> Self {
        Self(-self.0)
    }

    /// Checked addition.
    pub fn checked_add(self, other: Self) -> Result<Self, DomainError> {
        self.0
            .checked_add(other.0)
            .map(Self)
            .ok_or(DomainError::Overflow)
    }
}

/// Divide `numerator` by a positive `denominator`, rounding half away from zero.
pub fn divide_round_half_up(numerator: i128, denominator: i128) -> Result<i64, DomainError> {
    divide_round_half_up_i128(numerator, denominator)
}

fn divide_round_half_up_i128(numerator: i128, denominator: i128) -> Result<i64, DomainError> {
    if denominator <= 0 {
        return Err(DomainError::InvalidAmount(
            "denominator must be positive".to_string(),
        ));
    }
    let negative = numerator < 0;
    let absolute = numerator.unsigned_abs();
    let den = denominator.unsigned_abs();
    let quotient = absolute / den;
    let remainder = absolute % den;
    let rounded = if remainder * 2 >= den {
        quotient + 1
    } else {
        quotient
    };
    let signed = if negative {
        -(rounded as i128)
    } else {
        rounded as i128
    };
    i64::try_from(signed).map_err(|_| DomainError::Overflow)
}

/// Parse a user-entered decimal amount (`"12 363,50"`, `"12363.5"`) into centimes.
///
/// Accepts an optional leading `-`, up to 12 integer digits, 0 to 2 decimals,
/// spaces (including non-breaking spaces) as thousands separators.
pub fn parse_amount_to_centimes(input: &str) -> Result<Centimes, DomainError> {
    let normalized: String = input
        .trim()
        .chars()
        .filter(|c| !matches!(c, ' ' | '\u{00a0}' | '\u{202f}'))
        .collect();
    if normalized.is_empty() {
        return Err(DomainError::InvalidAmount("empty amount".to_string()));
    }
    let (negative, body) = match normalized.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, normalized.as_str()),
    };
    let (whole, fraction) = match body.split_once([',', '.']) {
        Some((w, f)) => (w, Some(f)),
        None => (body, None),
    };
    if whole.is_empty() || whole.len() > 12 || !whole.bytes().all(|b| b.is_ascii_digit()) {
        return Err(DomainError::InvalidAmount(input.to_string()));
    }
    let fraction_digits = match fraction {
        Some(f) if f.len() <= 2 && f.bytes().all(|b| b.is_ascii_digit()) => f,
        Some(_) => return Err(DomainError::InvalidAmount(input.to_string())),
        None => "",
    };
    let padded = format!("{fraction_digits:0<2}");
    let whole_value: i128 = whole
        .parse::<i128>()
        .map_err(|_| DomainError::InvalidAmount(input.to_string()))?;
    let frac_value: i128 = padded
        .parse::<i128>()
        .map_err(|_| DomainError::InvalidAmount(input.to_string()))?;
    let value = whole_value * 100 + frac_value;
    if let Some(f) = fraction {
        if f.is_empty() {
            return Err(DomainError::InvalidAmount(input.to_string()));
        }
    }
    let signed = if negative { -value } else { value };
    let result = i64::try_from(signed).map_err(|_| DomainError::InvalidAmount(input.to_string()))?;
    Ok(Centimes(result))
}

fn group_digits(digits: &str, separator: &str) -> String {
    let len = digits.len();
    let mut out = String::with_capacity(digits.len() + digits.len() / 3 * separator.len());
    for (index, ch) in digits.chars().enumerate() {
        if index > 0 && (len - index) % 3 == 0 {
            out.push_str(separator);
        }
        out.push(ch);
    }
    out
}

/// Shared money formatter for every app:
/// - `Fr`: `12 363,00 DH`
/// - `En`: `MAD 12,363.00`
/// - `Ar`: `12 363,00 د.م.` with Western digits
#[must_use]
pub fn format_money(locale: MoneyLocale, amount: Centimes) -> String {
    let raw = amount.value();
    let negative = raw < 0;
    let absolute = raw.unsigned_abs();
    let whole = absolute / 100;
    let fraction = absolute % 100;
    let sign = if negative { "-" } else { "" };
    let whole_str = whole.to_string();
    match locale {
        MoneyLocale::En => format!(
            "{sign}MAD {}.{fraction:02}",
            group_digits(&whole_str, ",")
        ),
        MoneyLocale::Fr => format!(
            "{sign}{},{} DH",
            group_digits(&whole_str, " "),
            format!("{fraction:02}")
        ),
        MoneyLocale::Ar => format!(
            "{sign}{},{} د.م.",
            group_digits(&whole_str, " "),
            format!("{fraction:02}")
        ),
    }
}

/// Parse a quantity (`"3,5"`, `"3.5"`) into thousandths, up to 3 decimals.
pub fn parse_quantity_milli(input: &str) -> Result<QuantityMilli, DomainError> {
    let normalized: String = input.trim().chars().filter(|c| !c.is_whitespace()).collect();
    let (negative, body) = match normalized.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, normalized.as_str()),
    };
    let (whole, fraction) = match body.split_once([',', '.']) {
        Some((w, f)) => (w, Some(f)),
        None => (body, None),
    };
    if whole.is_empty() || whole.len() > 12 || !whole.bytes().all(|b| b.is_ascii_digit()) {
        return Err(DomainError::InvalidQuantity(input.to_string()));
    }
    let frac = match fraction {
        Some(f) if !f.is_empty() && f.len() <= 3 && f.bytes().all(|b| b.is_ascii_digit()) => f,
        Some(_) => return Err(DomainError::InvalidQuantity(input.to_string())),
        None => "",
    };
    let padded = format!("{frac:0<3}");
    let whole_value: i128 = whole
        .parse::<i128>()
        .map_err(|_| DomainError::InvalidQuantity(input.to_string()))?;
    let frac_value: i128 = padded
        .parse::<i128>()
        .map_err(|_| DomainError::InvalidQuantity(input.to_string()))?;
    let value = whole_value * 1000 + frac_value;
    let signed = if negative { -value } else { value };
    let result = i64::try_from(signed).map_err(|_| DomainError::InvalidQuantity(input.to_string()))?;
    Ok(QuantityMilli(result))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_user_amounts() {
        assert_eq!(
            parse_amount_to_centimes("12 363,50").unwrap(),
            Centimes(1_236_350)
        );
        assert_eq!(
            parse_amount_to_centimes("12363.5").unwrap(),
            Centimes(1_236_350)
        );
        assert_eq!(
            parse_amount_to_centimes("12\u{00a0}363,05").unwrap(),
            Centimes(1_236_305)
        );
        assert_eq!(parse_amount_to_centimes("-0,5").unwrap(), Centimes(-50));
        assert_eq!(parse_amount_to_centimes("7").unwrap(), Centimes(700));
        assert!(parse_amount_to_centimes("12,345").is_err());
        assert!(parse_amount_to_centimes("abc").is_err());
        assert!(parse_amount_to_centimes("1,2,3").is_err());
        assert!(parse_amount_to_centimes("").is_err());
    }

    #[test]
    fn formats_money_in_three_locales() {
        let amount = Centimes(1_236_300);
        assert_eq!(format_money(MoneyLocale::Fr, amount), "12 363,00 DH");
        assert_eq!(format_money(MoneyLocale::En, amount), "MAD 12,363.00");
        assert_eq!(format_money(MoneyLocale::Ar, amount), "12 363,00 د.م.");
        assert_eq!(format_money(MoneyLocale::Fr, Centimes(-50)), "-0,50 DH");
        assert_eq!(format_money(MoneyLocale::En, Centimes(5)), "MAD 0.05");
    }

    #[test]
    fn rounds_half_away_from_zero() {
        assert_eq!(divide_round_half_up(5, 2).unwrap(), 3);
        assert_eq!(divide_round_half_up(-5, 2).unwrap(), -3);
        assert_eq!(divide_round_half_up(4, 2).unwrap(), 2);
        assert_eq!(divide_round_half_up(15, 10).unwrap(), 2);
        assert!(divide_round_half_up(1, 0).is_err());
        assert!(divide_round_half_up(1, -1).is_err());
    }

    #[test]
    fn parses_quantities() {
        assert_eq!(parse_quantity_milli("3,5").unwrap(), QuantityMilli(3500));
        assert_eq!(parse_quantity_milli("2").unwrap(), QuantityMilli(2000));
        assert!(parse_quantity_milli("1,2345").is_err());
        assert!(parse_quantity_milli("").is_err());
    }
}

/// Format a raw centimes value with the shared formatter.
#[must_use]
pub fn format_money_plain(locale: MoneyLocale, centimes: i64) -> String {
    format_money(locale, Centimes(centimes))
}

/// Format a quantity in thousandths for print: `2`, `3,5`, `0,125` (French style).
#[must_use]
pub fn quantity_label(quantity_milli: i64) -> String {
    let negative = quantity_milli < 0;
    let absolute = quantity_milli.unsigned_abs();
    let whole = absolute / 1000;
    let frac = absolute % 1000;
    let sign = if negative { "-" } else { "" };
    if frac == 0 {
        format!("{sign}{whole}")
    } else {
        let frac_str = format!("{frac:03}");
        let trimmed = frac_str.trim_end_matches('0');
        format!("{sign}{whole},{trimmed}")
    }
}
