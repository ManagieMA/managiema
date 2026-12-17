#!/usr/bin/env bun
/**
 * `bun run verify`: full local gate: check + tests + build + output scan.
 * Flags: `--fast` skips tests, `--no-build` skips the build step.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, loadEnv, run } from "./lib";

const fast = process.argv.includes("--fast");
const skipBuild = process.argv.includes("--no-build");

async function main() {
  console.log(color("bold", "managie verify"));
  loadEnv();
  const failed: string[] = [];

  async function step(name: string, cmd: string[], cwd = ROOT, env?: Record<string, string | undefined>) {
    const started = Date.now();
    const r = await run(cmd, { cwd, env, allowFail: true });
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (r.code === 0) {
      console.log(`${color("green", "✔")} ${name} ${color("dim", `(${secs}s)`)}`);
    } else {
      failed.push(name);
      console.log(`${color("red", "✖")} ${name} ${color("dim", `(${secs}s)`)}`);
      console.log(color("dim", (r.stderr || r.stdout).trim().split("\n").slice(-40).join("\n")));
    }
  }

  await step("check", ["bun", "tools/check.ts"]);

  if (!fast) {
    // Rust tests (workspace) and TS tests where present.
    await step("cargo test --workspace", ["cargo", "test", "--workspace"]);
    for (const dir of ["packages/domain-ts", "packages/brand", "packages/i18n", "packages/sync", "apps/web"]) {
      if (!existsSync(join(ROOT, dir, "node_modules")) && !existsSync(join(ROOT, "apps/web/node_modules"))) continue;
      const testDir = join(ROOT, dir, "test");
      if (!existsSync(testDir)) continue;
      await step(`tests ${dir}`, ["bunx", "vitest", "run"], join(ROOT, dir));
    }
  }

  if (!skipBuild) {
    await step("build", ["bun", "tools/build.ts"]);
  }

  console.log("");
  if (failed.length) {
    console.log(color("red", `verify failed: ${failed.join("; ")}`));
    process.exit(1);
  }
  console.log(color("green", "verify passed"));
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  process.exit(1);
});
