//! Isolated demo tenant, reset daily at Casablanca midnight.

use crate::auth;
use crate::models::{Business, User};
use crate::sales::{self, SaleInput, SaleLineInput, SalePaymentInput};
use crate::{audit, begin_purge_tx, lock_business};
use chrono::{DateTime, NaiveDate, Utc};
use sqlx::{PgPool, Row};
use uuid::Uuid;

/// Fixed demo tenant id.
pub const DEMO_BUSINESS_ID: Uuid = Uuid::from_u128(0x0000_0000_0000_7000_8000_0000_0000_0001);
/// Fixed demo user id.
pub const DEMO_USER_ID: Uuid = Uuid::from_u128(0x0000_0000_0000_7000_8000_0000_0000_0002);
/// Demo account email (cannot log in with a password).
pub const DEMO_EMAIL: &str = "demo@managie.ma";

const TENANT_TABLES: [&str; 20] = [
    "business_logos",
    "sale_payments",
    "sale_lines",
    "sales",
    "document_lines",
    "documents",
    "document_counters",
    "payment_allocations",
    "payments",
    "cash_movements",
    "cash_sessions",
    "stock_movements",
    "products",
    "tax_rates",
    "customers",
    "suppliers",
    "categories",
    "audit_log",
    "sync_changes",
    "idempotency_keys",
];

fn ean13(base12: &str) -> String {
    let digits: Vec<u32> = base12.chars().filter_map(|c| c.to_digit(10)).collect();
    let sum: u32 = digits
        .iter()
        .rev()
        .enumerate()
        .map(|(i, d)| d * if i % 2 == 0 { 3 } else { 1 })
        .sum();
    let check = (10 - sum % 10) % 10;
    format!("{base12}{check}")
}

