#!/usr/bin/env bun
/**
 * `bun run check`: fast static gate used locally and by the pre-push hook.
 * Runs Rust `cargo check --workspace`, TypeScript typecheck for every workspace package/app,
 * and verifies that generated OpenAPI matches the Rust code.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, loadEnv, run } from "./lib";

interface Step {
  name: string;
  cmd: string[];
  cwd?: string;
  env?: Record<string, string | undefined>;
}

async function main() {
  console.log(color("bold", "managie check"));
  loadEnv();

  const steps: Step[] = [];
  steps.push({ name: "docs budget", cmd: ["bun", "tools/check-docs.ts"], cwd: ROOT });
  steps.push({ name: "security static", cmd: ["bun", "tools/security-check.ts"], cwd: ROOT });
  steps.push({ name: "marketing copy/CSP", cmd: ["bun", "test", "apps/marketing/test"], cwd: ROOT });
  steps.push({ name: "cargo check --workspace", cmd: ["cargo", "check", "--workspace"], cwd: ROOT });

  const packages = [
    "packages/api-client",
    "packages/brand",
    "packages/config",
    "packages/design-tokens",
    "packages/domain-ts",
    "packages/fixtures",
    "packages/i18n",
    "packages/receipt",
    "packages/sync",
    "packages/ui-native",
    "packages/ui-web",
    "apps/web",
    "apps/marketing",
    "apps/pay",
  ];
  const extra = ["apps/desktop", "apps/mobile"];
  for (const dir of [...packages, ...extra]) {
    const pkgPath = join(ROOT, dir, "package.json");
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { scripts?: Record<string, string> };
    if (!pkg.scripts?.typecheck) continue;
    if (extra.includes(dir) && (!existsSync(join(ROOT, dir, "node_modules")) || !existsSync(join(ROOT, dir, "tsconfig.json")))) continue;
    steps.push({ name: `typecheck ${dir}`, cmd: ["bun", "run", "typecheck"], cwd: join(ROOT, dir) });
  }

  // Generated files must match the Rust source.
  if (existsSync(join(ROOT, ".env")) || process.env.DATABASE_URL) {
    steps.push({
      name: "OpenAPI is up to date",
      cmd: ["bash", "-lc", "cargo run -q -p managie-api -- openapi > /tmp/managie-openapi.check.json && diff -q /tmp/managie-openapi.check.json packages/api-client/openapi.json && rm -f /tmp/managie-openapi.check.json"],
      cwd: ROOT,
    });
  } else {
    console.log(color("yellow", "! OpenAPI freshness skipped: no .env (run `bun run gen` first)"));
  }

  const failed: string[] = [];
  for (const step of steps) {
    const started = Date.now();
    const r = await run(step.cmd, { cwd: step.cwd, env: step.env, allowFail: true });
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (r.code === 0) {
      console.log(`${color("green", "✔")} ${step.name} ${color("dim", `(${secs}s)`)}`);
    } else {
      failed.push(step.name);
      console.log(`${color("red", "✖")} ${step.name} ${color("dim", `(${secs}s)`)}`);
      const output = (r.stderr || r.stdout).trim();
      if (output) console.log(color("dim", output.split("\n").slice(-40).join("\n")));
    }
  }

  console.log("");
  if (failed.length) {
    console.log(color("red", `check failed: ${failed.length} step(s): ${failed.join("; ")}`));
    process.exit(1);
  }
  console.log(color("green", `check passed (${steps.length} steps)`));
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  process.exit(1);
});
