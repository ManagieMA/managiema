#!/usr/bin/env bun
/**
 * `bun run test:api`: end-to-end API smoke test against a running API + Postgres.
 *
 * It registers two throw-away businesses and verifies the money/stock/credit
 * invariants that matter most to a shopkeeper:
 *   - cash tenders are stored net of change, so the Z report and method totals are exact
 *   - credit sales create an issued invoice and customer debt
 *   - a credit note (avoir) clears the invoice balance and cannot be issued twice
 *   - customer payments allocate FIFO and reduce the balance
 *   - tenant isolation rejects cross-business access
 *   - hostile inputs are rejected with 4xx, never 500
 *
 * Usage: API_URL=http://127.0.0.1:8080 bun tools/api-smoke.ts
 */

const API = (process.env.API_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");
let passed = 0;
const failures: string[] = [];

function check(name: string, condition: unknown, detail?: unknown): void {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.error(`  FAIL  ${name}${detail === undefined ? "" : ` :: ${JSON.stringify(detail)}`}`);
  }
}

interface ApiResponse {
  status: number;
  body: any;
}

async function call(
  method: string,
  path: string,
  options: { token?: string; businessId?: string; body?: unknown } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.businessId) headers["x-business-id"] = options.businessId;
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

async function register(tag: string): Promise<{ token: string; businessId: string; userId: string }> {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const res = await call("POST", "/v1/auth/register", {
    body: {
      email: `ship-${tag}-${stamp}@example.ma`,
      password: `ShipCheck-${stamp}-Zx`,
      name: `Test ${tag}`,
      business_name: `Boutique ${tag}`,
      business_type: "epicerie",
    },
  });
  if (res.status !== 201) throw new Error(`register failed (${res.status}): ${JSON.stringify(res.body)}`);
  const token = res.body.access_token as string;
  const businessId = res.body.businesses[0].business.id as string;
  const userId = res.body.user.id as string;
  return { token, businessId, userId };
}

