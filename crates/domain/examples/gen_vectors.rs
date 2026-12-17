//! Generate conformance vectors consumed by `@managie/domain-ts` tests.
//! Run: `cargo run -p managie-domain --example gen_vectors > packages/domain-ts/test/conformance-vectors.json`

use managie_domain::credit::{InvoiceBalance, allocate_payment};
use managie_domain::csv::{neutralize_spreadsheet_cell, parse_csv, to_csv};
use managie_domain::identifiers::{format_moroccan_phone, is_valid_ice, normalize_moroccan_phone};
use managie_domain::invoice::PaymentStatus;
use managie_domain::ledger::{LedgerOptions, MovementKind, StockMovement, apply_ledger};
use managie_domain::money::{
    Centimes, MoneyLocale, QuantityMilli, format_money, parse_amount_to_centimes,
};
use managie_domain::numbering::format_document_number;
use managie_domain::tax::{DocumentLineInput, TaxMode, compute_document};
use managie_domain::words::amount_in_words;
use serde_json::json;

fn line(id: &str, price: i64, qty: i64, bps: u32, mode: TaxMode) -> DocumentLineInput {
    DocumentLineInput {
        id: id.to_string(),
        unit_price: Centimes(price),
        quantity_milli: QuantityMilli(qty),
        tax_rate_basis_points: bps,
        tax_mode: mode,
    }
}

fn main() {
    let money_amounts = [0i64, 5, 50, 100, 995, 1200, -50, 1_236_300, 9_999_999_999];
    let money: Vec<_> = money_amounts
        .iter()
        .map(|v| {
            json!({
                "centimes": v,
                "fr": format_money(MoneyLocale::Fr, Centimes(*v)),
                "en": format_money(MoneyLocale::En, Centimes(*v)),
                "ar": format_money(MoneyLocale::Ar, Centimes(*v)),
            })
        })
        .collect();

    let parse_cases = ["12 363,50", "12363.5", "7", "-0,5", "0,01", "abc", "12,345"];
    let parsed: Vec<_> = parse_cases
        .iter()
        .map(|input| match parse_amount_to_centimes(input) {
            Ok(c) => json!({"input": input, "ok": true, "centimes": c.value()}),
            Err(_) => json!({"input": input, "ok": false, "centimes": null}),
        })
        .collect();

    let lines = vec![
        line("a", 1200, 1000, 2000, TaxMode::Ttc),
        line("b", 1100, 2000, 1000, TaxMode::Ht),
        line("c", 500, 1000, 0, TaxMode::Exempt),
        line("d", 333, 1500, 2000, TaxMode::Ht),
    ];
    let totals = compute_document(&lines).unwrap();
    let tax = json!({
        "lines": lines,
        "totals": totals,
    });

    let movements = vec![
        StockMovement {
            id: "1".into(),
            product_id: "p1".into(),
            at: "2026-01-01T10:00:00Z".into(),
            kind: MovementKind::Opening,
            quantity_milli: QuantityMilli(10_000),
            unit_cost: Some(Centimes(1000)),
            reason: None,
            reference: None,
            idempotency_key: None,
        },
        StockMovement {
            id: "2".into(),
            product_id: "p1".into(),
            at: "2026-01-02T10:00:00Z".into(),
            kind: MovementKind::Purchase,
            quantity_milli: QuantityMilli(10_000),
            unit_cost: Some(Centimes(1400)),
            reason: None,
            reference: None,
            idempotency_key: None,
        },
        StockMovement {
            id: "3".into(),
            product_id: "p1".into(),
            at: "2026-01-03T10:00:00Z".into(),
            kind: MovementKind::Sale,
            quantity_milli: QuantityMilli(-5000),
            unit_cost: None,
            reason: None,
            reference: None,
            idempotency_key: None,
        },
    ];
    let stocks = apply_ledger(&movements, LedgerOptions { allow_negative_stock: true }).unwrap();

    let invoices = vec![
        InvoiceBalance {
            id: "b".into(),
            issued_at: "2026-12-01T10:00:00Z".into(),
            due_date: "2026-12-20".into(),
            total: Centimes(5000),
            paid: Centimes(0),
        },
        InvoiceBalance {
            id: "a".into(),
            issued_at: "2026-12-01T10:00:00Z".into(),
            due_date: "2026-12-10".into(),
            total: Centimes(3000),
            paid: Centimes(1000),
        },
    ];
    let allocation = allocate_payment(&invoices, Centimes(6000)).unwrap();

    let words = [0i64, 100, 200, 8_050, 7_111, 123_456_789, -100]
        .iter()
        .map(|v| {
            json!({
                "centimes": v,
                "fr": amount_in_words("fr", Centimes(*v)),
                "ar": amount_in_words("ar", Centimes(*v)),
            })
        })
        .collect::<Vec<_>>();

    let csv_rows = vec![
        vec!["name".to_string(), "note".to_string()],
        vec!["Thé, 200g".to_string(), "=cmd|' /C calc'!A0".to_string()],
        vec!["Safé".to_string(), "+212600000000".to_string()],
    ];

    let output = json!({
        "money": money,
        "parse": parsed,
        "tax": tax,
        "ledger": stocks,
        "allocation": allocation,
        "words": words,
        "numbers": {
            "facture": format_document_number("FA", 2026, 1).unwrap(),
            "big": format_document_number("FA", 2026, 12345).unwrap(),
        },
        "identifiers": {
            "ice_valid": is_valid_ice("001234567000089"),
            "ice_invalid": is_valid_ice("1234"),
            "phone_national": normalize_moroccan_phone("06 12 34 55 66").unwrap(),
            "phone_display": format_moroccan_phone("+212612345566"),
        },
        "csv": {
            "text": to_csv(&csv_rows),
            "neutralized": neutralize_spreadsheet_cell("=1+1"),
            "parsed_quoted": parse_csv("a,b\r\n\"hello, \"\"world\"\"\",2\r\n").unwrap(),
            "parsed_unterminated_error": parse_csv("\"oops").is_err(),
        },
        "payment_status": {
            "unpaid": PaymentStatus::Unpaid,
            "partial": PaymentStatus::Partial,
            "paid": PaymentStatus::Paid,
        },
    });
    println!("{}", serde_json::to_string_pretty(&output).unwrap());
}
