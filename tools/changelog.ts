#!/usr/bin/env bun
/** Generate CHANGELOG.md from git history (Conventional Commits, newest first, one line per commit). */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, run } from "./lib";

async function main() {
  const log = await run(["git", "log", "--no-merges", "--date=short", "--pretty=format:%ad%x09%s"], { cwd: ROOT });
  const lines = log.stdout.trim().split("\n").filter(Boolean);
  const out: string[] = [
    "# Changelog",
    "",
    "Generated from git history by `bun run changelog`. One line per commit, newest first.",
    "",
  ];
  let currentDate = "";
  for (const line of lines) {
    const [date, ...rest] = line.split("\t");
    const subject = rest.join("\t");
    if (date !== currentDate) {
      currentDate = date!;
      out.push(`## ${date}`, "");
    }
    out.push(`- ${subject}`);
  }
  writeFileSync(join(ROOT, "CHANGELOG.md"), out.join("\n") + "\n");
  console.log(`CHANGELOG.md written (${lines.length} entries)`);
}
main().catch((err) => {
  console.error(String(err instanceof Error ? err.message : err));
  process.exit(1);
});
