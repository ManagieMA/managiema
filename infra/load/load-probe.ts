#!/usr/bin/env bun
/**
 * Lightweight load probe for managie-api (k6 is not installed in this
 * environment; this probe uses Bun workers and measures latency percentiles
 * and error rate). Usage: bun infra/load/load-probe.ts [baseUrl] [seconds] [workers]
 */
const API = process.argv[2] ?? process.env.PUBLIC_API_URL ?? "http://127.0.0.1:8080";
const SECONDS = Number(process.argv[3] ?? 15);
const WORKERS = Number(process.argv[4] ?? 8);

const stamp = `${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
const email = `load-${stamp}@managie.test`;
const password = `LoadTest-${stamp}-Zx`;

async function call(method: string, path: string, token?: string, businessId?: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (businessId) headers["X-Business-Id"] = businessId;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const started = performance.now();
  const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  const ms = performance.now() - started;
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // ignore
  }
  return { status: res.status, json, ms };
}

const reg = await call("POST", "/v1/auth/register", undefined, undefined, {
  email,
  password,
  name: "Load Probe",
  business_name: "Boutique Load",
  business_type: "epicerie",
});
if (reg.status !== 201) throw new Error(`register failed ${reg.status}: ${JSON.stringify(reg.json)}`);
const token = reg.json.access_token as string;
const businessId = reg.json.businesses[0].business.id as string;

await call("PATCH", "/v1/businesses/current", token, businessId, { allow_negative_stock: true, default_tax_mode: "ttc", subject_to_tva: true });
const productIds: string[] = [];
for (let i = 0; i < 10; i++) {
  const p = await call("POST", "/v1/products", token, businessId, {
    name: `Produit charge ${i}`,
    sell_price: 500 + i * 100,
    purchase_price: 300,
    tax_rate_id: "tva20",
    stock_milli: 1_000_000,
    min_stock_milli: 0,
  });
  if (p.status !== 201) throw new Error(`product failed ${p.status}: ${JSON.stringify(p.json)}`);
  productIds.push(p.json.id);
}
await call("POST", "/v1/cash/sessions", token, businessId, { opening_float: 100_000 });

const samples: { route: string; ms: number; ok: boolean }[] = [];
const deadline = Date.now() + SECONDS * 1000;
let seq = 0;

async function worker() {
  while (Date.now() < deadline) {
    const n = seq++;
    const roll = n % 5;
    if (roll === 0 || roll === 1) {
      const product = productIds[n % productIds.length];
      const t0 = performance.now();
      const res = await call("POST", "/v1/sales", token, businessId, {
        lines: [{ product_id: product, quantity_milli: 1000 }],
        payments: [{ method: "cash", amount: 100_000 }],
      });
      samples.push({ route: "POST /v1/sales", ms: performance.now() - t0, ok: res.status === 201 });
    } else if (roll === 2) {
      const t0 = performance.now();
      const res = await call("GET", "/v1/products", token, businessId);
      samples.push({ route: "GET /v1/products", ms: performance.now() - t0, ok: res.status === 200 });
    } else if (roll === 3) {
      const t0 = performance.now();
      const res = await call("GET", "/v1/reports/summary", token, businessId);
      samples.push({ route: "GET /v1/reports/summary", ms: performance.now() - t0, ok: res.status === 200 });
    } else {
      const t0 = performance.now();
      const res = await call("GET", "/v1/billing/subscription", token, businessId);
      samples.push({ route: "GET /v1/billing/subscription", ms: performance.now() - t0, ok: res.status === 200 });
    }
  }
}

const startedAt = Date.now();
await Promise.all(Array.from({ length: WORKERS }, () => worker()));
const elapsed = (Date.now() - startedAt) / 1000;

function pct(values: number[], p: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[index] * 10) / 10;
}

const routes = [...new Set(samples.map((s) => s.route))].sort();
const summary = {
  api: API,
  workers: WORKERS,
  duration_seconds: Math.round(elapsed * 10) / 10,
  requests: samples.length,
  requests_per_second: Math.round((samples.length / elapsed) * 10) / 10,
  errors: samples.filter((s) => !s.ok).length,
  error_rate: samples.length ? Math.round((samples.filter((s) => !s.ok).length / samples.length) * 10_000) / 100 : 0,
  overall: {
    p50_ms: pct(samples.map((s) => s.ms), 50),
    p95_ms: pct(samples.map((s) => s.ms), 95),
    p99_ms: pct(samples.map((s) => s.ms), 99),
  },
  by_route: Object.fromEntries(
    routes.map((route) => {
      const list = samples.filter((s) => s.route === route);
      return [
        route,
        {
          count: list.length,
          errors: list.filter((s) => !s.ok).length,
          p50_ms: pct(list.map((s) => s.ms), 50),
          p95_ms: pct(list.map((s) => s.ms), 95),
          p99_ms: pct(list.map((s) => s.ms), 99),
        },
      ];
    }),
  ),
};
console.log(JSON.stringify(summary, null, 2));
await Bun.write(new URL("../../docs/ship/evidence/load-test.json", import.meta.url), `${JSON.stringify(summary, null, 2)}\n`);
if (summary.errors > summary.requests * 0.01) process.exit(1);
