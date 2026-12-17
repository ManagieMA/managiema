#!/usr/bin/env bun
/**
 * `bun dev`: one command to start the local stack.
 * Steps: check install -> doctor-lite (env) -> embedded PostgreSQL -> migrations -> API, web, marketing, desktop, mobile
 * -> health waits -> URL table -> clean Ctrl+C shutdown.
 * Flags: `--only api,web`, `--no-desktop`, `--no-mobile`, `--android`.
 */
import { existsSync, openSync, closeSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ROOT, color, commandExists, ensureDir, ensureEnv, loadEnv, run, waitForHttp } from "./lib";

type Target = "api" | "web" | "marketing" | "desktop" | "mobile";
const ALL_TARGETS: Target[] = ["api", "web", "marketing", "desktop", "mobile"];

const args = process.argv.slice(2);
function flag(name: string): boolean {
  return args.includes(`--${name}`);
}
function optValue(name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  if (i >= 0 && args[i + 1]) return args[i + 1];
  const pref = `--${name}=`;
  const hit = args.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : undefined;
}

const only = optValue("only");
const android = flag("android");
let targets: Target[] = only
  ? (only.split(",").map((s) => s.trim()).filter(Boolean) as Target[])
  : [...ALL_TARGETS];
for (const t of targets) {
  if (!ALL_TARGETS.includes(t)) {
    console.error(color("red", `unknown target "${t}" (allowed: ${ALL_TARGETS.join(", ")})`));
    process.exit(2);
  }
}
if (flag("no-desktop")) targets = targets.filter((t) => t !== "desktop");
if (flag("no-mobile")) targets = targets.filter((t) => t !== "mobile");

const LOG_DIR = join(ROOT, ".data/logs");
const PG_DIR = join(ROOT, ".data/postgres");
const PG_PORT = Number(process.env.MANAGIE_PG_PORT ?? "54329");

interface Child {
  name: string;
  proc: ReturnType<typeof Bun.spawn>;
  log: string;
}
const children: Child[] = [];
let pg: { stop: () => Promise<void> } | null = null;
let shuttingDown = false;

function logTail(path: string, lines = 25): string {
  try {
    const text = readFileSync(path, "utf8").trimEnd().split("\n");
    return text.slice(-lines).join("\n");
  } catch {
    return "";
  }
}

function spawnService(name: string, cmd: string[], cwd: string, env: Record<string, string | undefined>, useSetsid = true): Child {
  const logPath = join(LOG_DIR, `${name}.log`);
  const fd = openSync(logPath, "w");
  const full = useSetsid && (await_which("setsid") ? ["setsid", ...cmd] : cmd);
  const proc = Bun.spawn(full, {
    cwd,
    env: { ...process.env, ...env },
    stdin: "ignore",
    stdout: fd,
    stderr: fd,
  });
  closeSync(fd);
  const child = { name, proc, log: logPath };
  children.push(child);
  return child;
}

function await_which(bin: string): boolean {
  return Bun.which(bin) !== null;
}

async function portOpen(port: number): Promise<boolean> {
  try {
    const socket = await Bun.connect({
      hostname: "127.0.0.1",
      port,
      socket: { data() {}, error() {}, open() {}, close() {} },
    });
    socket.end();
    return true;
  } catch {
    return false;
  }
}