async function main(): Promise<void> {
  console.log(`managie API smoke test -> ${API}`);
  const health = await call("GET", "/healthz");
  if (health.status !== 200) throw new Error(`API not healthy: ${health.status}`);

  console.log("\n[1] Register business A and set legal identity");
  const a = await register("a");
  const patched = await call("PATCH", "/v1/businesses/current", {
    token: a.token,
    businessId: a.businessId,
    body: {
      name: "Boutique Ship A",
      ice: "001234567000089",
      business_type: "epicerie",
      subject_to_tva: true,
      default_tax_mode: "ttc",
      allow_negative_stock: true,
    },
  });
  check("PATCH business current returns 200", patched.status === 200, patched.body);

  console.log("\n[2] Catalogue and customer");
  const productRes = await call("POST", "/v1/products", {
    token: a.token,
    businessId: a.businessId,
    body: {
      name: "Huile Lesieur 5L",
      sell_price: 8000,
      purchase_price: 5000,
      tax_rate_id: "tva20",
      stock_milli: 10_000,
      min_stock_milli: 2000,
    },
  });
  check("create product with opening stock returns 201", productRes.status === 201, productRes.body);
  const productId = productRes.body.id as string;

  const customerRes = await call("POST", "/v1/customers", {
    token: a.token,
    businessId: a.businessId,
    body: { name: "Épicerie Al Baraka", phone: "+212661247890", credit_limit: 2_000_000 },
  });
  check("create customer returns 201", customerRes.status === 201, customerRes.body);
  const customerId = customerRes.body.id as string;

  const customersList = await call("GET", "/v1/customers", { token: a.token, businessId: a.businessId });
  check("list customers returns 200 with new CRM columns", customersList.status === 200 && Array.isArray(customersList.body) && customersList.body.length === 1, customersList.body);
  const suppliersList = await call("GET", "/v1/suppliers", { token: a.token, businessId: a.businessId });
  check("list suppliers returns 200", suppliersList.status === 200, suppliersList.body);

  console.log("\n[2b] Credit policy and limit enforcement");
  const smallCustomer = await call("POST", "/v1/customers", {
    token: a.token,
    businessId: a.businessId,
    body: { name: "Petit Crédit", credit_limit: 5000 },
  });
  check("create customer with 50,00 DH credit limit returns 201", smallCustomer.status === 201, smallCustomer.body);
  const smallCustomerId = smallCustomer.body.id as string;
  const overLimit = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: { customer_id: smallCustomerId, lines: [{ product_id: productId, quantity_milli: 1000 }] },
  });
  check("credit sale above customer credit_limit is rejected (400)", overLimit.status === 400 && /credit limit/i.test(String(overLimit.body?.detail ?? "")), overLimit.body);
  const policyOff = await call("PATCH", "/v1/businesses/current", {
    token: a.token,
    businessId: a.businessId,
    body: { name: "Boutique Ship A", ice: "001234567000089", business_type: "epicerie", subject_to_tva: true, default_tax_mode: "ttc", allow_negative_stock: true, credit_policy: "off" },
  });
  check("PATCH business credit_policy=off returns 200", policyOff.status === 200 && policyOff.body?.credit_policy === "off", policyOff.body);
  const creditOff = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: { customer_id: smallCustomerId, lines: [{ product_id: productId, quantity_milli: 1000 }] },
  });
  check("credit sale rejected when credit_policy is off (400)", creditOff.status === 400 && /credit sales are disabled/i.test(String(creditOff.body?.detail ?? "")), creditOff.body);
  const policyBack = await call("PATCH", "/v1/businesses/current", {
    token: a.token,
    businessId: a.businessId,
    body: { name: "Boutique Ship A", ice: "001234567000089", business_type: "epicerie", subject_to_tva: true, default_tax_mode: "ttc", allow_negative_stock: true, credit_policy: "block" },
  });
  check("PATCH business credit_policy=block restores", policyBack.status === 200 && policyBack.body?.credit_policy === "block", policyBack.body);

  console.log("\n[3] Cash session + cash sale with change (P0)");
  const open = await call("POST", "/v1/cash/sessions", {
    token: a.token,
    businessId: a.businessId,
    body: { opening_float: 50_000 },
  });
  check("open cash session returns 201", open.status === 201, open.body);
  const sessionId = open.body.id as string;

  const cashSale = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: {
      lines: [{ product_id: productId, quantity_milli: 1000 }],
      payments: [{ method: "cash", amount: 10_000 }],
    },
  });
  check("cash sale returns 201", cashSale.status === 201, cashSale.body);
  const sale = cashSale.body;
  check("sale total is 80,00 DH (TTC)", sale?.sale?.total === 8000, sale?.sale);
  check("sale reference includes the Casablanca year", /^V-\d{4}-\d+$/.test(String(sale?.sale?.ref_ ?? "")), sale?.sale?.ref_);
  check("sale change due is 20,00 DH", sale?.sale?.change_due === 2000, sale?.sale);
  check("sale paid is 80,00 DH (not the tendered 100,00 DH)", sale?.sale?.paid === 8000, sale?.sale);
  check(
    "cash tender row is stored net of change (8000)",
    sale?.payments?.length === 1 && sale.payments[0].method === "cash" && sale.payments[0].amount === 8000,
    sale?.payments,
  );

  const z1 = await call("GET", `/v1/cash/sessions/${sessionId}/zreport`, { token: a.token, businessId: a.businessId });
  check("Z report returns 200", z1.status === 200, z1.body);
  check("Z report cash sales = 80,00 DH (no change inflation)", z1.body?.cash_sales === 8000, z1.body);
  check("Z report expected cash = 500,00 + 80,00 = 580,00 DH", z1.body?.expected_cash === 58_000, z1.body);
  const cashMethod = z1.body?.by_method?.find((m: any) => m.method === "cash");
  check("Z report cash method total = 80,00 DH", cashMethod?.amount === 8000, z1.body?.by_method);

  console.log("\n[4] Credit sale -> invoice -> credit note clears debt (P0)");
  const creditSale = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: {
      customer_id: customerId,
      lines: [{ product_id: productId, quantity_milli: 2000 }],
    },
  });
  check("credit sale returns 201", creditSale.status === 201, creditSale.body);
  const creditDetail = creditSale.body;
  check("credit sale total is 160,00 DH", creditDetail?.sale?.total === 16_000, creditDetail?.sale);
  check("credit sale has one credit tender of 160,00 DH", creditDetail?.payments?.length === 1 && creditDetail.payments[0].method === "credit" && creditDetail.payments[0].amount === 16_000, creditDetail?.payments);
  check("credit sale issued an invoice", Boolean(creditDetail?.invoice_id && creditDetail?.invoice_number), creditDetail);

  const custAfterSale = await call("GET", `/v1/customers/${customerId}`, { token: a.token, businessId: a.businessId });
  check("customer balance after credit sale = 160,00 DH", custAfterSale.body?.balance === 16_000, custAfterSale.body);
  const ageing1 = await call("GET", "/v1/reports/ageing", { token: a.token, businessId: a.businessId });
  check("ageing total = 160,00 DH", ageing1.body?.total === 16_000, ageing1.body);

  const invoiceId = creditDetail.invoice_id as string;
  const creditNote = await call("POST", `/v1/documents/${invoiceId}/credit-note`, {
    token: a.token,
    businessId: a.businessId,
    body: { reason: "Retour marchandise" },
  });
  check("credit note returns 201 and is issued", creditNote.status === 201 && creditNote.body?.document?.status === "issued", creditNote.body);

  const custAfterCredit = await call("GET", `/v1/customers/${customerId}`, { token: a.token, businessId: a.businessId });
  check("customer balance after credit note = 0", custAfterCredit.body?.balance === 0, custAfterCredit.body);
  const ageing2 = await call("GET", "/v1/reports/ageing", { token: a.token, businessId: a.businessId });
  check("ageing total after credit note = 0", ageing2.body?.total === 0, ageing2.body);

  const secondCredit = await call("POST", `/v1/documents/${invoiceId}/credit-note`, {
    token: a.token,
    businessId: a.businessId,
    body: { reason: "Doublon" },
  });
  check("second credit note on same invoice is rejected (400)", secondCredit.status === 400, secondCredit.body);

  console.log("\n[5] Payment allocation and reports");
  const creditSale2 = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: { customer_id: customerId, lines: [{ product_id: productId, quantity_milli: 1250 }] },
  });
  check("second credit sale returns 201", creditSale2.status === 201, creditSale2.body);
  check("second credit sale total = 100,00 DH", creditSale2.body?.sale?.total === 10_000, creditSale2.body?.sale);

  const payment = await call("POST", "/v1/payments", {
    token: a.token,
    businessId: a.businessId,
    body: { customer_id: customerId, amount: 4000, method: "cash" },
  });
  check("partial payment returns 201", payment.status === 201, payment.body);
  check("customer balance after 40,00 DH payment = 60,00 DH", payment.body?.customer_balance === 6000, payment.body);
  check("payment has one allocation of 40,00 DH", payment.body?.allocations?.length === 1 && payment.body.allocations[0].amount === 4000, payment.body?.allocations);
  check("payment row includes cash_session_id field", payment.body?.payment && "cash_session_id" in payment.body.payment, payment.body?.payment);
  check("cash customer payment is linked to the open cash session", payment.body?.payment?.cash_session_id === sessionId, payment.body?.payment);
  const zPayment = await call("GET", `/v1/cash/sessions/${sessionId}/zreport`, { token: a.token, businessId: a.businessId });
  check("Z report includes cash customer payment (500 + 80 + 40 = 620,00 DH)", zPayment.body?.expected_cash === 62_000, zPayment.body);
  const zPaymentCash = zPayment.body?.by_method?.find((m: any) => m.method === "cash");
  check("Z report cash method combines sale 80,00 DH + payment 40,00 DH", zPaymentCash?.amount === 12_000, zPayment.body?.by_method);

  const overpay = await call("POST", "/v1/payments", {
    token: a.token,
    businessId: a.businessId,
    body: { customer_id: customerId, amount: 99_999, method: "cash" },
  });
  check("overpayment is rejected (400, not 500)", overpay.status === 400, overpay.body);

  const paymentsList = await call("GET", "/v1/payments", { token: a.token, businessId: a.businessId });
  check("list payments returns 200", paymentsList.status === 200 && Array.isArray(paymentsList.body) && paymentsList.body.length === 1, paymentsList.body);

  const summary = await call("GET", "/v1/reports/summary", { token: a.token, businessId: a.businessId });
  check("summary returns 200", summary.status === 200, summary.body);
  const summaryCash = summary.body?.by_method?.find((m: any) => m.method === "cash");
  check("summary cash payments = 80,00 DH (not 100,00 tendered)", summaryCash?.amount === 8000, summary.body?.by_method);
  const casaToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const datedSummary = await call("GET", `/v1/reports/summary?from=${casaToday}`, { token: a.token, businessId: a.businessId });
  check("summary accepts a date-only bound (Casablanca day)", datedSummary.status === 200 && datedSummary.body?.sales_count >= 1, datedSummary.body);
  const emptyRange = await call("GET", `/v1/reports/summary?from=${casaToday}&to=${casaToday}`, { token: a.token, businessId: a.businessId });
  check("empty date range is rejected (400)", emptyRange.status === 400, emptyRange.body);
  const badRange = await call("GET", "/v1/reports/summary?from=not-a-date", { token: a.token, businessId: a.businessId });
  check("invalid date bound is rejected (400)", badRange.status === 400, badRange.body);

  const logoNone = await call("GET", "/v1/businesses/current/logo", { token: a.token, businessId: a.businessId });
  check("logo GET returns 204 when no logo is uploaded", logoNone.status === 204, logoNone.body);
  const logoBad = await call("PUT", "/v1/businesses/current/logo", { token: a.token, businessId: a.businessId, body: { data_base64: "aGVsbG8=" } });
  check("logo PUT rejects non-image data (400)", logoBad.status === 400, logoBad.body);
  const tinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+7Y2zjwAAAABJRU5ErkJggg==";
  const logoPut = await call("PUT", "/v1/businesses/current/logo", { token: a.token, businessId: a.businessId, body: { data_base64: tinyPng } });
  check("logo PUT stores a PNG (204)", logoPut.status === 204, logoPut.body);
  const logoGet = await call("GET", "/v1/businesses/current/logo", { token: a.token, businessId: a.businessId });
  check("logo GET returns 200 after upload", logoGet.status === 200, logoGet.status);
  const logoDel = await call("DELETE", "/v1/businesses/current/logo", { token: a.token, businessId: a.businessId });
  const logoAfter = await call("GET", "/v1/businesses/current/logo", { token: a.token, businessId: a.businessId });
  check("logo DELETE removes the logo (204 then 204)", logoDel.status === 204 && logoAfter.status === 204, { del: logoDel.status, after: logoAfter.status });

  const tva = await call("GET", "/v1/reports/tva", { token: a.token, businessId: a.businessId });
  check("TVA report returns 200", tva.status === 200, tva.body);
  // Sales: 80 + 160 + 100 = 340 TTC, credit note -160 -> 180 TTC net.
  check("TVA report net of credit notes totals 180,00 DH gross", tva.body?.total_gross === 18_000, tva.body);

  console.log("\n[6] Idempotency and close of day");
  const idemKey = `smoke-${Date.now()}`;
  const saleBody = {
    lines: [{ product_id: productId, quantity_milli: 1000 }],
    payments: [{ method: "cash", amount: 8000 }],
    idempotency_key: idemKey,
  };
  const first = await call("POST", "/v1/sales", { token: a.token, businessId: a.businessId, body: saleBody });
  const replay = await call("POST", "/v1/sales", { token: a.token, businessId: a.businessId, body: saleBody });
  check("replayed idempotent sale returns the same sale id", first.status === 201 && replay.status === 201 && first.body?.sale?.id === replay.body?.sale?.id, { first: first.body?.sale?.id, replay: replay.body?.sale?.id });

  const z2 = await call("GET", `/v1/cash/sessions/${sessionId}/zreport`, { token: a.token, businessId: a.businessId });
  check("Z report expected cash = 500 + 80 + 40 + 80 = 700,00 DH", z2.body?.expected_cash === 70_000, z2.body);
  const close = await call("POST", `/v1/cash/sessions/${sessionId}/close`, {
    token: a.token,
    businessId: a.businessId,
    body: { counted_cash: 70_000 },
  });
  check("close session returns 200 with difference 0", close.status === 200 && close.body?.difference === 0, close.body);

  console.log("\n[7] Tenant isolation");
  const b = await register("b");
  const crossSale = await call("GET", `/v1/sales/${sale.sale.id}`, { token: b.token, businessId: a.businessId });
  check("user B cannot read business A sale (403)", crossSale.status === 403, crossSale.body);
  const ownEmpty = await call("GET", "/v1/sales", { token: b.token, businessId: b.businessId });
  check("user B sees no sales in their own business", ownEmpty.status === 200 && Array.isArray(ownEmpty.body) && ownEmpty.body.length === 0, ownEmpty.body);

  console.log("\n[7b] Onboarding defaults and demo protection");
  const defaults = await call("GET", "/v1/categories", { token: b.token, businessId: b.businessId });
  check("new business gets 4 default categories (onboarding RLS seed)", defaults.status === 200 && Array.isArray(defaults.body) && defaults.body.length === 4, defaults.body);
  const taxRates = await call("GET", "/v1/tax-rates", { token: b.token, businessId: b.businessId });
  check("new business gets 5 default tax rates", taxRates.status === 200 && Array.isArray(taxRates.body) && taxRates.body.length === 5, taxRates.body);
  const demoLogin = await call("POST", "/v1/auth/demo", { body: {} });
  if (demoLogin.status === 200) {
    const demoDelete = await call("DELETE", "/v1/account", {
      token: demoLogin.body.access_token,
      body: { password: "anything" },
    });
    check("demo account cannot be deleted (403)", demoDelete.status === 403, demoDelete.body);
  } else {
    console.log("  (demo mode disabled; demo delete check skipped)");
  }

  console.log("\n[7c] PIN lockout");
  const pinSet = await call("POST", "/v1/auth/pin", { token: b.token, businessId: b.businessId, body: { pin: "1234" } });
  check("set PIN returns 204", pinSet.status === 204, pinSet.body);
  for (let i = 0; i < 4; i++) {
    await call("POST", "/v1/auth/pin/verify", { token: b.token, businessId: b.businessId, body: { pin: "0000" } });
  }
  const fifth = await call("POST", "/v1/auth/pin/verify", { token: b.token, businessId: b.businessId, body: { pin: "0000" } });
  check("fifth wrong PIN returns 429 (locked)", fifth.status === 429, fifth.body);
  const correctWhileLocked = await call("POST", "/v1/auth/pin/verify", { token: b.token, businessId: b.businessId, body: { pin: "1234" } });
  check("correct PIN is refused while locked (429)", correctWhileLocked.status === 429, correctWhileLocked.body);

  console.log("\n[8] Hostile inputs");
  const negativeSale = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: { lines: [{ product_id: productId, quantity_milli: 1000 }], payments: [{ method: "cash", amount: -500 }] },
  });
  check("negative tender is rejected with 400", negativeSale.status === 400, negativeSale.body);
  const zeroQty = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: { lines: [{ product_id: productId, quantity_milli: 0 }] },
  });
  check("zero quantity is rejected with 400", zeroQty.status === 400, zeroQty.body);
  const unknownProduct = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: { lines: [{ product_id: "00000000-0000-7000-8000-000000000999", quantity_milli: 1000 }] },
  });
  check("unknown product is rejected with 400", unknownProduct.status === 400, unknownProduct.body);
  const noAuth = await call("GET", "/v1/products", { businessId: a.businessId });
  check("missing bearer token returns 401", noAuth.status === 401, noAuth.body);

  console.log(`\n${passed} checks passed, ${failures.length} failed`);
  if (failures.length) {
    console.error("Failed checks:\n" + failures.map((f) => ` - ${f}`).join("\n"));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err));
  process.exit(1);
});
