#!/usr/bin/env bun
/**
 * Dependency audit gate for CI: runs `bun audit --json` and fails on HIGH or CRITICAL advisories.
 * Moderate and low findings are reported but do not fail the build (currently transitive Expo tooling).
 */
import { spawnSync } from "node:child_process";
import { ROOT } from "./lib";

type Advisory = { id?: number; url?: string; title?: string; severity?: string };

const variants = [["audit", "--json"], ["x", "bun-audit", "--json"]];
let raw = "";
for (const args of variants) {
  const res = spawnSync("bun", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  // Bun prints a timing line before the JSON payload, so slice from the first brace.
  const start = res.stdout.indexOf("{");
  const end = res.stdout.lastIndexOf("}");
  // Bun exits 1 when findings exist, so accept 0 or 1 as long as JSON was produced.
  if ((res.status === 0 || res.status === 1) && start >= 0 && end > start) {
    raw = res.stdout.slice(start, end + 1);
    break;
  }
}

if (!raw) {
  console.error("audit-gate: could not read JSON output from `bun audit --json`");
  process.exit(2);
}

let parsed: Record<string, Advisory[]> = {};
try {
  parsed = JSON.parse(raw) as Record<string, Advisory[]>;
} catch {
  console.error("audit-gate: invalid JSON from bun audit");
  process.exit(2);
}

const counts: Record<string, number> = { low: 0, moderate: 0, high: 0, critical: 0, unknown: 0 };
const blocking: string[] = [];
for (const [pkg, advisories] of Object.entries(parsed)) {
  for (const advisory of Array.isArray(advisories) ? advisories : []) {
    const severity = String(advisory.severity ?? "unknown").toLowerCase();
    counts[severity] = (counts[severity] ?? 0) + 1;
    if (severity === "high" || severity === "critical" || !(severity in counts)) {
      blocking.push(`${severity.toUpperCase()} ${pkg}: ${advisory.title ?? advisory.url ?? advisory.id}`);
    }
  }
}

console.log(
  `bun audit: ${counts.critical} critical, ${counts.high} high, ${counts.moderate} moderate, ${counts.low} low`,
);
if (blocking.length) {
  for (const item of blocking) console.error(`  ${item}`);
  process.exit(1);
}