async function startPostgres(logPath: string): Promise<void> {
  if (await portOpen(PG_PORT)) {
    console.log(color("green", `✔ PostgreSQL already listening on 127.0.0.1:${PG_PORT} (reusing)`));
    return;
  }
  ensureDir(join(ROOT, ".data"));
  const logFd = openSync(logPath, "a");
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const instance = new EmbeddedPostgres({
    databaseDir: PG_DIR,
    port: PG_PORT,
    user: "managie",
    password: "managie",
    authMethod: "password",
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: (msg) => Bun.write(Bun.file(logPath), `${msg}\n`, { createPath: true }).catch(() => {}),
    onError: (msg) => Bun.write(Bun.file(logPath), `${String(msg)}\n`, { createPath: true }).catch(() => {}),
  });
  const fresh = !existsSync(join(PG_DIR, "PG_VERSION"));
  if (fresh) {
    console.log(color("dim", "initialising embedded PostgreSQL in .data/postgres ..."));
    await instance.initialise();
  }
  await instance.start();
  closeSync(logFd);
  const pgModule = await import("pg");
  const admin = new pgModule.default.Client({
    host: "127.0.0.1",
    port: PG_PORT,
    user: "managie",
    password: "managie",
    database: "postgres",
  });
  await admin.connect();
  const existing = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'managie'");
  if (existing.rowCount === 0) await admin.query("CREATE DATABASE managie");
  await admin.end();
  pg = { stop: async () => instance.stop() };
  console.log(color("green", `✔ embedded PostgreSQL on 127.0.0.1:${PG_PORT} (data: .data/postgres)`));
}

