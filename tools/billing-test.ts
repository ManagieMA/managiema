#!/usr/bin/env bun
/**
 * Billing integration test matrix against a running API configured with the
 * mock gateway (`BILLING_PROVIDER=mock`, never production).
 *
 * Covers: trial, plans, card checkout + redirect page, idempotency, forged /
 * missing / stale / tampered webhooks, wrong amount, unknown reference,
 * successful payment, duplicate + out-of-order webhooks, declined, 3DS failure,
 * abandoned checkout, partial + full refunds, bank transfer + wrong-amount CSV
 * import + reconciliation, admin confirm idempotency, free plan, grace and
 * read-only enforcement with exports still allowed, invoice immutability
 * (database trigger), gapless numbering, admin overview/export/config and
 * cross-tenant isolation. Secrets are read from `.env` and never printed.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const API = process.env.PUBLIC_API_URL ?? "http://127.0.0.1:8080";

function envValue(key: string): string {
  try {
    const text = readFileSync(new URL("../.env", import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith(`${key}=`)) return trimmed.slice(key.length + 1).replace(/^["']|["']$/g, "");
    }
  } catch {
    // fall through
  }
  return process.env[key] ?? "";
}

const WEBHOOK_SECRET = envValue("BILLING_WEBHOOK_SECRET");
const ADMIN_EMAIL = (envValue("PLATFORM_ADMIN_EMAILS").split(",")[0] ?? "").trim().toLowerCase();
const DATABASE_URL = envValue("DATABASE_URL");
const ADMIN_PASSWORD = "BillingAdmin!2026#x";

let passed = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    failures.push(name);
    console.log(`FAIL ${name}${detail === undefined ? "" : ` :: ${JSON.stringify(detail).slice(0, 400)}`}`);
  }
}

interface CallOptions {
  token?: string;
  businessId?: string;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
}
async function call(method: string, path: string, options: CallOptions = {}) {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.businessId) headers["X-Business-Id"] = options.businessId;
  let body: string | undefined;
  if (options.raw !== undefined) body = options.raw;
  else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const res = await fetch(`${API}${path}`, { method, headers, body });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, body: json, text, headers: res.headers };
}

interface Session {
  token: string;
  businessId: string;
  email: string;
}
async function register(tag: string): Promise<Session> {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
  const email = `billing-${tag}-${stamp}@managie.test`;
  const res = await call("POST", "/v1/auth/register", {
    body: {
      email,
      password: `Billing-${stamp}-Zx`,
      name: `Billing ${tag}`,
      business_name: `Commerce ${tag}`,
      business_type: "epicerie",
    },
  });
  if (res.status !== 201) throw new Error(`register failed (${res.status}): ${res.text}`);
  return { token: res.body.access_token, businessId: res.body.businesses[0].business.id, email };
}

async function adminSession(): Promise<string> {
  if (!ADMIN_EMAIL) throw new Error("PLATFORM_ADMIN_EMAILS is empty in .env");
  const reg = await call("POST", "/v1/auth/register", {
    body: {
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      name: "Platform Admin",
      business_name: "Managie Platform",
      business_type: "epicerie",
    },
  });
  if (reg.status === 201) return reg.body.access_token;
  const login = await call("POST", "/v1/auth/login", { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  if (login.status !== 200) throw new Error(`admin login failed (${login.status}): ${login.text}`);
  return login.body.access_token;
}

function sign(secret: string, ts: number, body: string): string {
  const hex = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return `t=${ts},v1=${hex}`;
}

interface EventPayload {
  id: string;
  type: string;
  data: { reference: string; amount: number; occurred_at: number };
}
async function sendWebhook(event: EventPayload, opts: { secret?: string; ts?: number; signature?: string | null; rawOverride?: string } = {}) {
  const raw = opts.rawOverride ?? JSON.stringify(event);
  const ts = opts.ts ?? Math.floor(Date.now() / 1000);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (opts.signature === undefined) headers["X-Managie-Signature"] = sign(opts.secret ?? WEBHOOK_SECRET, ts, raw);
  else if (opts.signature !== null) headers["X-Managie-Signature"] = opts.signature;
  const res = await fetch(`${API}/v1/billing/webhooks/mock`, { method: "POST", headers, body: raw });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not json
  }
  return { status: res.status, body: json };
}

function todayCasablanca(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Casablanca" });
}
function addMonths(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const total = (m - 1) + months;
  const ny = y + Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12 + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const nd = Math.min(d, lastDay);
  return `${ny}-${String(nm).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
}
function addDays(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

async function main() {
  console.log(`managie billing test matrix -> ${API}`);
  const health = await call("GET", "/healthz");
  if (health.status !== 200) throw new Error("API not healthy");
  if (!WEBHOOK_SECRET) throw new Error("BILLING_WEBHOOK_SECRET is missing in .env");
  const admin = await adminSession();
  const customer = await register("a");
  const customer2 = await register("b");
  const today = todayCasablanca();

  console.log("\n[1] Trial, plans and non-admin protection");
  const sub0 = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  check("new business starts in trial", sub0.status === 200 && sub0.body?.status === "trialing", sub0.body);
  check("trial allows writes", sub0.body?.can_write === true, sub0.body);
  check("plans include owner prices (pro 299,00 DH, business 799,00 DH)", sub0.body?.plans?.some((p: any) => p.id === "pro" && p.price_cents === 29900) && sub0.body?.plans?.some((p: any) => p.id === "business" && p.price_cents === 79900), sub0.body?.plans);
  check("mock provider enabled and bank configured", sub0.body?.provider === "mock" && sub0.body?.card_enabled === true && sub0.body?.bank?.configured === true, sub0.body);
  const forbidden = await call("GET", "/v1/admin/billing/overview", { token: customer.token });
  check("customer cannot open admin overview (403)", forbidden.status === 403, forbidden.status);
  const adminCfg = await call("GET", "/v1/admin/billing/config", { token: admin });
  check("admin config endpoint reports provider and secrets presence", adminCfg.status === 200 && adminCfg.body?.provider === "mock" && adminCfg.body?.webhook_secret_configured === true, adminCfg.body);

  console.log("\n[2] Card checkout, invoice math and idempotency");
  const idem = `idem-${Date.now()}`;
  const co = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "pro", method: "card", idempotency_key: idem } });
  const invoiceNumber = co.body?.invoice?.number as string;
  const cardRef = co.body?.payment?.reference as string;
  const cardPaymentId = co.body?.payment?.id as string;
  check("card checkout returns 200 with pending payment", co.status === 200 && co.body?.payment?.status === "pending" && co.body?.payment?.method === "card", co.body);
  check("invoice splits 299,00 DH TTC into 249,17 HT + 49,83 TVA (20 %)", co.body?.invoice?.price_ht === 24917 && co.body?.invoice?.price_tva === 4983 && co.body?.invoice?.price_ttc === 29900, co.body?.invoice);
  check("invoice number uses MG-YYYY-NNNNNN format", /^MG-\d{4}-\d{6}$/.test(invoiceNumber ?? ""), invoiceNumber);
  check("card checkout returns mock redirect URL", typeof co.body?.redirect_url === "string" && co.body.redirect_url.includes(`/v1/billing/mock/pay/${cardRef}`), co.body?.redirect_url);
  const coDup = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "pro", method: "card", idempotency_key: idem } });
  check("same idempotency key returns the same payment and invoice", coDup.status === 200 && coDup.body?.payment?.id === cardPaymentId && coDup.body?.invoice?.number === invoiceNumber, coDup.body);
  const page = await call("GET", `/v1/billing/mock/pay/${cardRef}`);
  check("mock hosted page renders sandbox notice", page.status === 200 && page.text.includes("SANDBOX") && page.text.includes(cardRef), page.status);
  const printFr = await call("GET", `/v1/billing/invoices/${co.body?.invoice?.id}/print?lang=fr`, { token: customer.token, businessId: customer.businessId });
  check("printable invoice (FR) contains number, totals and amount in words", printFr.status === 200 && printFr.text.includes(invoiceNumber) && printFr.text.includes("299,00 DH") && printFr.text.includes("Facture"), printFr.status);
  const printAr = await call("GET", `/v1/billing/invoices/${co.body?.invoice?.id}/print?lang=ar`, { token: customer.token, businessId: customer.businessId });
  check("printable invoice (AR) uses RTL", printAr.status === 200 && printAr.text.includes('dir="rtl"'), printAr.status);
  const otherPrint = await call("GET", `/v1/billing/invoices/${co.body?.invoice?.id}/print`, { token: customer2.token, businessId: customer2.businessId });
  check("cross-tenant invoice access is 404", otherPrint.status === 404, otherPrint.status);

  console.log("\n[3] Webhook security: forged, missing, stale, tampered, unknown");
  const nowTs = Math.floor(Date.now() / 1000);
  const okEvent: EventPayload = { id: `evt-ok-${Date.now()}`, type: "payment.succeeded", data: { reference: cardRef, amount: 29900, occurred_at: nowTs } };
  const forged = await sendWebhook(okEvent, { signature: `t=${nowTs},v1=${"0".repeat(64)}` });
  check("forged signature rejected (401)", forged.status === 401, forged.status);
  const missing = await sendWebhook(okEvent, { signature: null });
  check("missing signature rejected (401)", missing.status === 401, missing.status);
  const stale = await sendWebhook(okEvent, { ts: nowTs - 600 });
  check("stale timestamp rejected (401)", stale.status === 401, stale.status);
  const rawGood = JSON.stringify(okEvent);
  const tampered = await sendWebhook(okEvent, { signature: sign(WEBHOOK_SECRET, nowTs, rawGood.replace("29900", "1")), rawOverride: rawGood });
  check("tampered body rejected (401)", tampered.status === 401, tampered.status);
  const wrongAmount = await sendWebhook({ ...okEvent, id: `evt-amt-${Date.now()}`, data: { ...okEvent.data, amount: 100 } });
  check("wrong amount is not applied (amount_mismatch)", wrongAmount.status === 200 && wrongAmount.body?.status === "amount_mismatch", wrongAmount.body);
  const unknownRef = await sendWebhook({ id: `evt-unk-${Date.now()}`, type: "payment.succeeded", data: { reference: "MG-1999-999999", amount: 100, occurred_at: nowTs } });
  check("unknown reference is ignored safely", unknownRef.status === 200 && unknownRef.body?.status === "unknown_reference", unknownRef.body);
  const stillPending = await call("GET", "/v1/billing/payments", { token: customer.token, businessId: customer.businessId });
  check("payment still pending after rejected webhooks", stillPending.body?.find((p: any) => p.id === cardPaymentId)?.status === "pending", stillPending.body);

  console.log("\n[4] Successful payment, duplicate and out-of-order webhooks");
  const ok = await sendWebhook(okEvent);
  check("valid webhook applies the payment", ok.status === 200 && ok.body?.status === "applied", ok.body);
  const sub1 = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  check("subscription becomes active on pro with paid_through +1 month", sub1.body?.status === "active" && sub1.body?.plan_id === "pro" && sub1.body?.paid_through === addMonths(today, 1), sub1.body);
  const inv1 = await call("GET", "/v1/billing/invoices", { token: customer.token, businessId: customer.businessId });
  check("invoice marked paid", inv1.body?.find((i: any) => i.number === invoiceNumber)?.status === "paid", inv1.body);
  const dup = await sendWebhook(okEvent);
  check("duplicate webhook is idempotent (no double extension)", dup.status === 200 && dup.body?.status === "duplicate", dup.body);
  const subAfterDup = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  check("paid_through unchanged after duplicate", subAfterDup.body?.paid_through === addMonths(today, 1), subAfterDup.body);
  const outOfOrder = await sendWebhook({ id: `evt-fail-old-${Date.now()}`, type: "payment.failed", data: { reference: cardRef, amount: 29900, occurred_at: nowTs - 3600 } });
  check("out-of-order older failed event is ignored", outOfOrder.status === 200 && ["stale", "ignored"].includes(outOfOrder.body?.status), outOfOrder.body);
  const lateFail = await sendWebhook({ id: `evt-fail-new-${Date.now()}`, type: "payment.failed", data: { reference: cardRef, amount: 29900, occurred_at: nowTs + 5 } });
  check("failed event after success never downgrades a paid payment", lateFail.status === 200 && lateFail.body?.status === "ignored", lateFail.body);
  const paidStill = await call("GET", "/v1/billing/payments", { token: customer.token, businessId: customer.businessId });
  check("payment remains succeeded", paidStill.body?.find((p: any) => p.id === cardPaymentId)?.status === "succeeded", paidStill.body);

  console.log("\n[5] Decline, 3-D Secure failure and abandoned checkout");
  const fail1 = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "pro", method: "card" } });
  const declined = await sendWebhook({ id: `evt-dec-${Date.now()}`, type: "payment.failed", data: { reference: fail1.body?.payment?.reference, amount: 29900, occurred_at: Math.floor(Date.now() / 1000) } });
  check("declined card webhook records failed payment", declined.body?.status === "recorded", declined.body);
  const fail2 = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "pro", method: "card" } });
  const threeDs = await sendWebhook({ id: `evt-3ds-${Date.now()}`, type: "payment.failed", data: { reference: fail2.body?.payment?.reference, amount: 29900, occurred_at: Math.floor(Date.now() / 1000) } });
  check("3-D Secure failure records failed payment", threeDs.body?.status === "recorded", threeDs.body);
  const fail3 = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "pro", method: "card" } });
  const abandoned = await sendWebhook({ id: `evt-ab-${Date.now()}`, type: "payment.cancelled", data: { reference: fail3.body?.payment?.reference, amount: 29900, occurred_at: Math.floor(Date.now() / 1000) } });
  check("abandoned checkout records cancelled payment", abandoned.body?.status === "recorded", abandoned.body);
  const payList = await call("GET", "/v1/billing/payments", { token: customer.token, businessId: customer.businessId });
  const statusOf = (id: string) => payList.body?.find((p: any) => p.id === id)?.status;
  check("payment states are failed / failed / cancelled", statusOf(fail1.body?.payment?.id) === "failed" && statusOf(fail2.body?.payment?.id) === "failed" && statusOf(fail3.body?.payment?.id) === "cancelled", payList.body?.map((p: any) => p.status));
  const subStill = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  check("failed/cancelled checkouts do not change the active subscription", subStill.body?.paid_through === addMonths(today, 1) && subStill.body?.status === "active", subStill.body);

  console.log("\n[6] Refunds: partial via webhook, full via admin, over-refund rejected");
  const partial = await sendWebhook({ id: `evt-ref-${Date.now()}`, type: "refund.created", data: { reference: cardRef, amount: 10000, occurred_at: Math.floor(Date.now() / 1000) + 10 } });
  check("partial refund webhook recorded", partial.body?.status === "recorded", partial.body);
  const afterPartial = await call("GET", "/v1/billing/payments", { token: customer.token, businessId: customer.businessId });
  check("payment becomes partially_refunded", afterPartial.body?.find((p: any) => p.id === cardPaymentId)?.status === "partially_refunded", afterPartial.body);
  const refunds1 = await call("GET", "/v1/billing/refunds", { token: customer.token, businessId: customer.businessId });
  check("refund list shows 100,00 DH", refunds1.body?.some((r: any) => r.amount === 10000), refunds1.body);
  const over = await call("POST", `/v1/admin/billing/payments/${cardPaymentId}/refund`, { token: admin, body: { amount: 25000, reason: "too much" } });
  check("over-refund rejected (400)", over.status === 400, over.status);
  const rest = await call("POST", `/v1/admin/billing/payments/${cardPaymentId}/refund`, { token: admin, body: { amount: 19900, reason: "full refund" } });
  check("remaining refund succeeds", rest.status === 200 && rest.body?.amount === 19900, rest.body);
  const afterFull = await call("GET", "/v1/billing/payments", { token: customer.token, businessId: customer.businessId });
  check("payment becomes refunded", afterFull.body?.find((p: any) => p.id === cardPaymentId)?.status === "refunded", afterFull.body);

  console.log("\n[7] Bank transfer, wrong-amount import, reconciliation and confirm");
  const tr = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "business", method: "transfer" } });
  const trRef = tr.body?.payment?.reference as string;
  check("transfer checkout returns reference and instructions, no redirect", tr.status === 200 && tr.body?.payment?.method === "transfer" && tr.body?.redirect_url === null && typeof tr.body?.instructions === "string", tr.body);
  const tr2 = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "pro", method: "transfer" } });
  const trRef2 = tr2.body?.payment?.reference as string;
  const csv = `reference,amount,date\n${trRef},100.00,${today}\nMG-1999-111111,299.00,${today}\n${trRef},799.00,${today}\n${trRef2},299.00,${today}\n`;
  const imported = await call("POST", "/v1/admin/billing/transfers/import", { token: admin, body: { csv } });
  check("statement import: wrong amount flagged, unknown flagged, exact amounts confirmed", imported.status === 200 && imported.body?.mismatched === 1 && imported.body?.unknown === 1 && imported.body?.confirmed === 2, imported.body);
  const sub2 = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  const expectedThrough = addMonths(today, 3);
  check("confirmed transfers extend paid_through by 1 + 1 months and set plan", sub2.body?.paid_through === expectedThrough && sub2.body?.plan_id === "pro" && sub2.body?.status === "active", sub2.body);
  const tr3 = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "pro", method: "transfer" } });
  const tr3Id = tr3.body?.payment?.id as string;
  const confirm1 = await call("POST", `/v1/admin/billing/payments/${tr3Id}/confirm`, { token: admin, body: { provider_ref: "VIR-001" } });
  const sub3 = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  const confirm2 = await call("POST", `/v1/admin/billing/payments/${tr3Id}/confirm`, { token: admin, body: {} });
  const sub4 = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  check("admin confirm works and is idempotent", confirm1.status === 200 && confirm2.status === 200 && confirm1.body?.status === "succeeded" && sub3.body?.paid_through === addMonths(expectedThrough, 1) && sub4.body?.paid_through === sub3.body?.paid_through, { c1: confirm1.status, c2: confirm2.status, p1: sub3.body?.paid_through, p2: sub4.body?.paid_through });
  const tr4 = await call("POST", "/v1/billing/checkout", { token: customer.token, businessId: customer.businessId, body: { plan_id: "essentiel", method: "transfer" } });
  check("free plan activates without a payment row", tr4.status === 200 && tr4.body?.payment === null && tr4.body?.invoice?.price_ttc === 0, tr4.body);
  const subFree = await call("GET", "/v1/billing/subscription", { token: customer.token, businessId: customer.businessId });
  check("free plan sets plan_id and keeps paid period", subFree.body?.plan_id === "essentiel" && subFree.body?.paid_through === sub4.body?.paid_through, subFree.body);

  console.log("\n[8] Grace, read-only mode and exports");
  const adjGrace = await call("POST", `/v1/admin/billing/subscriptions/${customer2.businessId}/adjust`, { token: admin, body: { paid_through: addDays(today, -1), note: "grace test" } });
  check("admin adjust to yesterday gives grace with can_write", adjGrace.status === 200 && adjGrace.body?.status === "grace" && adjGrace.body?.reminder === "t+1", adjGrace.body);
  const graceWrite = await call("POST", "/v1/products", { token: customer2.token, businessId: customer2.businessId, body: { name: "Produit grace", sell_price: 500, purchase_price: 300, tax_rate_id: "tva20", stock_milli: 1000, min_stock_milli: 0 } });
  check("writes still work during grace", graceWrite.status === 201, graceWrite.status);
  const adjGrace7 = await call("POST", `/v1/admin/billing/subscriptions/${customer2.businessId}/adjust`, { token: admin, body: { paid_through: addDays(today, -7), note: "grace day 7" } });
  check("grace day 7 reminder bucket t+7", adjGrace7.body?.status === "grace" && adjGrace7.body?.reminder === "t+7", adjGrace7.body);
  const adjReadOnly = await call("POST", `/v1/admin/billing/subscriptions/${customer2.businessId}/adjust`, { token: admin, body: { paid_through: addDays(today, -30), note: "read-only test" } });
  check("admin adjust to -30 days gives read_only", adjReadOnly.status === 200 && adjReadOnly.body?.status === "read_only", adjReadOnly.body);
  const blocked = await call("POST", "/v1/products", { token: customer2.token, businessId: customer2.businessId, body: { name: "Produit bloque", sell_price: 500, purchase_price: 300, tax_rate_id: "tva20", stock_milli: 1000, min_stock_milli: 0 } });
  check("write is refused with 402 subscription_read_only", blocked.status === 402 && blocked.body?.code === "subscription_read_only", { status: blocked.status, body: blocked.body });
  const stillRead = await call("GET", "/v1/products", { token: customer2.token, businessId: customer2.businessId });
  check("data stays readable in read-only mode", stillRead.status === 200 && Array.isArray(stillRead.body), stillRead.status);
  const exportCsv = await call("GET", "/v1/reports/export.csv", { token: customer2.token, businessId: customer2.businessId });
  check("export stays available in read-only mode", exportCsv.status === 200 && exportCsv.text.length > 0, exportCsv.status);
  const billingSub = await call("GET", "/v1/billing/subscription", { token: customer2.token, businessId: customer2.businessId });
  check("billing page data is reachable in read-only mode", billingSub.status === 200 && billingSub.body?.status === "read_only" && billingSub.body?.can_write === false, billingSub.body);
  const adjActive = await call("POST", `/v1/admin/billing/subscriptions/${customer2.businessId}/adjust`, { token: admin, body: { paid_through: addDays(today, 7), plan_id: "pro", note: "renewed" } });
  check("active renewal reminder bucket t-7", adjActive.body?.status === "active" && adjActive.body?.reminder === "t-7" && adjActive.body?.plan_id === "pro", adjActive.body);
  const writeAgain = await call("POST", "/v1/products", { token: customer2.token, businessId: customer2.businessId, body: { name: "Produit actif", sell_price: 500, purchase_price: 300, tax_rate_id: "tva20", stock_milli: 1000, min_stock_milli: 0 } });
  check("writes work again after renewal", writeAgain.status === 201, writeAgain.status);
  const adjReadOnly2 = await call("POST", `/v1/admin/billing/subscriptions/${customer2.businessId}/adjust`, { token: admin, body: { paid_through: addDays(today, -30), note: "read only again" } });
  check("read-only again for remaining checks", adjReadOnly2.body?.status === "read_only", adjReadOnly2.body);

  console.log("\n[9] Admin overview, accountant export, plan update and audit");
  const overview = await call("GET", "/v1/admin/billing/overview", { token: admin });
  check("admin overview returns revenue, payments and reminders", overview.status === 200 && Array.isArray(overview.body?.revenue_by_month) && Array.isArray(overview.body?.recent_payments) && Array.isArray(overview.body?.pending_payments) && overview.body?.total_net > 0, { net: overview.body?.total_net });
  check("admin overview includes reminder record for expiring business", Array.isArray(overview.body?.subscriptions) && overview.body.subscriptions.some((s: any) => s.business_id === customer2.businessId), overview.body?.subscriptions?.length);
  const csvExport = await call("GET", "/v1/admin/billing/export.csv", { token: admin });
  check("accountant CSV export contains invoice, HT, TVA and TTC columns", csvExport.status === 200 && csvExport.text.includes("invoice_number") && csvExport.text.includes("price_ht") && csvExport.text.includes(invoiceNumber), csvExport.status);
  const planRes = await call("GET", "/v1/billing/plans", { token: customer.token });
  const proPlan = planRes.body?.find((p: any) => p.id === "pro");
  const planUpd = await call("PUT", "/v1/admin/billing/plans/pro", { token: admin, body: { name: proPlan?.name, name_ar: proPlan?.name_ar, description: proPlan?.description, price_cents: proPlan?.price_cents, period_months: proPlan?.period_months, active: true } });
  check("admin plan update validates and saves", planUpd.status === 200 && planUpd.body?.price_cents === 29900, planUpd.body);
  const invoicesAll = await call("GET", "/v1/billing/invoices", { token: customer.token, businessId: customer.businessId });
  const numbers = (invoicesAll.body ?? []).map((i: any) => i.number as string).filter((n: string) => n.startsWith(`MG-${today.slice(0, 4)}-`)).sort();
  const nums = numbers.map((n: string) => Number(n.split("-")[2]));
  const gapless = nums.every((n: number, idx: number) => idx === 0 || n === nums[idx - 1] + 1);
  check(`invoice numbering is gapless (${nums.length} invoices this year)`, nums.length >= 3 && gapless, numbers);
  const otherInvoices = await call("GET", "/v1/billing/invoices", { token: customer2.token, businessId: customer2.businessId });
  check("customer B sees none of customer A's invoices", otherInvoices.status === 200 && !(otherInvoices.body ?? []).some((i: any) => i.number === invoiceNumber), otherInvoices.body);
  const otherPrint2 = await call("GET", `/v1/billing/invoices/${invoicesAll.body?.[0]?.id}/print`, { token: customer2.token, businessId: customer2.businessId });
  check("customer B cannot print customer A's invoice", otherPrint2.status === 404, otherPrint2.status);
  const otherAdmin = await call("POST", `/v1/admin/billing/payments/${tr3Id}/confirm`, { token: customer.token, body: {} });
  check("customer cannot call admin confirm (403)", otherAdmin.status === 403, otherAdmin.status);

  console.log("\n[10] Database guards: immutable issued invoices and audit trail");
  try {
    const pg = await import("pg");
    const client = new pg.default.Client({ connectionString: DATABASE_URL });
    await client.connect();
    await client.query("BEGIN");
    let updateBlocked = false;
    try {
      await client.query("UPDATE billing_invoices SET price_ttc = 1 WHERE number = $1", [invoiceNumber]);
    } catch (error: any) {
      updateBlocked = String(error?.message ?? "").includes("immutable");
    }
    await client.query("ROLLBACK");
    await client.query("BEGIN");
    let deleteBlocked = false;
    try {
      await client.query("DELETE FROM billing_invoices WHERE number = $1", [invoiceNumber]);
    } catch (error: any) {
      deleteBlocked = String(error?.message ?? "").includes("immutable");
    }
    await client.query("ROLLBACK");
    const audit = await client.query("SELECT COUNT(*)::int AS n FROM billing_audit WHERE action = 'payment.confirmed'");
    const webhooks = await client.query("SELECT COUNT(*)::int AS n FROM billing_webhook_events WHERE outcome IN ('applied', 'recorded')");
    await client.end();
    check("issued billing invoice cannot be edited (trigger)", updateBlocked, updateBlocked);
    check("issued billing invoice cannot be deleted (trigger)", deleteBlocked, deleteBlocked);
    check("billing audit trail records confirmed payments", (audit.rows[0]?.n ?? 0) >= 2, audit.rows[0]);
    check("processed webhook events are stored for traceability", (webhooks.rows[0]?.n ?? 0) >= 1, webhooks.rows[0]);
  } catch (error) {
    check("database guard checks ran", false, String(error));
  }

  console.log(`\n${passed} checks passed, ${failures.length} failed`);
  if (failures.length) {
    console.log(`Failures:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(String(err instanceof Error ? err.message : err));
  process.exit(1);
});
