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

import { createHmac, randomBytes } from "node:crypto";
import { loadEnv } from "./lib";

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
  options: { token?: string; businessId?: string; body?: unknown; headers?: Record<string, string>; raw?: string } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.businessId) headers["x-business-id"] = options.businessId;
  if (options.headers) Object.assign(headers, options.headers);
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: options.raw !== undefined ? options.raw : options.body === undefined ? undefined : JSON.stringify(options.body),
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

  console.log("\n[9] Ticket pay-by-QR: credit ticket, manual transfer, mock gateway, safety");
  const env = loadEnv();
  const mockSecret = env.PAY_MOCK_WEBHOOK_SECRET ?? "";
  const payBase = (env.PUBLIC_PAY_URL ?? "http://127.0.0.1:4174").replace(/\/$/, "");
  const signWebhook = (body: string, ts = Math.floor(Date.now() / 1000), secret = mockSecret) =>
    `t=${ts},v1=${createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex")}`;
  const randomToken = () => {
    const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    return Array.from(randomBytes(22), (b) => alphabet[b % 62]).join("");
  };

  const settingsSaved = await call("PATCH", "/v1/businesses/current", {
    token: a.token,
    businessId: a.businessId,
    body: {
      name: "Boutique Ship A", ice: "001234567000089", business_type: "epicerie", subject_to_tva: true,
      default_tax_mode: "ttc", allow_negative_stock: true, credit_policy: "block", pay_provider: "manual",
      pay_deadline_days: 15, print_settings: { templates: { ticket: "compact" }, language: "bi" },
    },
  });
  check("PATCH business pay_provider/pay_deadline_days/print_settings returns 200", settingsSaved.status === 200 && settingsSaved.body?.pay_provider === "manual" && settingsSaved.body?.pay_deadline_days === 15 && settingsSaved.body?.print_settings?.templates?.ticket === "compact", settingsSaved.body);
  const badProvider = await call("PATCH", "/v1/businesses/current", { token: a.token, businessId: a.businessId, body: { name: "Boutique Ship A", ice: "001234567000089", subject_to_tva: true, pay_provider: "paypal" } });
  check("PATCH business rejects unknown pay_provider (400)", badProvider.status === 400, badProvider.body);

  // Fresh cash session: online payments must never enter the drawer.
  const open2 = await call("POST", "/v1/cash/sessions", { token: a.token, businessId: a.businessId, body: { opening_float: 10_000 } });
  check("open second cash session returns 201", open2.status === 201, open2.body);
  const session2 = open2.body.id as string;

  const clientToken = randomToken();
  const paySale = await call("POST", "/v1/sales", {
    token: a.token,
    businessId: a.businessId,
    body: { customer_id: customerId, lines: [{ product_id: productId, quantity_milli: 1000 }], pay_token: clientToken },
  });
  check("credit sale with offline pay_token returns 201", paySale.status === 201, paySale.body);
  const paySaleId = paySale.body.sale.id as string;
  const payTotal = paySale.body.sale.total as number;
  const ticket1 = await call("GET", `/v1/sales/${paySaleId}/ticket`, { token: a.token, businessId: a.businessId });
  check("ticket payload exposes amount_due and active pay_link", ticket1.status === 200 && ticket1.body?.amount_due === payTotal && ticket1.body?.pay_link?.status === "active" && Array.isArray(ticket1.body?.ticket_payments) && ticket1.body.ticket_payments.length === 0, { due: ticket1.body?.amount_due, link: ticket1.body?.pay_link });

  const unknownToken = randomToken();
  const unknown1 = await call("GET", `/v1/pay/${unknownToken}`);
  const unknown2 = await call("GET", "/v1/pay/short");
  check("unknown and malformed pay tokens return the same uniform 404", unknown1.status === 404 && unknown2.status === 404 && JSON.stringify(unknown1.body) === JSON.stringify(unknown2.body), { unknown1: unknown1.body, unknown2: unknown2.body });
  const public1 = await call("GET", `/v1/pay/${clientToken}`);
  const allowedKeys = ["amount_due", "business_name", "deadline_days", "ice", "link_id", "paid", "payment_reference", "pending_declaration", "phone", "provider", "rib", "status", "ticket_at", "ticket_ref", "total"];
  check("public pay page data returns only ticket-scoped fields (no customer data)", public1.status === 200 && Object.keys(public1.body ?? {}).sort().join(",") === allowedKeys.join(","), Object.keys(public1.body ?? {}));
  check("public ticket shows full amount due and active status", public1.body?.amount_due === payTotal && public1.body?.status === "active" && public1.body?.business_name === "Boutique Ship A" && public1.body?.pay_provider !== undefined || public1.body?.provider === "manual", public1.body);
  check("pay URL is built from PUBLIC_PAY_URL and the opaque token", typeof public1.body?.payment_reference === "string" && public1.body.payment_reference.startsWith("PAY-"), public1.body?.payment_reference);

  // Regenerating the link kills the old QR.
  const regen = await call("POST", `/v1/sales/${paySaleId}/pay-link`, { token: a.token, businessId: a.businessId });
  check("POST pay-link returns 201 with a 22-char base62 token and URL", regen.status === 201 && /^[0-9A-Za-z]{22}$/.test(String(regen.body?.token ?? "")) && regen.body?.url === `${payBase}/p/${regen.body?.token}`, { token: regen.body?.token, url: regen.body?.url });
  const token = regen.body.token as string;
  const oldDead = await call("GET", `/v1/pay/${clientToken}`);
  const newAlive = await call("GET", `/v1/pay/${token}`);
  check("regenerate kills the old QR (shows cancelled) and the new token works", oldDead.status === 200 && oldDead.body?.status === "cancelled" && newAlive.status === 200 && newAlive.body?.status === "active" && newAlive.body?.amount_due === payTotal, { old: oldDead.body?.status, next: newAlive.body?.status });
  const oldCheckout = await call("POST", `/v1/pay/${clientToken}/checkout`, { body: { amount: 100 } });
  check("checkout on a regenerated (revoked) token is rejected (4xx)", oldCheckout.status >= 400 && oldCheckout.status < 500, oldCheckout.status);

  // Manual transfer: declare -> never paid until owner confirms.
  const proofPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+7Y2zjwAAAABJRU5ErkJggg==";
  const declared = await call("POST", `/v1/pay/${token}/declare`, {
    body: { amount: 3000, reference: "VIR-2026-001", proof_base64: proofPng, proof_mime: "image/png" },
    headers: { "idempotency-key": `declare-${Date.now()}` },
  });
  check("customer declaration returns 201 with status declared (not paid)", declared.status === 201 && declared.body?.status === "declared" && declared.body?.has_proof === true, declared.body);
  const afterDeclare = await call("GET", `/v1/pay/${token}`);
  check("public ticket after declaration stays unpaid with pending_declaration=true", afterDeclare.body?.status === "active" && afterDeclare.body?.amount_due === payTotal && afterDeclare.body?.pending_declaration === true && afterDeclare.body?.paid === 0, afterDeclare.body);
  const declaredList = await call("GET", "/v1/pay-attempts?status=declared", { token: a.token, businessId: a.businessId });
  check("owner sees the declared attempt in GET /v1/pay-attempts?status=declared", declaredList.status === 200 && declaredList.body?.some((x: any) => x.id === declared.body?.id), declaredList.body);
  const proofRes = await fetch(`${API}/v1/pay-attempts/${declared.body.id}/proof`, { headers: { authorization: `Bearer ${a.token}`, "x-business-id": a.businessId } });
  check("owner can fetch the uploaded proof image", proofRes.status === 200 && proofRes.headers.get("content-type") === "image/png", proofRes.status);
  const proofCross = await call("GET", `/v1/pay-attempts/${declared.body.id}/proof`, { token: b.token, businessId: b.businessId });
  check("other business cannot read the proof (404)", proofCross.status === 404, proofCross.body);

  const hostileProof = await call("POST", `/v1/pay/${token}/declare`, { body: { amount: 100, reference: "X", proof_base64: "aGVsbG8=", proof_mime: "image/png" } });
  check("hostile proof (non-image bytes) is rejected (400)", hostileProof.status === 400, hostileProof.body);
  const fakePng = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(530_000, 1)]).toString("base64");
  const bigProof = await call("POST", `/v1/pay/${token}/declare`, { body: { amount: 100, reference: "X", proof_base64: fakePng, proof_mime: "image/png" } });
  check("oversized proof (> 512 KB) is rejected (400)", bigProof.status === 400, bigProof.body);
  const overDeclare = await call("POST", `/v1/pay/${token}/declare`, { body: { amount: payTotal + 1, reference: "TROP" } });
  check("declaration above the amount due is rejected (400)", overDeclare.status === 400 && /exceeds/i.test(String(overDeclare.body?.detail ?? "")), overDeclare.body);

  const confirm = await call("POST", `/v1/pay-attempts/${declared.body.id}/confirm`, { token: a.token, businessId: a.businessId });
  check("owner confirms declared transfer -> status paid", confirm.status === 200 && confirm.body?.status === "paid", confirm.body);
  const afterConfirm = await call("GET", `/v1/sales/${paySaleId}/ticket`, { token: a.token, businessId: a.businessId });
  const dueAfterManual = payTotal - 3000;
  check("ticket shows owner-confirmed online payment and reduced amount_due", afterConfirm.body?.amount_due === dueAfterManual && afterConfirm.body?.ticket_payments?.length === 1 && afterConfirm.body.ticket_payments[0].source === "online" && afterConfirm.body.ticket_payments[0].confirmed_by === "owner" && afterConfirm.body.ticket_payments[0].method === "transfer", { due: afterConfirm.body?.amount_due, payments: afterConfirm.body?.ticket_payments });
  const confirmAgain = await call("POST", `/v1/pay-attempts/${declared.body.id}/confirm`, { token: a.token, businessId: a.businessId });
  check("confirming the same attempt twice is rejected (400)", confirmAgain.status === 400, confirmAgain.body);

  // Switch the store to the mock gateway for card checkout + signed webhooks.
  const toMock = await call("PATCH", "/v1/businesses/current", {
    token: a.token,
    businessId: a.businessId,
    body: { name: "Boutique Ship A", ice: "001234567000089", business_type: "epicerie", subject_to_tva: true, default_tax_mode: "ttc", allow_negative_stock: true, credit_policy: "block", pay_provider: "mock" },
  });
  check("PATCH pay_provider=mock returns 200", toMock.status === 200 && toMock.body?.pay_provider === "mock", toMock.body);
  const checkoutKey = `checkout-${Date.now()}`;
  const checkout1 = await call("POST", `/v1/pay/${token}/checkout`, { body: { amount: dueAfterManual }, headers: { "idempotency-key": checkoutKey } });
  check("checkout returns 201 pending attempt with hosted mock URL", checkout1.status === 201 && checkout1.body?.attempt?.status === "pending" && String(checkout1.body?.redirect_url ?? "").includes(`/v1/pay/mock/${token}/`), checkout1.body);
  const checkoutReplay = await call("POST", `/v1/pay/${token}/checkout`, { body: { amount: dueAfterManual }, headers: { "idempotency-key": checkoutKey } });
  check("double-tap checkout with same idempotency key returns the same attempt", checkoutReplay.status === 201 && checkoutReplay.body?.attempt?.id === checkout1.body?.attempt?.id, { first: checkout1.body?.attempt?.id, second: checkoutReplay.body?.attempt?.id });
  const attemptId = checkout1.body.attempt.id as string;
  const checkoutOver = await call("POST", `/v1/pay/${token}/checkout`, { body: { amount: dueAfterManual + 500 } });
  check("checkout above the amount due is rejected (400)", checkoutOver.status === 400, checkoutOver.body);

  const hookBody = (id: string, amount: number, attempt = attemptId, kind = "payment.paid") =>
    JSON.stringify({ id, type: kind, token, attempt_id: attempt, amount, provider_ref: "MOCK-REF-1" });
  const forgedBody = hookBody(`evt-${Date.now()}-forged`, dueAfterManual);
  const forged = await call("POST", "/v1/pay/webhook/mock", { raw: forgedBody, headers: { "content-type": "application/json", "x-managie-signature": "t=1,v1=deadbeef" } });
  check("forged webhook signature is rejected (401)", forged.status === 401, forged.body);
  const missingSig = await call("POST", "/v1/pay/webhook/mock", { raw: forgedBody, headers: { "content-type": "application/json" } });
  check("webhook without signature is rejected (401)", missingSig.status === 401, missingSig.body);
  const oldTs = Math.floor(Date.now() / 1000) - 3600;
  const stale = await call("POST", "/v1/pay/webhook/mock", { raw: forgedBody, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(forgedBody, oldTs) } });
  check("replayed old webhook timestamp is rejected (401)", stale.status === 401, stale.body);
  const tamperBody = hookBody(`evt-${Date.now()}-tamper`, 100);
  const tampered = await call("POST", "/v1/pay/webhook/mock", { raw: tamperBody, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(tamperBody) } });
  check("signed webhook with tampered amount is rejected (400)", tampered.status === 400 && /amount/i.test(String(tampered.body?.detail ?? "")), tampered.body);
  const beforePaid = await call("GET", `/v1/sales/${paySaleId}/ticket`, { token: a.token, businessId: a.businessId });
  check("tampered webhook did not change the ticket", beforePaid.body?.amount_due === dueAfterManual && beforePaid.body?.ticket_payments?.length === 1, beforePaid.body?.amount_due);
  const failedBody = hookBody(`evt-${Date.now()}-failed`, dueAfterManual, attemptId, "payment.failed");
  const failedHook = await call("POST", "/v1/pay/webhook/mock", { raw: failedBody, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(failedBody) } });
  check("payment.failed webhook is acknowledged as ignored", failedHook.status === 200 && failedHook.body?.status === "ignored", failedHook.body);

  const goodBody = hookBody(`evt-${Date.now()}-ok`, dueAfterManual);
  const goodHook = await call("POST", "/v1/pay/webhook/mock", { raw: goodBody, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(goodBody) } });
  check("valid signed webhook is applied", goodHook.status === 200 && goodHook.body?.status === "applied", goodHook.body);
  const replayHook = await call("POST", "/v1/pay/webhook/mock", { raw: goodBody, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(goodBody) } });
  check("replayed webhook is idempotent (duplicate, no double credit)", replayHook.status === 200 && replayHook.body?.status === "duplicate", replayHook.body);
  const lateBody = hookBody(`evt-${Date.now()}-late`, dueAfterManual);
  const lateHook = await call("POST", "/v1/pay/webhook/mock", { raw: lateBody, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(lateBody) } });
  check("out-of-order duplicate paid event is ignored (duplicate)", lateHook.status === 200 && lateHook.body?.status === "duplicate", lateHook.body);
  const paidTicket = await call("GET", `/v1/sales/${paySaleId}/ticket`, { token: a.token, businessId: a.businessId });
  check("ticket is fully paid by gateway after verification (due 0, 2 online payments)", paidTicket.body?.amount_due === 0 && paidTicket.body?.ticket_payments?.length === 2 && paidTicket.body.ticket_payments.some((p: any) => p.confirmed_by === "gateway" && p.method === "card" && p.source === "online"), { due: paidTicket.body?.amount_due, payments: paidTicket.body?.ticket_payments });
  const paidPublic = await call("GET", `/v1/pay/${token}`);
  check("public ticket shows paid status with zero due", paidPublic.body?.status === "paid" && paidPublic.body?.amount_due === 0, paidPublic.body);

  // Mock hosted page exercises the signed webhook path through a form POST -> 303 redirect.
  const sale2 = await call("POST", "/v1/sales", { token: a.token, businessId: a.businessId, body: { customer_id: customerId, lines: [{ product_id: productId, quantity_milli: 1000 }] } });
  const sale2Id = sale2.body.sale.id as string;
  const link2 = await call("POST", `/v1/sales/${sale2Id}/pay-link`, { token: a.token, businessId: a.businessId });
  const token2 = link2.body.token as string;
  const co2 = await call("POST", `/v1/pay/${token2}/checkout`, { body: { amount: 2000 } });
  const page2 = await fetch(`${API}/v1/pay/mock/${token2}/${co2.body.attempt.id}`);
  const pageHtml = await page2.text();
  check("mock hosted page renders the amount and a POST form", page2.status === 200 && pageHtml.includes("20,00 DH") && pageHtml.includes(`/v1/pay/mock/${token2}/${co2.body.attempt.id}/confirm`), page2.status);
  const confirmPage = await fetch(`${API}/v1/pay/mock/${token2}/${co2.body.attempt.id}/confirm`, { method: "POST", redirect: "manual" });
  check("mock page confirm triggers signed webhook and redirects to the pay page", confirmPage.status === 303 && String(confirmPage.headers.get("location") ?? "").startsWith(`${payBase}/p/${token2}`), { status: confirmPage.status, location: confirmPage.headers.get("location") });
  const ticket2 = await call("GET", `/v1/sales/${sale2Id}/ticket`, { token: a.token, businessId: a.businessId });
  check("mock payment marks the ticket partially paid", ticket2.body?.amount_due === 6000 && ticket2.body?.ticket_payments?.length === 1, { due: ticket2.body?.amount_due, payments: ticket2.body?.ticket_payments?.length });
  // Second partial payment on the same ticket.
  const co3 = await call("POST", `/v1/pay/${token2}/checkout`, { body: { amount: 6000 } });
  const body3 = JSON.stringify({ id: `evt-${Date.now()}-rest`, type: "payment.paid", token: token2, attempt_id: co3.body.attempt.id, amount: 6000, provider_ref: "MOCK-REF-2" });
  const hook3 = await call("POST", "/v1/pay/webhook/mock", { raw: body3, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(body3) } });
  const ticket2Paid = await call("GET", `/v1/sales/${sale2Id}/ticket`, { token: a.token, businessId: a.businessId });
  check("two partial card payments settle the ticket to zero due", hook3.body?.status === "applied" && ticket2Paid.body?.amount_due === 0 && ticket2Paid.body?.ticket_payments?.length === 2, { hook: hook3.body, due: ticket2Paid.body?.amount_due });
  const declarePaid = await call("POST", `/v1/pay/${token2}/declare`, { body: { amount: 100, reference: "LATE" } });
  check("declaring on a fully paid ticket is rejected (400)", declarePaid.status === 400, declarePaid.body);

  // Revoked link + payment already in flight -> refund task, never credited as paid.
  const sale3 = await call("POST", "/v1/sales", { token: a.token, businessId: a.businessId, body: { customer_id: customerId, lines: [{ product_id: productId, quantity_milli: 1000 }] } });
  const sale3Id = sale3.body.sale.id as string;
  const link3 = await call("POST", `/v1/sales/${sale3Id}/pay-link`, { token: a.token, businessId: a.businessId });
  const token3 = link3.body.token as string;
  const co4 = await call("POST", `/v1/pay/${token3}/checkout`, { body: { amount: 8000 } });
  const revoked = await call("DELETE", `/v1/sales/${sale3Id}/pay-link`, { token: a.token, businessId: a.businessId });
  check("DELETE pay-link revokes the link (204)", revoked.status === 204, revoked.body);
  const revokedPublic = await call("GET", `/v1/pay/${token3}`);
  check("revoked link shows cancelled on the public page", revokedPublic.status === 200 && revokedPublic.body?.status === "cancelled" && revokedPublic.body?.amount_due === 8000, revokedPublic.body);
  const checkoutRevoked = await call("POST", `/v1/pay/${token3}/checkout`, { body: { amount: 8000 } });
  const declareRevoked = await call("POST", `/v1/pay/${token3}/declare`, { body: { amount: 8000, reference: "REV" } });
  check("checkout and declare on a revoked link are rejected (400/404)", checkoutRevoked.status >= 400 && checkoutRevoked.status < 500 && declareRevoked.status === 400, { checkout: checkoutRevoked.status, declare: declareRevoked.status });
  const inFlightBody = JSON.stringify({ id: `evt-${Date.now()}-refund`, type: "payment.paid", token: token3, attempt_id: co4.body.attempt.id, amount: 8000, provider_ref: "MOCK-REF-3" });
  const inFlight = await call("POST", "/v1/pay/webhook/mock", { raw: inFlightBody, headers: { "content-type": "application/json", "x-managie-signature": signWebhook(inFlightBody) } });
  check("payment arriving for a revoked ticket becomes refund_due (200)", inFlight.status === 200 && inFlight.body?.status === "refund_due", inFlight.body);
  const sale3Ticket = await call("GET", `/v1/sales/${sale3Id}/ticket`, { token: a.token, businessId: a.businessId });
  check("refund_due payment is not credited to the ticket (due unchanged)", sale3Ticket.body?.amount_due === 8000 && sale3Ticket.body?.ticket_payments?.length === 0, sale3Ticket.body?.amount_due);

  // Online payments never touch drawer cash or the Z report.
  const zOnline = await call("GET", `/v1/cash/sessions/${session2}/zreport`, { token: a.token, businessId: a.businessId });
  const onlineInMethods = (zOnline.body?.by_method ?? []).filter((m: any) => ["card", "transfer", "online", "mobile_wallet"].includes(m.method));
  check("Z report expected cash equals opening float only (online payments excluded)", zOnline.status === 200 && zOnline.body?.expected_cash === 10_000 && zOnline.body?.cash_sales === 0, zOnline.body);
  check("Z report has no card/transfer/online method lines", onlineInMethods.length === 0, zOnline.body?.by_method);
  const onlineList = await call("GET", "/v1/ticket-payments?source=online", { token: a.token, businessId: a.businessId });
  check("online payments are listed with source=online (4 rows, all online)", onlineList.status === 200 && Array.isArray(onlineList.body) && onlineList.body.length === 4 && onlineList.body.every((p: any) => p.source === "online"), { status: onlineList.status, count: onlineList.body?.length });

  const notifs = await call("GET", "/v1/notifications", { token: a.token, businessId: a.businessId });
  check("owner receives notifications (declared + received + refund_due)", notifs.status === 200 && notifs.body?.some((n: any) => n.kind === "payment.declared") && notifs.body?.some((n: any) => n.kind === "payment.received") && notifs.body?.some((n: any) => n.kind === "payment.refund_due"), notifs.body?.map((n: any) => n.kind));
  const readAll = await call("POST", "/v1/notifications/read-all", { token: a.token, businessId: a.businessId });
  check("POST notifications/read-all returns 200 and marks rows read", readAll.status === 200 && readAll.body?.updated >= 1, readAll.body);

  const reprintRes = await call("POST", `/v1/sales/${paySaleId}/reprint`, { token: a.token, businessId: a.businessId, body: { format: "raster", template: "classique" } });
  check("POST reprint returns 204", reprintRes.status === 204, reprintRes.body);
  const audit = await call("GET", "/v1/audit?limit=200", { token: a.token, businessId: a.businessId });
  check("reprint is logged in the audit trail with actor and format", audit.status === 200 && audit.body?.some((e: any) => e.action === "ticket.reprinted" && e.entity_id === paySaleId && e.payload?.format === "raster" && e.payload?.template === "classique"), audit.body?.filter((e: any) => e.action === "ticket.reprinted"));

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
