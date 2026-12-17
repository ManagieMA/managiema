#!/usr/bin/env bun
/**
 * `bun run setup`: interactive wizard that fills `.env` and `config/site.json`,
 * validates every answer, and prints what is still missing per environment.
 * Non-interactive: `bun run setup -- --yes` (accepts defaults).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { ROOT, color, devDefaults, ensureEnv, parseEnvFile, randomSecret, readManifest, writeEnvDocs, type ManifestKey } from "./lib";

const nonInteractive = process.argv.includes("--yes");
const rl = nonInteractive ? null : createInterface({ input: stdin, output: stdout });

async function ask(question: string, def: string): Promise<string> {
  if (!rl) return def;
  const shown = def ? ` [${def.length > 48 ? def.slice(0, 20) + "..." : def}]` : "";
  const answer = (await rl.question(`${question}${shown}: `)).trim();
  return answer || def;
}

function isValid(key: ManifestKey, value: string): boolean {
  if (value === "") return true;
  try {
    return new RegExp(key.format).test(value);
  } catch {
    return true;
  }
}

async function main() {
  console.log(color("bold", "managie setup"));
  console.log("This wizard writes .env and config/site.json. Secrets are stored only on this machine (mode 600).\n");
  const manifest = readManifest();
  ensureEnv();
  const env = parseEnvFile(join(ROOT, ".env"));
  const defaults = devDefaults();
  const sitePath = join(ROOT, "config/site.json");
  const site = JSON.parse(readFileSync(sitePath, "utf8")) as {
    brand: Record<string, string>;
    social: Record<string, { url: string; handle?: string }>;
    legal: Record<string, string>;
  };

  console.log(color("cyan", "1) Target environment"));
  const target = (await ask("Environment to configure (development/staging/production)", "development")).toLowerCase();
  const requiredKey = target === "production" ? "prod" : target === "staging" ? "staging" : "dev";

  console.log(color("cyan", "\n2) Public identity (config/site.json)"));
  site.brand["name"] = await ask("Brand name", site.brand["name"] ?? "managie.ma");
  site.brand["tagline_fr"] =
    (await ask("Tagline (FR)", site.brand["tagline_fr"] ?? "")) || "";
  site.brand["support_email"] = await ask("Support email", site.brand["support_email"] ?? "");
  site.brand["support_phone"] = await ask("Support phone (+212...)", site.brand["support_phone"] ?? "");
  site.brand["whatsapp"] = await ask("WhatsApp number (+212...)", site.brand["whatsapp"] ?? "");
  site.brand["address"] = await ask("Address", site.brand["address"] ?? "");
  site.brand["support_hours"] = await ask("Support hours", site.brand["support_hours"] ?? "");
  for (const [network, label] of [
    ["x", "X/Twitter URL"],
    ["instagram", "Instagram URL"],
    ["facebook", "Facebook URL"],
    ["linkedin", "LinkedIn URL"],
    ["tiktok", "TikTok URL"],
    ["youtube", "YouTube URL"],
    ["telegram", "Telegram URL (optional)"],
  ] as const) {
    const current = site.social[network] ?? { url: "" };
    current.url = await ask(label, current.url ?? "");
    if (network === "x") current.handle = await ask("X handle (@...)", current.handle ?? "");
    site.social[network] = current;
  }

  console.log(color("cyan", "\n3) Company legal identity (mentions légales, your own invoices)"));
  for (const [field, label] of [
    ["raison_sociale", "Raison sociale"],
    ["forme_juridique", "Forme juridique (SARL, SARL AU, ...)"],
    ["capital", "Capital social"],
    ["ice", "ICE (15 digits)"],
    ["if", "IF"],
    ["rc", "RC + tribunal"],
    ["patente", "Patente"],
    ["cnss", "CNSS"],
    ["rib", "RIB"],
    ["directeur_publication", "Directeur de la publication"],
    ["hebergeur", "Hosting provider disclosure"],
  ] as const) {
    let value = await ask(label, site.legal[field] ?? "");
    if (field === "ice" && value && !/^\d{15}$/.test(value)) {
      console.log(color("yellow", "  ICE must have exactly 15 digits; value not saved."));
      value = "";
    }
    site.legal[field] = value;
  }
  writeFileSync(sitePath, JSON.stringify(site, null, 2) + "\n");

  console.log(color("cyan", `\n4) Keys for ${target} (Enter keeps the current value)`));
  for (const key of manifest.keys) {
    const isRequired = key.required[requiredKey as "dev" | "staging" | "prod"];
    if (!isRequired && !nonInteractive && target === "development") continue;
    if (!isRequired && nonInteractive) continue;
    let current = env[key.name] ?? "";
    if (key.secret && (current === "" || current.startsWith("<"))) {
      const mode = await ask(`${key.name} — Enter to generate, or type "keep"`, "generate");
      if (mode === "generate") current = key.name === "ENCRYPTION_KEY" ? randomSecret(32) : randomSecret(24);
      else if (mode !== "keep") current = mode;
    } else {
      const example = key.example.startsWith("<") ? "" : key.example;
      const answer = await ask(`${key.name} — ${key.description}`, current || example || (key.secret ? "" : defaults[key.name] ?? ""));
      current = answer;
    }
    if (!isValid(key, current)) {
      console.log(color("red", `  invalid format for ${key.name} (expected ${key.format}); not saved`));
      continue;
    }
    if (key.name === "DATABASE_URL" && current && !nonInteractive) {
      console.log(color("dim", "  (the URL is tested when `bun dev` or the API starts)"));
    }
    env[key.name] = current;
  }
  const order = manifest.keys.map((k) => k.name);
  const extras = Object.keys(env).filter((k) => !order.includes(k));
  writeFileSync(
    join(ROOT, ".env"),
    "# Written by tools/setup.ts. Never commit this file.\n" +
      [...order, ...extras].filter((k) => env[k] !== undefined).map((k) => `${k}=${env[k]}`).join("\n") +
      "\n",
    { mode: 0o600 },
  );
  writeEnvDocs();

  console.log(color("bold", "\nSummary"));
  for (const [label, envKey] of [
    ["development", "dev"],
    ["staging", "staging"],
    ["production", "prod"],
  ] as const) {
    const missing = manifest.keys.filter((k) => k.required[envKey] && !env[k.name]);
    const status = missing.length === 0 ? color("green", "ready") : color("yellow", `missing ${missing.length}`);
    console.log(`  ${label.padEnd(12)} ${status}${missing.length ? `: ${missing.map((m) => m.name).join(", ")}` : ""}`);
  }
  console.log(color("dim", "\nNext: `bun run doctor --launch` to re-check, `bun dev` to start."));
  rl?.close();
}

main().catch((err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  rl?.close();
  process.exit(1);
});
