#!/usr/bin/env bun
/**
 * `bun run build`: builds the Rust workspace, web and marketing apps.
 * Scans client output for forbidden placeholder text and for secret values from .env.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, loadEnv, readManifest, run } from "./lib";

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(js|mjs|html|css|json|txt|map)$/.test(entry)) out.push(full);
  }
  return out;
}

async function main() {
  console.log(color("bold", "managie build"));
  const env = loadEnv();
  const failed: string[] = [];

  const steps: { name: string; cmd: string[]; cwd: string; env?: Record<string, string | undefined> }[] = [
    { name: "cargo build --workspace", cmd: ["cargo", "build", "--workspace"], cwd: ROOT },
    { name: "web build", cmd: ["bun", "run", "build"], cwd: join(ROOT, "apps/web"), env: { PUBLIC_API_URL: env.PUBLIC_API_URL, PUBLIC_WEB_URL: env.PUBLIC_WEB_URL } },
    { name: "pay page build", cmd: ["bun", "tools/build-pay.ts"], cwd: ROOT, env: { PUBLIC_API_URL: env.PUBLIC_API_URL } },
    {
      name: "marketing build",
      cmd: ["bun", "run", "build"],
      cwd: join(ROOT, "apps/marketing"),
      env: {
        NEXT_PUBLIC_APP_URL: env.NEXT_PUBLIC_APP_URL ?? env.PUBLIC_WEB_URL,
        PUBLIC_MARKETING_URL: env.PUBLIC_MARKETING_URL,
        PUBLIC_API_URL: env.PUBLIC_API_URL,
      },
    },
  ];

  for (const step of steps) {
    const started = Date.now();
    const r = await run(step.cmd, { cwd: step.cwd, env: step.env, allowFail: true });
    const secs = ((Date.now() - started) / 1000).toFixed(1);
    if (r.code === 0) {
      console.log(`${color("green", "✔")} ${step.name} ${color("dim", `(${secs}s)`)}`);
    } else {
      failed.push(step.name);
      console.log(`${color("red", "✖")} ${step.name} ${color("dim", `(${secs}s)`)}`);
      console.log(color("dim", (r.stderr || r.stdout).trim().split("\n").slice(-50).join("\n")));
    }
  }

  // Scan client bundles for placeholders and secrets.
  console.log(color("cyan", "\nScanning build output ..."));
  const manifest = readManifest();
  const secretValues = manifest.keys
    .filter((k) => k.secret && env[k.name] && env[k.name].length >= 8 && !/^<.*>$/.test(env[k.name]))
    .map((k) => ({ name: k.name, value: env[k.name] }));
  const outputDirs = [
    join(ROOT, "apps/web/dist"),
    join(ROOT, "apps/pay/dist"),
    join(ROOT, "apps/marketing/.next/static"),
    join(ROOT, "apps/marketing/out"),
  ];
  let scanned = 0;
  for (const dir of outputDirs) {
    for (const file of walk(dir)) {
      scanned++;
      const text = readFileSync(file, "utf8");
      if (text.includes("PLACEHOLDER")) {
        failed.push(`PLACEHOLDER in ${file}`);
        console.log(color("red", `✖ PLACEHOLDER found in ${file}`));
      }
      for (const secret of secretValues) {
        if (text.includes(secret.value)) {
          failed.push(`secret ${secret.name} in ${file}`);
          console.log(color("red", `✖ secret ${secret.name} leaked into ${file.replace(ROOT + "/", "")}`));
        }
      }
    }
  }
  console.log(color("dim", `scanned ${scanned} output files for PLACEHOLDER and ${secretValues.length} secret value(s)`));

  // Report sizes.
  if (existsSync(join(ROOT, "apps/web/dist"))) {
    const files = walk(join(ROOT, "apps/web/dist"));
    const bytes = files.reduce((sum, f) => sum + statSync(f).size, 0);
    console.log(`  web dist: ${files.length} files, ${(bytes / 1024).toFixed(0)} KiB`);
  }

  console.log("");
  if (failed.length) {
    console.log(color("red", `build failed: ${failed.length} problem(s)`));
    process.exit(1);
  }
  console.log(color("green", "build passed"));
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  process.exit(1);
});
