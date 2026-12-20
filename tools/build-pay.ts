#!/usr/bin/env bun
/**
 * Builds the tiny static pay page (`apps/pay/dist`): one HTML file, one JS bundle, one CSS file.
 * Injects brand tokens and the public API base, writes strict CSP `_headers` + SPA `_redirects`,
 * and fails if the whole page exceeds 100 KB (uncompressed, excluding headers).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, loadEnv } from "./lib";

const env = loadEnv();
const apiUrl = (env.PUBLIC_API_URL ?? "http://127.0.0.1:8080").replace(/\/$/, "");
const api = new URL(apiUrl);
const tokens = JSON.parse(readFileSync(join(ROOT, "packages/design-tokens/tokens.json"), "utf8")) as {
  light: Record<string, string>;
};
const t = tokens.light;
const vars = [
  `--pay-bg:${t.bg}`, `--pay-surface:${t.surface}`, `--pay-surface-alt:${t.surfaceAlt}`,
  `--pay-text:${t.text}`, `--pay-text-2:${t.text2}`, `--pay-text-muted:${t.textMuted}`,
  `--pay-border:${t.border}`, `--pay-primary:${t.primary}`, `--pay-primary-hover:${t.primaryHover}`,
  `--pay-on-primary:${t.onPrimary}`, `--pay-accent:${t.accent}`, `--pay-link:${t.link}`,
  `--pay-success:${t.success}`, `--pay-success-bg:${t.successBg}`, `--pay-danger:${t.danger}`,
  `--pay-danger-bg:${t.dangerBg}`, `--pay-warning:${t.warning}`, `--pay-warning-bg:${t.warningBg}`,
  `--pay-info-bg:${t.infoBg}`, `--pay-shadow:${t.shadow}`,
].join(";");

const dist = join(ROOT, "apps/pay/dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const build = await Bun.build({
  entrypoints: [join(ROOT, "apps/pay/src/main.ts")],
  target: "browser",
  minify: true,
  format: "esm",
  outdir: join(dist, "tmp"),
  naming: "app.js",
});
if (!build.success) {
  for (const log of build.logs) console.error(log);
  process.exit(1);
}
const js = readFileSync(join(dist, "tmp/app.js"), "utf8");
rmSync(join(dist, "tmp"), { recursive: true, force: true });
writeFileSync(join(dist, "app.js"), js);

const css = `:root{${vars}}\n${readFileSync(join(ROOT, "apps/pay/src/styles.css"), "utf8")}`;
writeFileSync(join(dist, "styles.css"), css);

let html = readFileSync(join(ROOT, "apps/pay/src/index.html"), "utf8");
html = html.replaceAll("__MANAGIE_API_URL__", apiUrl).replaceAll("__PAY_PRIMARY__", t.primary ?? "");
writeFileSync(join(dist, "index.html"), html);

const origin = api.origin;
const csp = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  `connect-src ${origin}`,
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");
writeFileSync(
  join(dist, "_headers"),
  `/*\n  Content-Security-Policy: ${csp}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Permissions-Policy: geolocation=(), microphone=(), camera=()\n  X-Frame-Options: DENY\n  Cache-Control: public, max-age=0, must-revalidate\n\n/app.js\n  Cache-Control: public, max-age=31536000, immutable\n\n/styles.css\n  Cache-Control: public, max-age=31536000, immutable\n`,
);
writeFileSync(join(dist, "_redirects"), `/* /index.html 200\n`);

const files = ["index.html", "app.js", "styles.css"];
let total = 0;
for (const f of files) {
  const size = statSync(join(dist, f)).size;
  total += size;
  console.log(`  ${f}: ${(size / 1024).toFixed(1)} KB`);
}
if (total > 100 * 1024) {
  console.error(color("red", `pay page is ${(total / 1024).toFixed(1)} KB (> 100 KB budget)`));
  process.exit(1);
}
if (html.includes("__MANAGIE_API_URL__") || html.includes("__PAY_PRIMARY__") || js.includes("PLACEHOLDER")) {
  console.error(color("red", "build placeholder leaked into pay page"));
  process.exit(1);
}
console.log(color("green", `✔ pay page built: ${(total / 1024).toFixed(1)} KB total, API ${apiUrl}`));
