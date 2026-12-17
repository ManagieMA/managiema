//! TVA rates as data with effective dates, and HT/TTC/exempt document math.

use crate::error::DomainError;
use crate::money::{Centimes, QuantityMilli, divide_round_half_up};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Tax rate definition stored as data: basis points 2000 = 20.00%.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TaxRate {
    /// Identifier, unique within a business (e.g. `tva20`).
    pub id: String,
    /// Human label (e.g. `TVA 20 %`).
    pub label: String,
    /// Rate in basis points: 0..=10000.
    pub rate_basis_points: u32,
    /// Inclusive effective ISO date (`YYYY-MM-DD`).
    pub effective_from: String,
    /// Exclusive end ISO date (`YYYY-MM-DD`), optional.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub effective_to: Option<String>,
    /// True for exempt rates (printed exemption mention).
    #[serde(default)]
    pub exempt: bool,
}

/// How a line price is entered.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TaxMode {
    /// Tax-inclusive price (retail).
    Ttc,
    /// Tax-exclusive price (B2B).
    Ht,
    /// Exempt business or line.
    Exempt,
}

impl TaxMode {
    /// Parse from a lowercase string.
    pub fn parse(value: &str) -> Result<Self, DomainError> {
        match value {
            "ttc" => Ok(Self::Ttc),
            "ht" => Ok(Self::Ht),
            "exempt" => Ok(Self::Exempt),
            other => Err(DomainError::Validation(format!("invalid tax mode: {other}"))),
        }
    }

    /// Lowercase wire representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Ttc => "ttc",
            Self::Ht => "ht",
            Self::Exempt => "exempt",
        }
    }
}

/// Input line for tax calculation.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocumentLineInput {
    /// Line identifier.
    pub id: String,
    /// Unit price in centimes (TTC or HT depending on `tax_mode`).
    pub unit_price: Centimes,
    /// Quantity in thousandths.
    pub quantity_milli: QuantityMilli,
    /// Tax rate applied to the line in basis points (0 for exempt).
    pub tax_rate_basis_points: u32,
    /// Entry mode.
    pub tax_mode: TaxMode,
}

/// Computed line totals.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ComputedLine {
    /// Line identifier.
    pub id: String,
    /// Net (HT) amount.
    pub net: Centimes,
    /// Tax amount.
    pub tax: Centimes,
    /// Gross (TTC) amount.
    pub gross: Centimes,
    /// Effective tax rate in basis points.
    pub tax_rate_basis_points: u32,
}

/// Computed document totals with per-rate buckets keyed by basis points string.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DocumentTotals {
    /// Computed lines in input order.
    pub lines: Vec<ComputedLine>,
    /// Net totals per rate (key = basis points string).
    pub net_by_rate: BTreeMap<String, Centimes>,
    /// Tax totals per rate.
    pub tax_by_rate: BTreeMap<String, Centimes>,
    /// Sum of line nets.
    pub total_net: Centimes,
    /// Sum of line taxes.
    pub total_tax: Centimes,
    /// Sum of line gross amounts.
    pub total_gross: Centimes,
}

fn is_iso_date(value: &str) -> bool {
    value.len() == 10
        && value.as_bytes()[4] == b'-'
        && value.as_bytes()[7] == b'-'
        && value
            .bytes()
            .enumerate()
            .all(|(i, b)| i == 4 || i == 7 || b.is_ascii_digit())
}

/// Validate a tax rate definition (format only; existence is a business concern).
#[must_use]
pub fn validate_tax_rate(rate: &TaxRate) -> bool {
    if rate.rate_basis_points > 10_000 {
        return false;
    }
    if !is_iso_date(&rate.effective_from) {
        return false;
    }
    if let Some(to) = &rate.effective_to {
        if !is_iso_date(to) || to.as_str() <= rate.effective_from.as_str() {
            return false;
        }
    }
    !rate.id.is_empty() && !rate.label.is_empty()
}

/// Resolve the configured rate for a document date (`YYYY-MM-DD`).
#[must_use]
pub fn resolve_tax_rate<'a>(
    rates: &'a [TaxRate],
    id: &str,
    document_date: &str,
) -> Option<&'a TaxRate> {
    rates.iter().find(|rate| {
        rate.id == id
            && rate.effective_from.as_str() <= document_date
            && rate
                .effective_to
                .as_deref()
                .is_none_or(|to| document_date < to)
    })
}

/// Compute one line with half-away-from-zero rounding.
pub fn compute_line(input: &DocumentLineInput) -> Result<ComputedLine, DomainError> {
    if input.tax_rate_basis_points > 10_000 {
        return Err(DomainError::InvalidTaxRate(
            "basis points above 10000".to_string(),
        ));
    }
    let line_amount = input.unit_price.mul_quantity(input.quantity_milli)?;
    if input.tax_mode == TaxMode::Exempt || input.tax_rate_basis_points == 0 {
        return Ok(ComputedLine {
            id: input.id.clone(),
            net: line_amount,
            tax: Centimes::ZERO,
            gross: line_amount,
            tax_rate_basis_points: 0,
        });
    }
    match input.tax_mode {
        TaxMode::Ttc => {
            let divisor = 10_000_i128 + i128::from(input.tax_rate_basis_points);
            let net_raw = divide_round_half_up(i128::from(line_amount.value()) * 10_000, divisor)?;
            let net = Centimes(net_raw);
            let tax = line_amount.checked_sub(net)?;
            Ok(ComputedLine {
                id: input.id.clone(),
                net,
                tax,
                gross: line_amount,
                tax_rate_basis_points: input.tax_rate_basis_points,
            })
        }
        TaxMode::Ht => {
            let tax = line_amount.mul_basis_points(input.tax_rate_basis_points)?;
            let gross = line_amount.checked_add(tax)?;
            Ok(ComputedLine {
                id: input.id.clone(),
                net: line_amount,
                tax,
                gross,
                tax_rate_basis_points: input.tax_rate_basis_points,
            })
        }
        TaxMode::Exempt => unreachable!("handled above"),
    }
}

