#!/usr/bin/env bun
/** Serves `apps/pay/dist` locally on 127.0.0.1:4174 with SPA fallback (dev/e2e only). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./lib";

const PORT = Number(process.env.PAY_PORT ?? "4174");
const dist = join(ROOT, "apps/pay/dist");
if (!existsSync(join(dist, "index.html"))) {
  console.error("apps/pay/dist missing — run `bun run build:pay` first");
  process.exit(1);
}
const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch(req) {
    const url = new URL(req.url);
    const rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
    let file = join(dist, rel);
    if (!file.startsWith(dist) || !existsSync(file) || rel.startsWith("_")) file = join(dist, "index.html");
    const ext = file.slice(file.lastIndexOf("."));
    return new Response(readFileSync(file), { headers: { "content-type": types[ext] ?? "application/octet-stream", "cache-control": "no-store" } });
  },
});
console.log(`pay page on http://127.0.0.1:${PORT}`);
