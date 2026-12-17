#!/usr/bin/env bun
/** `bun run reset`: drops and recreates the local database schema, then re-runs migrations. */
import { join } from "node:path";
import { ROOT, color, loadEnv, run } from "./lib";

async function main() {
  const env = loadEnv();
  const url = env.DATABASE_URL;
  if (!url) {
    console.error(color("red", "DATABASE_URL is not set in .env"));
    process.exit(1);
  }
  if (!/^postgres(ql)?:\/\/[^/]*@(127\.0\.0\.1|localhost)[:/]/.test(url)) {
    console.error(color("red", "refusing to reset a non-local database (only localhost is allowed)"));
    process.exit(1);
  }
  const pg = await import("pg");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS public CASCADE");
    await client.query("DROP SCHEMA IF EXISTS app CASCADE");
    await client.query("CREATE SCHEMA public");
  } finally {
    await client.end();
  }
  console.log(color("green", "✔ local database schema reset"));
  await run(["cargo", "run", "-q", "-p", "managie-api", "--", "migrate"], { cwd: ROOT, env: { ...process.env, ...env } });
  console.log(color("green", "✔ migrations applied; the demo tenant is re-seeded on the next API start or demo login"));
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  console.error(color("dim", "Is the database running? Start the API with `bun dev` at least once."));
  process.exit(1);
});