async function main() {
  console.log(color("bold", `managie dev  (${targets.join(", ")})`));
  ensureDir(LOG_DIR);

  // 1. Install if needed.
  if (!existsSync(join(ROOT, "node_modules")) || targets.some((t) => (t === "web" && !existsSync(join(ROOT, "apps/web/node_modules"))) || (t === "marketing" && !existsSync(join(ROOT, "apps/marketing/node_modules"))))) {
    console.log(color("cyan", "installing dependencies (bun install) ..."));
    await run(["bun", "install"], { cwd: ROOT });
  }

  // 2. Env.
  const envResult = ensureEnv();
  if (envResult.created) console.log(color("green", "✔ .env created with fresh local secrets"));
  else if (envResult.added.length) console.log(color("green", `✔ .env updated (+${envResult.added.join(", ")})`));
  loadEnv();
  const env = process.env;

  // 3. Toolchain sanity.
  for (const bin of ["bun", "cargo"]) {
    if (!(await commandExists(bin))) {
      console.error(color("red", `missing required tool: ${bin}. Run \`bun run doctor\`.`));
      process.exit(1);
    }
  }

  // 4. PostgreSQL + migrations.
  if (targets.includes("api")) {
    const pgLog = join(LOG_DIR, "postgres.log");
    await startPostgres(pgLog);
    console.log(color("cyan", "running migrations ..."));
    const mig = await run(["cargo", "run", "-q", "-p", "managie-api", "--", "migrate"], { cwd: ROOT, env, allowFail: true });
    if (mig.code !== 0) {
      console.error(color("red", "migrations failed:\n" + (mig.stderr || mig.stdout)));
      await shutdown(1);
      return;
    }
    console.log(color("green", "✔ migrations applied"));
  }

  // 5. Spawn services.
  if (targets.includes("api")) {
    spawnService("api", ["cargo", "run", "-q", "-p", "managie-api"], ROOT, env);
  }
  if (targets.includes("web")) {
    spawnService("web", ["bun", "run", "dev"], join(ROOT, "apps/web"), env);
  }
  if (targets.includes("marketing")) {
    spawnService(
      "marketing",
      ["bun", "run", "dev", "--", "--port", "3000", "--hostname", "127.0.0.1"],
      join(ROOT, "apps/marketing"),
      { ...env, PORT: "3000", NEXT_PUBLIC_APP_URL: env.NEXT_PUBLIC_APP_URL ?? env.PUBLIC_WEB_URL },
    );
  }
  if (targets.includes("desktop")) {
    if (!existsSync(join(ROOT, "apps/desktop/node_modules"))) {
      console.log(color("yellow", "! desktop skipped: apps/desktop/node_modules is missing (run `bun install`)"));
    } else {
      spawnService("desktop", ["bun", "run", "dev"], join(ROOT, "apps/desktop"), env);
    }
  }
  if (targets.includes("mobile")) {
    if (!existsSync(join(ROOT, "apps/mobile/node_modules"))) {
      console.log(color("yellow", "! mobile skipped: apps/mobile/node_modules is missing (run `bun install` after adding Expo deps)"));
    } else {
      const cmd = android ? ["bun", "run", "android"] : ["bun", "run", "start"];
      spawnService("mobile", cmd, join(ROOT, "apps/mobile"), { ...env, CI: "1" });
    }
  }

  // 6. Health waits.
  const checks: { name: Target; url: string; timeoutMs: number }[] = [];
  if (targets.includes("api")) checks.push({ name: "api", url: `${env.PUBLIC_API_URL ?? "http://127.0.0.1:8080"}/healthz`, timeoutMs: 240_000 });
  if (targets.includes("web")) checks.push({ name: "web", url: `${env.PUBLIC_WEB_URL ?? "http://127.0.0.1:5173"}`, timeoutMs: 60_000 });
  if (targets.includes("marketing")) checks.push({ name: "marketing", url: `${env.PUBLIC_MARKETING_URL ?? "http://127.0.0.1:3000"}`, timeoutMs: 120_000 });

  const failed: string[] = [];
  for (const check of checks) {
    const child = children.find((c) => c.name === check.name);
    console.log(color("dim", `waiting for ${check.name} (${check.url}) ...`));
    const ok = await waitForHttp(check.url, check.timeoutMs);
    if (ok && child && child.proc.exitCode !== null) {
      failed.push(check.name);
      console.error(color("red", `✖ ${check.name} exited early (code ${child.proc.exitCode}). Log:\n${logTail(child.log)}`));
    } else if (!ok) {
      failed.push(check.name);
      console.error(color("red", `✖ ${check.name} did not become healthy in ${Math.round(check.timeoutMs / 1000)}s. Log:\n${child ? logTail(child.log) : ""}`));
    } else {
      console.log(color("green", `✔ ${check.name} healthy`));
    }
  }
  if (failed.length) {
    await shutdown(1);
    return;
  }

  // 7. URL table.
  const rows: [string, string][] = [];
  if (targets.includes("api")) rows.push(["API", env.PUBLIC_API_URL ?? "http://127.0.0.1:8080"], ["OpenAPI", `${env.PUBLIC_API_URL ?? "http://127.0.0.1:8080"}/v1/openapi.json`]);
  if (targets.includes("web")) rows.push(["Web", env.PUBLIC_WEB_URL ?? "http://127.0.0.1:5173"]);
  if (targets.includes("marketing")) rows.push(["Marketing", env.PUBLIC_MARKETING_URL ?? "http://127.0.0.1:3000"]);
  if (targets.includes("desktop")) rows.push(["Desktop", "Tauri window (dev)"]);
  if (targets.includes("mobile")) rows.push(["Expo", "http://127.0.0.1:8081"]);
  console.log("\n" + color("bold", "Services"));
  for (const [label, url] of rows) console.log(`  ${label.padEnd(10)} ${color("cyan", url)}`);
  console.log(color("dim", `\nLogs: .data/logs/*.log — press Ctrl+C to stop.\n`));

  // 8. Stay alive until signal or until every child exits.
  await new Promise<void>((resolve) => {
    const timer = setInterval(() => {
      const alive = children.filter((c) => c.proc.exitCode === null);
      if (alive.length === 0) {
        console.error(color("red", "all services exited"));
        resolve();
      }
    }, 1000);
    process.once("SIGINT", () => {
      clearInterval(timer);
      resolve();
    });
    process.once("SIGTERM", () => {
      clearInterval(timer);
      resolve();
    });
  });
  await shutdown(0);
}

async function shutdown(code: number) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.proc.exitCode !== null) continue;
    try {
      process.kill(-child.proc.pid, "SIGTERM");
    } catch {
      child.proc.kill("SIGTERM");
    }
  }
  await Bun.sleep(1500);
  for (const child of children) {
    if (child.proc.exitCode !== null) continue;
    try {
      process.kill(-child.proc.pid, "SIGKILL");
    } catch {
      child.proc.kill("SIGKILL");
    }
  }
  if (pg) {
    try {
      await pg.stop();
    } catch {
      // already stopped
    }
  }
  console.log(color("dim", "stopped"));
  process.exit(code);
}

main().catch(async (err) => {
  console.error(color("red", String(err instanceof Error ? err.message : err)));
  await shutdown(1);
});
