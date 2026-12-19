#!/usr/bin/env bun
/**
 * `bun run usage`: free-tier consumption vs limits, with alerts at 70% of any limit.
 * Limits come from infra/free-limits.json (verified dates and sources there and in docs/SHIP-FREE.md).
 * Consumption comes from the git-ignored file .ai/usage.json when present:
 *   { "neon_cu_hours": 12, "neon_storage_gb": 0.2, "neon_egress_gb": 0.4, "r2_storage_gb": 1.2,
 *     "r2_class_a": 10000, "r2_class_b": 50000, "cloud_run_requests": 150000,
 *     "cloud_run_vcpu_seconds": 20000, "cloud_run_gib_seconds": 30000, "gh_actions_minutes": 450 }
 * Values are read from provider consoles (there is no billable API token in the free tier by default).
 * Exit code: 0 = all below 70%, 2 = at least one service at or above 70%.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color } from "./lib";

interface Limit {
  key: string;
  service: string;
  metric: string;
  limit: number;
  unit: string;
  upgrade: string;
  alertAt: number;
  verified: string;
  source: string;
}
interface LimitsFile {
  services: Limit[];
}

const limits = JSON.parse(readFileSync(join(ROOT, "infra/free-limits.json"), "utf8")) as LimitsFile;
const usagePath = process.env.MANAGIE_USAGE_FILE ?? join(ROOT, ".ai/usage.json");
const usage: Record<string, number> = existsSync(usagePath)
  ? (JSON.parse(readFileSync(usagePath, "utf8")) as Record<string, number>)
  : {};

let alerts = 0;
console.log(color("bold", "managie free-tier usage vs limits"));
console.log(color("dim", usagePath + (existsSync(usagePath) ? "" : " (missing: showing limits only)")));
for (const item of limits.services) {
  const used = typeof usage[item.key] === "number" ? usage[item.key] : null;
  const pct = used === null ? null : (used / item.limit) * 100;
  const flag = pct === null ? "n/a" : pct >= 100 ? "LIMIT" : pct >= item.alertAt * 100 ? "ALERT" : "ok";
  if (pct !== null && pct >= item.alertAt * 100) alerts++;
  const usedText = used === null ? "not reported" : `${used} ${item.unit} (${pct!.toFixed(0)}%)`;
  const line = `${item.service.padEnd(16)} ${item.metric.padEnd(22)} ${usedText} / limit ${item.limit} ${item.unit} [${flag}]`;
  console.log(`  ${flag === "ok" ? color("green", "✔") : flag === "n/a" ? color("dim", "·") : color("yellow", "!")} ${line}`);
  if (flag !== "ok" && flag !== "n/a") console.log(color("yellow", `      upgrade when >=70%: ${item.upgrade}`));
}
console.log("");
if (alerts > 0) {
  console.log(color("yellow", `${alerts} service(s) at or above 70% of a free limit — run the upgrade ladder in docs/SHIP-FREE.md.`));
  process.exit(2);
}
console.log(color("green", "All reported services are below 70% of their free limit."));
