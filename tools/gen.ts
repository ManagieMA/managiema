#!/usr/bin/env bun
/** `bun run gen`: regenerate everything derived (OpenAPI, API client, conformance vectors, env docs). */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, ensureEnv, loadEnv, run, writeEnvDocs } from "./lib";

async function main() {
  ensureEnv();
  loadEnv();
  console.log(color("bold", "gen"));
  writeEnvDocs();
  console.log(color("green", "✔ .env.example + docs/ENV_REFERENCE.md"));

  // 0. Site config: config/site.json -> packages/config/src/site.generated.ts
  const site = JSON.parse(readFileSync(join(ROOT, "config/site.json"), "utf8")) as unknown;
  writeFileSync(
    join(ROOT, "packages/config/src/site.generated.ts"),
    "// Generated from config/site.json by `bun run gen`. Do not edit by hand.\nexport const site = " + JSON.stringify(site, null, 2) + " as const;\n",
  );
  console.log(color("green", "✔ packages/config/src/site.generated.ts"));

  // 1. OpenAPI 3.1 from the Rust code (no database needed).
  const openapiDir = join(ROOT, "packages/api-client");
  const openapiPath = join(openapiDir, "openapi.json");
  const openapi = await run(["cargo", "run", "-q", "-p", "managie-api", "--", "openapi"], { cwd: ROOT });
  const doc = JSON.parse(openapi.stdout) as { openapi: string; paths: Record<string, unknown> };
  writeFileSync(openapiPath, JSON.stringify(doc, null, 2) + "\n");
  console.log(color("green", `✔ packages/api-client/openapi.json (${Object.keys(doc.paths).length} paths, OpenAPI ${doc.openapi})`));

  // 2. Generated TypeScript client types.
  const gen = await run(["bunx", "openapi-typescript", "openapi.json", "-o", "src/schema.d.ts"], { cwd: openapiDir });
  if (gen.stderr.trim()) console.log(color("dim", gen.stderr.trim().split("\n").slice(-1)[0] ?? ""));
  console.log(color("green", "✔ packages/api-client/src/schema.d.ts"));

  // 3. Domain conformance vectors from the Rust crate.
  await run(["cargo", "run", "-q", "-p", "managie-domain", "--example", "gen_vectors"], { cwd: ROOT });
  console.log(color("green", "✔ packages/domain-ts/test/conformance-vectors.json"));

  // 4. Fixtures sanity: the single shared dataset must never contain placeholder text.
  const fixturePath = join(ROOT, "packages/fixtures/src/data.json");
  if (existsSync(fixturePath)) {
    const raw = readFileSync(fixturePath, "utf8");
    if (raw.includes("PLACEHOLDER")) throw new Error("fixtures contain PLACEHOLDER");
    console.log(color("green", "✔ packages/fixtures/src/data.json"));
  }
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  process.exit(1);
});
