//! Append-only stock ledger with weighted average cost (CMUP).

use crate::error::DomainError;
use crate::money::{Centimes, QuantityMilli, divide_round_half_up};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashSet};

/// Movement kinds that affect stock.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MovementKind {
    /// Initial stock.
    Opening,
    /// Goods received from a supplier.
    Purchase,
    /// Sale (negative quantity).
    Sale,
    /// Customer return back to stock.
    ReturnIn,
    /// Return to supplier (negative quantity).
    ReturnOut,
    /// Manual adjustment (signed).
    Adjustment,
    /// Inventory count correction (signed).
    Count,
    /// Transfer into this store.
    TransferIn,
    /// Transfer out of this store.
    TransferOut,
}

impl MovementKind {
    /// Parse from a lowercase string.
    pub fn parse(value: &str) -> Result<Self, DomainError> {
        match value {
            "opening" => Ok(Self::Opening),
            "purchase" => Ok(Self::Purchase),
            "sale" => Ok(Self::Sale),
            "return_in" => Ok(Self::ReturnIn),
            "return_out" => Ok(Self::ReturnOut),
            "adjustment" => Ok(Self::Adjustment),
            "count" => Ok(Self::Count),
            "transfer_in" => Ok(Self::TransferIn),
            "transfer_out" => Ok(Self::TransferOut),
            other => Err(DomainError::Validation(format!(
                "invalid movement kind: {other}"
            ))),
        }
    }

    /// Lowercase wire representation.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Opening => "opening",
            Self::Purchase => "purchase",
            Self::Sale => "sale",
            Self::ReturnIn => "return_in",
            Self::ReturnOut => "return_out",
            Self::Adjustment => "adjustment",
            Self::Count => "count",
            Self::TransferIn => "transfer_in",
            Self::TransferOut => "transfer_out",
        }
    }

    /// True when a positive quantity of this kind updates the average cost.
    #[must_use]
    pub const fn is_incoming(self) -> bool {
        matches!(
            self,
            Self::Opening | Self::Purchase | Self::ReturnIn | Self::TransferIn
        )
    }
}

/// One signed stock movement. Movements are append-only.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StockMovement {
    /// Movement identifier (client or server UUID).
    pub id: String,
    /// Product identifier.
    pub product_id: String,
    /// Event time (RFC 3339 UTC string).
    pub at: String,
    /// Movement kind.
    pub kind: MovementKind,
    /// Signed quantity in thousandths.
    pub quantity_milli: QuantityMilli,
    /// Unit cost in centimes for incoming movements affecting CMUP.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unit_cost: Option<Centimes>,
    /// Optional reason.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    /// Optional reference (sale ref, supplier, document).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reference: Option<String>,
    /// Optional idempotency key to deduplicate replayed commands.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub idempotency_key: Option<String>,
}

/// Stock position derived from the ledger.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProductStock {
    /// Product identifier.
    pub product_id: String,
    /// Quantity in thousandths.
    pub quantity_milli: QuantityMilli,
    /// Weighted average unit cost (CMUP) in centimes.
    pub average_cost: Centimes,
    /// Stock value in centimes: round(qty * avg / 1000).
    pub value: Centimes,
    /// True when quantity is negative.
    pub negative: bool,
}

/// Options controlling ledger validation.
#[derive(Debug, Clone, Copy, Default)]
pub struct LedgerOptions {
    /// Allow negative stock (default true).
    pub allow_negative_stock: bool,
}

/// Weighted average cost after an incoming movement, handling negative stock.
pub fn weighted_average_cost(
    current_qty_milli: i64,
    current_average_cost: Centimes,
    incoming_qty_milli: i64,
    incoming_unit_cost: Centimes,
) -> Result<(QuantityMilli, Centimes), DomainError> {
    let next_qty = current_qty_milli
        .checked_add(incoming_qty_milli)
        .ok_or(DomainError::Overflow)?;
    if incoming_qty_milli <= 0 {
        return Ok((QuantityMilli(next_qty), current_average_cost));
    }
    if current_qty_milli <= 0 {
        return Ok((QuantityMilli(next_qty), incoming_unit_cost));
    }
    let numerator = i128::from(current_qty_milli) * i128::from(current_average_cost.value())
        + i128::from(incoming_qty_milli) * i128::from(incoming_unit_cost.value());
    let denominator = i128::from(current_qty_milli) + i128::from(incoming_qty_milli);
    let avg = divide_round_half_up(numerator, denominator)?;
    Ok((QuantityMilli(next_qty), Centimes(avg)))
}

/// Remove replayed movements (by id, then by idempotency key). First wins.
#[must_use]
pub fn dedupe_movements(movements: &[StockMovement]) -> Vec<StockMovement> {
    let mut seen_ids: HashSet<&str> = HashSet::new();
    let mut seen_keys: HashSet<&str> = HashSet::new();
    let mut out = Vec::with_capacity(movements.len());
    for movement in movements {
        if seen_ids.contains(movement.id.as_str()) {
            continue;
        }
        if let Some(key) = movement.idempotency_key.as_deref() {
            if seen_keys.contains(key) {
                continue;
            }
        }
        seen_ids.insert(movement.id.as_str());
        if let Some(key) = movement.idempotency_key.as_deref() {
            seen_keys.insert(key);
        }
        out.push(movement.clone());
    }
    out
}