/// Compute all lines and per-rate totals.
pub fn compute_document(lines: &[DocumentLineInput]) -> Result<DocumentTotals, DomainError> {
    let mut computed = Vec::with_capacity(lines.len());
    let mut net_by_rate: BTreeMap<String, Centimes> = BTreeMap::new();
    let mut tax_by_rate: BTreeMap<String, Centimes> = BTreeMap::new();
    for input in lines {
        let line = compute_line(input)?;
        let key = line.tax_rate_basis_points.to_string();
        let net_entry = net_by_rate.entry(key.clone()).or_insert(Centimes::ZERO);
        *net_entry = net_entry.checked_add(line.net)?;
        let tax_entry = tax_by_rate.entry(key).or_insert(Centimes::ZERO);
        *tax_entry = tax_entry.checked_add(line.tax)?;
        computed.push(line);
    }
    let total_net = Centimes::sum_iter(computed.iter().map(|l| l.net))?;
    let total_tax = Centimes::sum_iter(computed.iter().map(|l| l.tax))?;
    let total_gross = Centimes::sum_iter(computed.iter().map(|l| l.gross))?;
    Ok(DocumentTotals {
        lines: computed,
        net_by_rate,
        tax_by_rate,
        total_net,
        total_tax,
        total_gross,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(id: &str, price: i64, qty: i64, bps: u32, mode: TaxMode) -> DocumentLineInput {
        DocumentLineInput {
            id: id.to_string(),
            unit_price: Centimes(price),
            quantity_milli: QuantityMilli(qty),
            tax_rate_basis_points: bps,
            tax_mode: mode,
        }
    }

    #[test]
    fn ttc_extracts_tax() {
        let out = compute_line(&line("a", 1200, 1000, 2000, TaxMode::Ttc)).unwrap();
        assert_eq!(out.gross, Centimes(1200));
        assert_eq!(out.net, Centimes(1000));
        assert_eq!(out.tax, Centimes(200));
    }

    #[test]
    fn ht_adds_tax() {
        let out = compute_line(&line("a", 1000, 3000, 2000, TaxMode::Ht)).unwrap();
        assert_eq!(out.net, Centimes(3000));
        assert_eq!(out.tax, Centimes(600));
        assert_eq!(out.gross, Centimes(3600));
    }

    #[test]
    fn exempt_has_zero_tax() {
        let out = compute_line(&line("a", 995, 1000, 2000, TaxMode::Exempt)).unwrap();
        assert_eq!(out.tax, Centimes::ZERO);
        assert_eq!(out.gross, Centimes(995));
        assert_eq!(out.tax_rate_basis_points, 0);
    }

    #[test]
    fn quantity_rounds_line_amount() {
        let out = compute_line(&line("a", 333, 1500, 0, TaxMode::Ttc)).unwrap();
        // 333 * 1.5 = 499.5 -> 500
        assert_eq!(out.gross, Centimes(500));
    }

    #[test]
    fn document_groups_by_rate() {
        let totals = compute_document(&[
            line("a", 1200, 1000, 2000, TaxMode::Ttc),
            line("b", 1100, 2000, 1000, TaxMode::Ht),
            line("c", 500, 1000, 0, TaxMode::Exempt),
        ])
        .unwrap();
        assert_eq!(totals.net_by_rate["2000"], Centimes(1000));
        assert_eq!(totals.tax_by_rate["2000"], Centimes(200));
        assert_eq!(totals.net_by_rate["1000"], Centimes(2200));
        assert_eq!(totals.tax_by_rate["1000"], Centimes(220));
        assert_eq!(totals.total_net, Centimes(3700));
        assert_eq!(totals.total_tax, Centimes(420));
        assert_eq!(totals.total_gross, Centimes(4120));
    }

    #[test]
    fn rates_resolve_by_effective_date() {
        let rates = vec![
            TaxRate {
                id: "tva".to_string(),
                label: "TVA 20 %".to_string(),
                rate_basis_points: 2000,
                effective_from: "2000-01-01".to_string(),
                effective_to: Some("2026-01-01".to_string()),
                exempt: false,
            },
            TaxRate {
                id: "tva".to_string(),
                label: "TVA 21 %".to_string(),
                rate_basis_points: 2100,
                effective_from: "2026-01-01".to_string(),
                effective_to: None,
                exempt: false,
            },
        ];
        assert!(validate_tax_rate(&rates[0]));
        assert!(validate_tax_rate(&rates[1]));
        assert_eq!(
            resolve_tax_rate(&rates, "tva", "2025-12-31").unwrap().rate_basis_points,
            2000
        );
        assert_eq!(
            resolve_tax_rate(&rates, "tva", "2026-01-01").unwrap().rate_basis_points,
            2100
        );
    }
}
