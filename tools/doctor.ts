#!/usr/bin/env bun
/**
 * `bun run doctor`: checks toolchain, .env keys against config/env.manifest.json, generated files and ports.
 * `bun run doctor --launch`: runs `bun tools/setup.ts` first, then checks.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, commandExists, parseEnvFile, readManifest, run } from "./lib";

const launch = process.argv.includes("--launch");
let failures = 0;
let warnings = 0;

function pass(msg: string) {
  console.log(`  ${color("green", "✔")} ${msg}`);
}
function warn(msg: string) {
  warnings++;
  console.log(`  ${color("yellow", "!")} ${msg}`);
}
function fail(msg: string) {
  failures++;
  console.log(`  ${color("red", "✖")} ${msg}`);
}

async function portInUse(port: number): Promise<boolean> {
  try {
    const out = await run(["bash", "-lc", `ss -ltn 2>/dev/null | grep -c ":${port} " || true`], { allowFail: true });
    return Number(out.stdout.trim()) > 0;
  } catch {
    return false;
  }
}

async function main() {
  console.log(color("bold", "managie doctor"));
  if (launch) {
    const r = await run(["bun", "tools/setup.ts"], { cwd: ROOT, allowFail: true });
    if (r.code !== 0) {
      fail("setup wizard failed");
    }
  }

  console.log(color("cyan", "\nToolchain"));
  for (const [bin, required] of [
    ["bun", true],
    ["cargo", true],
    ["rustc", true],
    ["git", true],
    ["node", false],
  ] as const) {
    if (await commandExists(bin)) {
      const ver = await run(["bash", "-lc", `${bin} --version`], { allowFail: true });
      pass(`${bin} — ${ver.stdout.trim().split("\n")[0] ?? "ok"}`);
    } else if (required) {
      fail(`${bin} is missing`);
    } else {
      warn(`${bin} is missing (optional)`);
    }
  }

  console.log(color("cyan", "\nEnvironment (.env)"));
  const envPath = join(ROOT, ".env");
  const manifest = readManifest();
  if (!existsSync(envPath)) {
    fail(".env is missing — run `bun run dev` (auto-generates) or `bun run setup`");
  } else {
    const env = parseEnvFile(envPath);
    pass(".env exists");
    for (const key of manifest.keys) {
      const value = env[key.name] ?? "";
      if (key.required.dev && value === "") {
        fail(`${key.name} is required for development but empty`);
        continue;
      }
      if (value === "") continue;
      try {
        if (!new RegExp(key.format).test(value)) {
          fail(`${key.name} does not match format ${key.format}`);
        }
      } catch {
        // invalid regex in manifest: report once
        warn(`manifest format for ${key.name} is not a valid regex`);
      }
    }
    for (const key of manifest.keys) {
      if (key.secret && env[key.name]) {
        // Never print values. Just confirm presence.
      }
    }
    pass(`checked ${manifest.keys.length} keys from config/env.manifest.json (values not printed)`);
  }

  console.log(color("cyan", "\nWorkspace"));
  if (existsSync(join(ROOT, "node_modules")) && existsSync(join(ROOT, "bun.lock"))) pass("node_modules + bun.lock present");
  else fail("dependencies missing — run `bun install`");

  for (const [label, path] of [
    ["site config", "packages/config/src/site.generated.ts"],
    ["OpenAPI document", "packages/api-client/openapi.json"],
    ["API client schema", "packages/api-client/src/schema.d.ts"],
    ["domain conformance vectors", "packages/domain-ts/test/conformance-vectors.json"],
  ] as const) {
    if (existsSync(join(ROOT, path))) pass(`${label} (${path})`);
    else warn(`${label} missing (${path}) — run \`bun run gen\``);
  }

  console.log(color("cyan", "\nPorts"));
  for (const [label, port] of [
    ["API", 8080],
    ["Web", 5173],
    ["Marketing", 3000],
    ["PostgreSQL", 54329],
  ] as const) {
    if (await portInUse(port)) warn(`port ${port} (${label}) is in use`);
    else pass(`port ${port} (${label}) is free`);
  }

  console.log(color("cyan", "\nDatabase"));
  const env = parseEnvFile(envPath);
  if (env.DATABASE_URL) {
    if (await portInUse(54329) || !/127\.0\.0\.1:54329|localhost:54329/.test(env.DATABASE_URL)) {
      try {
        const pg = await import("pg");
        const client = new pg.default.Client({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 2000 });
        await client.connect();
        await client.query("SELECT 1");
        await client.end();
        pass("DATABASE_URL accepts connections");
      } catch {
        warn("DATABASE_URL is not reachable right now (normal before `bun dev` starts embedded PostgreSQL)");
      }
    } else {
      warn("DATABASE_URL points to the embedded PostgreSQL, which is not running yet (`bun dev` starts it)");
    }
  }

  console.log("");
  if (failures > 0) {
    console.log(color("red", `${failures} check(s) failed, ${warnings} warning(s)`));
    process.exit(1);
  }
  console.log(color("green", `all checks passed${warnings ? ` (${warnings} warning(s))` : ""}`));
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  process.exit(1);
});