async fn purge_tenant(pool: &PgPool, business_id: Uuid) -> Result<(), sqlx::Error> {
    let mut tx = begin_purge_tx(pool, business_id).await?;
    for table in TENANT_TABLES {
        let sql = format!("DELETE FROM {table} WHERE business_id = $1");
        sqlx::query(sqlx::AssertSqlSafe(sql)).bind(business_id).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(())
}

async fn seed_demo_data(pool: &PgPool, now: DateTime<Utc>) -> Result<(), sqlx::Error> {
    let mut tx = crate::begin_purge_tx(pool, DEMO_BUSINESS_ID).await?;
    auth::seed_business_defaults(&mut tx, DEMO_BUSINESS_ID).await?;
    let categories: [(&str, &str); 4] = [
        ("Épicerie", "مواد غذائية"),
        ("Boissons", "مشروبات"),
        ("Frais", "طازج"),
        ("Entretien", "منظفات"),
    ];
    let mut category_ids = Vec::new();
    for (name, name_ar) in categories {
        let id = Uuid::now_v7();
        sqlx::query("INSERT INTO categories (business_id, id, name, name_ar) VALUES ($1,$2,$3,$4)")
            .bind(DEMO_BUSINESS_ID)
            .bind(id)
            .bind(name)
            .bind(name_ar)
            .execute(&mut *tx)
            .await?;
        category_ids.push(id);
    }
    let suppliers: [(&str, &str, &str); 4] = [
        ("Lesieur Maroc", "Casablanca", "+212522345678"),
        ("Centrale Danone", "Salé", "+212537881230"),
        ("Cosumar", "Casablanca", "+212522901122"),
        ("Sidi Ali", "Fès", "+212535624409"),
    ];
    let mut supplier_ids = Vec::new();
    for (name, city, phone) in suppliers {
        let id = Uuid::now_v7();
        sqlx::query("INSERT INTO suppliers (business_id, id, name, city, phone) VALUES ($1,$2,$3,$4,$5)")
            .bind(DEMO_BUSINESS_ID)
            .bind(id)
            .bind(name)
            .bind(city)
            .bind(phone)
            .execute(&mut *tx)
            .await?;
        supplier_ids.push(id);
    }
    let customers: [(&str, &str, &str, Option<&str>, i64); 4] = [
        ("Épicerie Al Baraka", "Casablanca", "+212661247890", None, 2_000_000),
        ("Supérette Nour", "Rabat", "+212612456321", Some("001234567000089"), 1_500_000),
        ("Café Atlas", "Marrakech", "+212677093312", None, 1_000_000),
        ("Marché Central", "Fès", "+212655871044", None, 800_000),
    ];
    let mut customer_ids = Vec::new();
    for (name, city, phone, ice, limit) in customers {
        let id = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO customers (business_id, id, name, city, phone, ice, credit_limit) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        )
        .bind(DEMO_BUSINESS_ID)
        .bind(id)
        .bind(name)
        .bind(city)
        .bind(phone)
        .bind(ice)
        .bind(limit)
        .execute(&mut *tx)
        .await?;
        customer_ids.push(id);
    }
    let products: [(&str, &str, &str, &str, i64, i64, i64, i64, usize, usize); 12] = [
        ("Huile de table Lesieur 5L", "زيت المائدة ليزيور 5 لتر", "LES-5L", "piece", 7400, 8900, 24_000, 18_000, 0, 0),
        ("Farine Marion 10kg", "دقيق ماريون 10 كغ", "MAR-10K", "piece", 6500, 7800, 20_000, 42_000, 0, 1),
        ("Sucre Cosumar 1kg", "سكر كوسومار 1 كغ", "COS-1K", "piece", 750, 950, 30_000, 6_000, 0, 2),
        ("Thé Sultan 200g", "شاي سلطان 200 غ", "SUL-200", "piece", 1900, 2400, 40_000, 96_000, 1, 0),
        ("Lait Centrale 1L", "حليب سنطرال 1 لتر", "CEN-1L", "piece", 650, 800, 48_000, 34_000, 2, 1),
        ("Coca-Cola 1.5L", "كوكا كولا 1.5 لتر", "COC-15L", "piece", 850, 1100, 60_000, 120_000, 1, 0),
        ("Eau Sidi Ali 1.5L (x6)", "ماء سيدي علي 1.5 لتر (6)", "SID-6P", "pack", 2800, 3400, 25_000, 8_000, 1, 3),
        ("Café Dubois 250g", "قهوة دوبوا 250 غ", "DUB-250", "piece", 3600, 4600, 20_000, 27_000, 0, 0),
        ("Riz Tanit 1kg", "أرز تانيت 1 كغ", "TAN-1K", "piece", 1100, 1400, 30_000, 65_000, 0, 1),
        ("Lessive Tide 2kg", "مسحوق تايد 2 كغ", "TID-2K", "piece", 2400, 3200, 18_000, 12_000, 3, 2),
        ("Couscous Dari 1kg", "كسكس داري 1 كغ", "DAR-1K", "piece", 900, 1200, 25_000, 54_000, 0, 0),
        ("Yaourt Jaouda x8", "ياغورت جودة x8", "JAO-8P", "pack", 1400, 1900, 15_000, 4_000, 2, 1),
    ];
    let mut product_ids = Vec::new();
    for (index, (name, name_ar, sku, unit, purchase, sell, min_stock, stock, cat, sup)) in products.iter().enumerate() {
        let id = Uuid::now_v7();
        let barcode = ean13(&format!("6111001000{:02}", index + 1));
        sqlx::query(
            "INSERT INTO products (business_id, id, name, name_ar, sku, barcodes, category_id, supplier_id,
                 unit, purchase_price, sell_price, tax_rate_id, min_stock_milli, reorder_qty_milli, active)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'tva20',$12,$13,true)",
        )
        .bind(DEMO_BUSINESS_ID)
        .bind(id)
        .bind(name)
        .bind(name_ar)
        .bind(sku)
        .bind(vec![barcode])
        .bind(category_ids[*cat])
        .bind(supplier_ids[*sup])
        .bind(unit)
        .bind(*purchase)
        .bind(*sell)
        .bind(*min_stock)
        .bind(*min_stock)
        .execute(&mut *tx)
        .await?;
        sqlx::query(
            "INSERT INTO stock_movements (business_id, id, product_id, at, kind, quantity_milli, unit_cost, idempotency_key)
             VALUES ($1,$2,$3,$4,'opening',$5,$6,$7)",
        )
        .bind(DEMO_BUSINESS_ID)
        .bind(Uuid::now_v7())
        .bind(id)
        .bind(now - chrono::Duration::days(3))
        .bind(*stock)
        .bind(*purchase)
        .bind(format!("demo-opening-{id}"))
        .execute(&mut *tx)
        .await?;
        product_ids.push(id);
    }
    tx.commit().await?;

    // Two sample sales: one cash, one credit with an issued invoice.
    let mut tx = crate::begin_tenant_tx(pool, DEMO_BUSINESS_ID).await?;
    let business = lock_business(&mut tx, DEMO_BUSINESS_ID).await?;
    let cash_sale = SaleInput {
        id: None,
        customer_id: Some(customer_ids[0]),
        lines: vec![
            SaleLineInput { product_id: product_ids[0], quantity_milli: 2000, unit_price: None },
            SaleLineInput { product_id: product_ids[3], quantity_milli: 4000, unit_price: None },
            SaleLineInput { product_id: product_ids[4], quantity_milli: 1000, unit_price: None },
        ],
        payments: vec![SalePaymentInput { method: "cash".to_string(), amount: 20_000 }],
        note: None,
        create_invoice: true,
        due_days: Some(15),
        idempotency_key: Some("demo-sale-1".to_string()),
        at: Some(now - chrono::Duration::hours(2)),
        pay_token: None,
    };
    let _ = sales::create_sale_locked(&mut tx, &business, Some(DEMO_USER_ID), now, &cash_sale).await?;
    let credit_sale = SaleInput {
        id: None,
        customer_id: Some(customer_ids[1]),
        lines: vec![
            SaleLineInput { product_id: product_ids[0], quantity_milli: 3500, unit_price: None },
            SaleLineInput { product_id: product_ids[5], quantity_milli: 1000, unit_price: None },
            SaleLineInput { product_id: product_ids[8], quantity_milli: 1000, unit_price: None },
        ],
        payments: vec![SalePaymentInput { method: "credit".to_string(), amount: 0 }],
        note: Some("Vente à crédit (démo)".to_string()),
        create_invoice: true,
        due_days: Some(5),
        idempotency_key: Some("demo-sale-2".to_string()),
        at: Some(now - chrono::Duration::hours(1)),
        pay_token: None,
    };
    let _ = sales::create_sale_locked(&mut tx, &business, Some(DEMO_USER_ID), now, &credit_sale).await?;
    audit(
        &mut tx,
        DEMO_BUSINESS_ID,
        Some(DEMO_USER_ID),
        "demo.seeded",
        "business",
        Some(&DEMO_BUSINESS_ID.to_string()),
        &serde_json::json!({"products": 12}),
    )
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Ensure the demo tenant exists and is fresh for today (Casablanca). Returns the business and demo user.
pub async fn ensure_demo(pool: &PgPool, now: DateTime<Utc>) -> Result<(Business, User), sqlx::Error> {
    let parts = managie_domain::time::casablanca_parts(now);
    let today: NaiveDate = chrono::NaiveDate::from_ymd_opt(parts.year, parts.month, parts.day)
        .unwrap_or_else(|| now.date_naive());

    // Demo user (cannot log in: password hash is a non-PHC marker).
    sqlx::query(
        "INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, 'Équipe démo', '!demo')
         ON CONFLICT (id) DO NOTHING",
    )
    .bind(DEMO_USER_ID)
    .bind(DEMO_EMAIL)
    .execute(pool)
    .await?;

    let existing = sqlx::query_as::<_, Business>("SELECT * FROM businesses WHERE id = $1")
        .bind(DEMO_BUSINESS_ID)
        .fetch_optional(pool)
        .await?;

    let needs_seed = match &existing {
        None => true,
        Some(business) => business.demo_reset_on != Some(today) || business.cell_id.is_empty(),
    };

    if existing.is_none() {
        sqlx::query(
            "INSERT INTO businesses (id, name, legal_form, capital, address, city, ice, if_number, rc, rc_tribunal,
                 patente, cnss, rib, phone, email, subject_to_tva, business_type, modules, allow_negative_stock,
                 default_tax_mode, invoice_prefix, credit_policy, is_demo, demo_reset_on)
             VALUES ($1, 'Épicerie Al Baraka (démo)', 'SARL', '100 000 DH', '12, rue de la Liberté, Quartier Maarif',
                 'Casablanca', '001234567000089', '12345678', '123456', 'Casablanca', '12345678', '1234567',
                 '011780000012345678901234', '+212522123456', 'contact@albaraka.example', true, 'epicerie',
                 $2, true, 'ttc', 'FA', 'block', true, $3)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(DEMO_BUSINESS_ID)
        .bind(vec!["dashboard","catalogue","stock","pos","sales","purchases","clients","reports","cash","settings"].into_iter().map(String::from).collect::<Vec<_>>())
        .bind(today)
        .execute(pool)
        .await?;
    }
    sqlx::query(
        "INSERT INTO memberships (business_id, user_id, role) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING",
    )
    .bind(DEMO_BUSINESS_ID)
    .bind(DEMO_USER_ID)
    .execute(pool)
    .await?;
    if needs_seed {
        if existing.is_some() {
            purge_tenant(pool, DEMO_BUSINESS_ID).await?;
        }
        seed_demo_data(pool, now).await?;
        sqlx::query("UPDATE businesses SET demo_reset_on = $2, updated_at = now() WHERE id = $1")
            .bind(DEMO_BUSINESS_ID)
            .bind(today)
            .execute(pool)
            .await?;
    }
    let business = sqlx::query_as::<_, Business>("SELECT * FROM businesses WHERE id = $1")
        .bind(DEMO_BUSINESS_ID)
        .fetch_one(pool)
        .await?;
    let row = sqlx::query("SELECT id, email, name, created_at FROM users WHERE id = $1")
        .bind(DEMO_USER_ID)
        .fetch_one(pool)
        .await?;
    let user = User {
        id: row.get("id"),
        email: row.get("email"),
        name: row.get("name"),
        created_at: row.get("created_at"),
    };
    Ok((business, user))
}
