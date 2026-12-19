#!/usr/bin/env bun
/**
 * `bun run check` docs gate: the repo may contain only 5 Markdown files, each under its line limit.
 * docs: README.md (100), docs/SHIP-FREE.md (350), docs/ARCHITECTURE.md (150), SECURITY.md (40),
 * CHANGELOG.md (600, generated). Everything else lives in .ai/ (git-ignored) or code comments.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT, color } from "./lib";

const LIMITS: Record<string, number> = {
  "README.md": 100,
  "docs/SHIP-FREE.md": 350,
  "docs/ARCHITECTURE.md": 150,
  "SECURITY.md": 40,
  "CHANGELOG.md": 600,
};

const SKIP_DIRS = new Set(["node_modules", ".git", ".ai", "target", "dist", "build", "out", ".next", ".expo", ".data", "coverage"]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (entry.toLowerCase().endsWith(".md")) out.push(relative(ROOT, full));
  }
  return out;
}

const files = walk(ROOT).sort();
const problems: string[] = [];
for (const file of files) {
  // Next.js regenerates this guidance file on dev/build; it is not project documentation.
  if (file === "apps/marketing/AGENTS.md") continue;
  if (!(file in LIMITS)) {
    problems.push(`extra Markdown file (not in the docs budget): ${file}`);
    continue;
  }
  const text = readFileSync(join(ROOT, file), "utf8");
  const lines = text.split("\n").length;
  if (lines > LIMITS[file]) problems.push(`${file} has ${lines} lines (limit ${LIMITS[file]})`);
  if (/\bTBD\b|lorem ipsum/i.test(text) && file !== "CHANGELOG.md") {
    problems.push(`${file} contains TBD or lorem ipsum`);
  }
}

if (problems.length) {
  console.log(color("red", `docs budget failed:\n - ${problems.join("\n - ")}`));
  process.exit(1);
}
console.log(color("green", `docs budget OK (${files.filter((f) => f in LIMITS).length} allowed Markdown files)`));
