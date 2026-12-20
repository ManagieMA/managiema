#!/usr/bin/env bun
/**
 * Fast static security checks run inside `bun run check` and in CI:
 *  - no `.env` or `.ai/` tracked by git
 *  - no private keys / cloud keys in tracked source files
 *  - security headers + CSP present and strict on web, marketing and desktop
 *  - desktop Tauri capability stays minimal
 *  - client code does not read non-public env keys or store auth tokens in localStorage
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT, color, run } from "./lib";

const problems: string[] = [];
const checks: string[] = [];
const ok = (name: string) => checks.push(name);

function read(rel: string): string {
  return readFileSync(join(ROOT, rel), "utf8");
}

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    if (["node_modules", ".next", "dist", ".expo", "build"].includes(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry)) out.push(full);
  }
  return out;
}

async function main() {
  // 1. Never track secrets or AI notes.
  const tracked = await run(["git", "ls-files"], { cwd: ROOT });
  const files = tracked.stdout.split("\n").filter(Boolean);
  if (files.includes(".env") || files.some((f) => f.startsWith(".env.") && f !== ".env.example")) {
    problems.push(".env is tracked by git");
  }
  if (files.some((f) => f === ".ai" || f.startsWith(".ai/"))) {
    problems.push(".ai/ is tracked by git");
  }
  ok("git tracked files exclude .env and .ai/");

  // 2. Secret patterns in tracked text files (lockfiles excluded).
  const secretPatterns: [string, RegExp][] = [
    ["private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
    ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
    ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{36}\b/],
    ["Stripe live key", /\bsk_live_[A-Za-z0-9]{16,}\b/],
  ];
  let scanned = 0;
  for (const rel of files) {
    if (/\.(png|jpg|jpeg|gif|webp|ico|icns|woff2?|ttf|lock|svg|pdf)$/i.test(rel) || rel === "bun.lock" || rel === "Cargo.lock" || rel === ".env.example") continue;
    const full = join(ROOT, rel);
    if (!existsSync(full) || statSync(full).size > 2_000_000) continue;
    let text: string;
    try {
      text = readFileSync(full, "utf8");
    } catch {
      continue;
    }
    scanned++;
    for (const [label, re] of secretPatterns) {
      if (re.test(text)) problems.push(`possible ${label} in ${rel}`);
    }
  }
  ok(`secret pattern scan (${scanned} tracked text files)`);

  // 3. Security headers and CSP for web and marketing.
  const headerFiles = ["infra/cloudflare/web/_headers", "infra/cloudflare/marketing/_headers"];
  for (const rel of headerFiles) {
    if (!existsSync(join(ROOT, rel))) {
      problems.push(`${rel} is missing`);
      continue;
    }
    const text = read(rel);
    for (const required of [
      /X-Content-Type-Options:\s*nosniff/i,
      /X-Frame-Options:\s*DENY/i,
      /Referrer-Policy:/i,
      /Strict-Transport-Security:\s*max-age=/i,
      /Content-Security-Policy:.*default-src 'self'/i,
      /Content-Security-Policy:.*frame-ancestors 'none'/i,
      /Content-Security-Policy:.*object-src 'none'/i,
    ]) {
      if (!required.test(text)) problems.push(`${rel} misses security header/CSP rule ${required.source}`);
    }
    if (/unsafe-eval/i.test(text)) problems.push(`${rel} allows unsafe-eval`);
  }
  ok("web/marketing headers and CSP");

  // 3b. Runtime assets must not load blocked third-party font/icon CDNs (fonts are bundled at build time).
  const runtimeAssetChecks: [string, string[]][] = [
    ["apps/web/index.html", ["fonts.googleapis.com", "fonts.gstatic.com"]],
    ["apps/marketing/proxy.ts", ["fonts.googleapis.com", "fonts.gstatic.com"]],
    ["infra/cloudflare/web/_headers", ["fonts.googleapis.com", "fonts.gstatic.com"]],
    ["infra/cloudflare/marketing/_headers", ["fonts.googleapis.com", "fonts.gstatic.com"]],
  ];
  for (const [rel, banned] of runtimeAssetChecks) {
    if (!existsSync(join(ROOT, rel))) continue;
    const text = read(rel);
    for (const needle of banned) {
      if (text.includes(needle)) problems.push(`${rel} loads third-party font origin ${needle}`);
    }
  }
  for (const dir of ["apps/marketing/app", "apps/marketing/components", "apps/marketing/styles"]) {
    for (const file of walk(join(ROOT, dir))) {
      const text = readFileSync(file, "utf8");
      const rel = relative(ROOT, file);
      if (/fonts\.googleapis\.com|fonts\.gstatic\.com|Material\+Symbols|material-symbols-rounded/.test(text)) {
        problems.push(`runtime third-party font/icon dependency in ${rel}`);
      }
    }
  }
  ok("no runtime third-party font/icon CDNs");

  // 4. Desktop CSP strictness + minimal capabilities.
  const tauriConf = JSON.parse(read("apps/desktop/src-tauri/tauri.conf.json")) as {
    app?: { security?: { csp?: string; devCsp?: string } };
  };
  const csp = tauriConf.app?.security?.csp ?? "";
  for (const required of ["default-src 'self'", "script-src 'self'", "object-src 'none'", "base-uri 'self'"]) {
    if (!csp.includes(required)) problems.push(`desktop CSP misses ${required}`);
  }
  if (/unsafe-eval/i.test(csp)) problems.push("desktop CSP allows unsafe-eval");
  const caps = JSON.parse(read("apps/desktop/src-tauri/capabilities/default.json")) as { permissions?: string[] };
  const allowed = new Set(["core:default", "core:window:allow-start-dragging", "core:window:allow-set-title", "window-state:default"]);
  for (const permission of caps.permissions ?? []) {
    if (!allowed.has(permission)) problems.push(`unexpected desktop capability permission: ${permission}`);
  }
  ok("desktop CSP and capabilities");

  // 5. Client env/token hygiene.
  const clientDirs = ["apps/web/src", "apps/mobile/src", "apps/mobile/app", "apps/marketing/components", "apps/marketing/app"];
  for (const dir of clientDirs) {
    for (const file of walk(join(ROOT, dir))) {
      const text = readFileSync(file, "utf8");
      const rel = relative(ROOT, file);
      if (/\bVITE_[A-Z0-9_]+/.test(text)) problems.push(`VITE_ env key used in ${rel}`);
      if (/localStorage\.(setItem|getItem)\([^)]*(access|refresh|token)/i.test(text)) {
        problems.push(`auth token written to localStorage in ${rel}`);
      }
      if (/import\.meta\.env\.[A-Z_]/.test(text)) {
        const matches = text.match(/import\.meta\.env\.([A-Z_][A-Z0-9_]*)/g) ?? [];
        for (const m of matches) {
          const key = m.split(".").pop() ?? "";
          if (!/^(PUBLIC_|MODE$|DEV$|PROD$|SSR$|BASE_URL$)/.test(key)) {
            problems.push(`non-public env key ${key} read in client file ${rel}`);
          }
        }
      }
    }
  }
  ok("client env and token storage hygiene");

  console.log(color("bold", "managie security (static)"));
  for (const name of checks) console.log(`  ${color("green", "✔")} ${name}`);
  if (problems.length) {
    console.log(color("red", `security check failed:\n - ${problems.join("\n - ")}`));
    process.exit(1);
  }
  console.log(color("green", `security static passed (${checks.length} checks)`));
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  process.exit(1);
});
