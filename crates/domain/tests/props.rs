//! Property-based tests for the core invariants.

use managie_domain::credit::{InvoiceBalance, allocate_payment};
use managie_domain::csv::{parse_csv, to_csv};
use managie_domain::ledger::{LedgerOptions, MovementKind, StockMovement, apply_ledger};
use managie_domain::money::{Centimes, QuantityMilli, divide_round_half_up, format_money, MoneyLocale, parse_amount_to_centimes};
use managie_domain::tax::{DocumentLineInput, TaxMode, compute_document, compute_line};
use managie_domain::words::amount_in_words;
use proptest::prelude::*;

fn arb_mode() -> impl Strategy<Value = TaxMode> {
    prop_oneof![Just(TaxMode::Ttc), Just(TaxMode::Ht), Just(TaxMode::Exempt)]
}

fn arb_rate() -> impl Strategy<Value = u32> {
    prop_oneof![Just(0u32), Just(700), Just(1000), Just(1400), Just(2000), 0u32..=10000]
}

proptest! {
    #[test]
    fn line_net_plus_tax_equals_gross(price in 0i64..10_000_000, qty in 1i64..100_000, bps in arb_rate(), mode in arb_mode()) {
        let line = DocumentLineInput {
            id: "l".to_string(),
            unit_price: Centimes(price),
            quantity_milli: QuantityMilli(qty),
            tax_rate_basis_points: bps,
            tax_mode: mode,
        };
        let out = compute_line(&line).unwrap();
        prop_assert_eq!(out.net + out.tax, out.gross);
        prop_assert!(out.net >= Centimes::ZERO);
        prop_assert!(out.tax >= Centimes::ZERO);
        if mode == TaxMode::Exempt || bps == 0 {
            prop_assert_eq!(out.tax, Centimes::ZERO);
        }
    }

    #[test]
    fn document_totals_are_additive(prices in prop::collection::vec((0i64..1_000_000, 1i64..10_000, arb_rate(), arb_mode()), 1..8)) {
        let lines: Vec<DocumentLineInput> = prices.iter().enumerate().map(|(i, (p, q, b, m))| DocumentLineInput {
            id: format!("l{i}"),
            unit_price: Centimes(*p),
            quantity_milli: QuantityMilli(*q),
            tax_rate_basis_points: *b,
            tax_mode: *m,
        }).collect();
        let totals = compute_document(&lines).unwrap();
        let net_sum: i64 = totals.net_by_rate.values().map(|c| c.value()).sum();
        let tax_sum: i64 = totals.tax_by_rate.values().map(|c| c.value()).sum();
        prop_assert_eq!(net_sum, totals.total_net.value());
        prop_assert_eq!(tax_sum, totals.total_tax.value());
        prop_assert_eq!(totals.total_net + totals.total_tax, totals.total_gross);
    }

    #[test]
    fn parse_then_format_is_stable(value in 0i64..100_000_000_00) {
        let amount = Centimes(value);
        let fr = format_money(MoneyLocale::Fr, amount);
        let en = format_money(MoneyLocale::En, amount);
        let ar = format_money(MoneyLocale::Ar, amount);
        prop_assert!(fr.ends_with(" DH"));
        prop_assert!(en.starts_with("MAD "));
        prop_assert!(ar.ends_with(" د.م."));
        let stripped_fr = fr.trim_end_matches(" DH").replace(' ', "").replace(',', ".");
        let stripped_en = en.trim_start_matches("MAD ").replace(',', "");
        prop_assert_eq!(parse_amount_to_centimes(&stripped_fr).unwrap(), amount);
        prop_assert_eq!(parse_amount_to_centimes(&stripped_en).unwrap(), amount);
    }

    #[test]
    fn allocation_never_exceeds_amount(amount in 0i64..10_000_000, totals in prop::collection::vec((0i64..2_000_000, 0i64..2_000_000), 0..10)) {
        let invoices: Vec<InvoiceBalance> = totals.iter().enumerate().map(|(i, (total, paid))| InvoiceBalance {
            id: format!("i{i}"),
            issued_at: "2026-12-01T10:00:00Z".to_string(),
            due_date: format!("2026-12-{:02}", 1 + (i % 28)),
            total: Centimes(*total),
            paid: Centimes((*paid).min(*total)),
        }).collect();
        let result = allocate_payment(&invoices, Centimes(amount)).unwrap();
        let allocated: i64 = result.allocations.iter().map(|a| a.amount.value()).sum();
        prop_assert_eq!(allocated + result.unallocated.value(), amount);
        for alloc in &result.allocations {
            let original = invoices.iter().find(|i| i.id == alloc.invoice_id).unwrap();
            prop_assert!(alloc.amount.value() <= original.total.value() - original.paid.value());
        }
    }

    #[test]
    fn ledger_value_is_consistent(events in prop::collection::vec((0u8..3, 1i64..20_000, 0i64..50_000), 1..30)) {
        let mut movements = Vec::new();
        for (i, (kind_sel, qty, cost)) in events.iter().enumerate() {
            let (kind, signed) = match kind_sel {
                0 => (MovementKind::Opening, *qty),
                1 => (MovementKind::Purchase, *qty),
                _ => (MovementKind::Sale, -*qty),
            };
            movements.push(StockMovement {
                id: format!("m{i:04}"),
                product_id: "p".to_string(),
                at: format!("2026-01-01T00:{:02}:{:02}Z", i / 60 % 60, i % 60),
                kind,
                quantity_milli: QuantityMilli(signed),
                unit_cost: Some(Centimes(*cost)),
                reason: None,
                reference: None,
                idempotency_key: None,
            });
        }
        let stocks = apply_ledger(&movements, LedgerOptions { allow_negative_stock: true }).unwrap();
        prop_assert_eq!(stocks.len(), 1);
        let stock = &stocks[0];
        let expected_qty: i64 = movements.iter().map(|m| m.quantity_milli.value()).sum();
        prop_assert_eq!(stock.quantity_milli.value(), expected_qty);
        prop_assert!(stock.average_cost.value() >= 0);
        let expected_value = divide_round_half_up(stock.quantity_milli.value() as i128 * stock.average_cost.value() as i128, 1000).unwrap();
        prop_assert_eq!(stock.value.value(), expected_value);
        let again = apply_ledger(&movements, LedgerOptions { allow_negative_stock: true }).unwrap();
        prop_assert_eq!(again, stocks);
    }

    #[test]
    fn words_never_panic(amount in -100_000_000_00i64..100_000_000_00) {
        let fr = amount_in_words("fr", Centimes(amount));
        let ar = amount_in_words("ar", Centimes(amount));
        prop_assert!(!fr.is_empty());
        prop_assert!(!ar.is_empty());
    }

    #[test]
    fn csv_roundtrip_for_safe_values(cells in prop::collection::vec("[a-zA-Z0-9 ]{0,20}", 1..5)) {
        let rows = vec![cells.clone()];
        let mut csv = to_csv(&rows);
        csv.push_str("\r\n");
        let parsed = parse_csv(&csv).unwrap();
        prop_assert_eq!(parsed.len(), 1);
        prop_assert_eq!(&parsed[0].cells, &cells);
    }

    #[test]
    fn csv_neutralizes_leading_formula_chars(prefix in prop_oneof![Just("="), Just("+"), Just("-"), Just("@")], rest in "[A-Za-z0-9]{0,10}") {
        let value = format!("{prefix}{rest}");
        let csv = to_csv(&[vec![value.clone()]]);
        prop_assert!(csv.starts_with('\''));
    }
}
