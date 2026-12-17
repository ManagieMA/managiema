#!/usr/bin/env bun
/** `bun run stop`: stops dev servers and the embedded PostgreSQL started by `bun dev`. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, run } from "./lib";

const patterns = [
  "managie-api",
  "tools/dev.ts",
  "apps/web.*vite",
  "vite.*apps/web",
  "apps/marketing.*next",
  "next dev",
  "expo start",
  "tauri dev",
];

async function main() {
  // Embedded PostgreSQL postmaster, if any.
  const pidFile = join(ROOT, ".data/postgres/postmaster.pid");
  if (existsSync(pidFile)) {
    const pid = readFileSync(pidFile, "utf8").split("\n")[0]?.trim();
    if (pid && /^\d+$/.test(pid)) {
      await run(["kill", "-TERM", pid], { allowFail: true });
      console.log(color("green", `✔ stopped embedded PostgreSQL (pid ${pid})`));
    }
  }
  for (const pattern of patterns) {
    const res = await run(["pgrep", "-f", pattern], { allowFail: true });
    for (const pid of res.stdout.split("\n").map((s) => s.trim()).filter((s) => /^\d+$/.test(s))) {
      if (Number(pid) === process.pid) continue;
      await run(["kill", "-TERM", pid], { allowFail: true });
      console.log(color("green", `✔ stopped ${pattern} (pid ${pid})`));
    }
  }
  console.log(color("dim", "done"));
}

main().catch((err) => {
  console.error(String(err));
  process.exit(1);
});