/// Apply the ledger and return one stock position per product, sorted by product id.
pub fn apply_ledger(
    movements: &[StockMovement],
    options: LedgerOptions,
) -> Result<Vec<ProductStock>, DomainError> {
    let mut ordered = dedupe_movements(movements);
    ordered.sort_by(|a, b| {
        a.at.cmp(&b.at)
            .then_with(|| a.id.cmp(&b.id))
    });
    let mut state: BTreeMap<String, (i64, Centimes)> = BTreeMap::new();
    for movement in &ordered {
        let entry = state
            .entry(movement.product_id.clone())
            .or_insert((0, Centimes::ZERO));
        let (current_qty, current_avg) = *entry;
        if movement.kind.is_incoming() && movement.quantity_milli.value() > 0 {
            let cost = movement.unit_cost.unwrap_or(current_avg);
            let (next_qty, next_avg) = weighted_average_cost(
                current_qty,
                current_avg,
                movement.quantity_milli.value(),
                cost,
            )?;
            *entry = (next_qty.value(), next_avg);
            continue;
        }
        let next_qty = current_qty
            .checked_add(movement.quantity_milli.value())
            .ok_or(DomainError::Overflow)?;
        if !options.allow_negative_stock && next_qty < 0 {
            return Err(DomainError::NegativeStock(movement.product_id.clone()));
        }
        *entry = (next_qty, current_avg);
    }
    let mut result = Vec::with_capacity(state.len());
    for (product_id, (qty, avg)) in state {
        let value_raw = divide_round_half_up(i128::from(qty) * i128::from(avg.value()), 1000)?;
        result.push(ProductStock {
            product_id,
            quantity_milli: QuantityMilli(qty),
            average_cost: avg,
            value: Centimes(value_raw),
            negative: qty < 0,
        });
    }
    Ok(result)
}

/// Stock for one product (zero when it has no movements).
pub fn stock_for_product(
    movements: &[StockMovement],
    product_id: &str,
    options: LedgerOptions,
) -> Result<ProductStock, DomainError> {
    Ok(apply_ledger(movements, options)?
        .into_iter()
        .find(|stock| stock.product_id == product_id)
        .unwrap_or(ProductStock {
            product_id: product_id.to_string(),
            quantity_milli: QuantityMilli::ZERO,
            average_cost: Centimes::ZERO,
            value: Centimes::ZERO,
            negative: false,
        }))
}

/// Sum the value of all stock positions.
pub fn total_stock_value(stocks: &[ProductStock]) -> Result<Centimes, DomainError> {
    Centimes::sum_iter(stocks.iter().map(|s| s.value))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mv(
        id: &str,
        at: &str,
        kind: MovementKind,
        qty: i64,
        cost: Option<i64>,
    ) -> StockMovement {
        StockMovement {
            id: id.to_string(),
            product_id: "p1".to_string(),
            at: at.to_string(),
            kind,
            quantity_milli: QuantityMilli(qty),
            unit_cost: cost.map(Centimes),
            reason: None,
            reference: None,
            idempotency_key: None,
        }
    }

    #[test]
    fn cmup_after_two_purchases() {
        let movements = vec![
            mv("1", "2026-01-01T10:00:00Z", MovementKind::Opening, 10_000, Some(1000)),
            mv("2", "2026-01-02T10:00:00Z", MovementKind::Purchase, 10_000, Some(1400)),
            mv("3", "2026-01-03T10:00:00Z", MovementKind::Sale, -5000, None),
        ];
        let stock = stock_for_product(&movements, "p1", LedgerOptions { allow_negative_stock: true }).unwrap();
        assert_eq!(stock.quantity_milli, QuantityMilli(15_000));
        assert_eq!(stock.average_cost, Centimes(1200));
        assert_eq!(stock.value, Centimes(18_000));
    }

    #[test]
    fn negative_stock_rejected_when_disabled() {
        let movements = vec![mv(
            "1",
            "2026-01-01T10:00:00Z",
            MovementKind::Sale,
            -1000,
            None,
        )];
        let result = apply_ledger(&movements, LedgerOptions { allow_negative_stock: false });
        assert!(matches!(result, Err(DomainError::NegativeStock(_))));
        assert!(apply_ledger(&movements, LedgerOptions { allow_negative_stock: true }).is_ok());
    }

    #[test]
    fn dedupes_ids_and_idempotency_keys() {
        let mut a = mv("1", "2026-01-01T10:00:00Z", MovementKind::Opening, 1000, Some(100));
        a.idempotency_key = Some("k1".to_string());
        let mut b = mv("2", "2026-01-01T10:01:00Z", MovementKind::Opening, 1000, Some(100));
        b.idempotency_key = Some("k1".to_string());
        let deduped = dedupe_movements(&[a.clone(), a, b]);
        assert_eq!(deduped.len(), 1);
    }

    #[test]
    fn incoming_from_negative_resets_average_cost() {
        let movements = vec![
            mv("1", "2026-01-01T10:00:00Z", MovementKind::Adjustment, -3000, None),
            mv("2", "2026-01-02T10:00:00Z", MovementKind::Purchase, 5000, Some(900)),
        ];
        let stock = stock_for_product(&movements, "p1", LedgerOptions { allow_negative_stock: true }).unwrap();
        assert_eq!(stock.quantity_milli, QuantityMilli(2000));
        assert_eq!(stock.average_cost, Centimes(900));
    }
}
