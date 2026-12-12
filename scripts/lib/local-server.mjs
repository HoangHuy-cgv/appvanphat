import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import path from "node:path";

import { isPortTaken, pickPort } from "../e2e-port.mjs";

const shell = process.platform === "win32";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class PortTakenError extends Error {
  constructor(port) {
    super(`port ${port} is taken`);
    this.port = port;
  }
}

export function isPortFree(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.end();
      resolve(false);
    });
    socket.once("error", (error) => {
      resolve(Boolean(error && error.code === "ECONNREFUSED"));
    });
    socket.setTimeout(500, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

export async function stopProcessTree(child, graceMs = 8000) {
  if (!child || child.pid === undefined) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
      stdio: "ignore",
    });
    return;
  }
  const groupAlive = () => {
    try {
      process.kill(-child.pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  const childExited = () =>
    child.exitCode !== null || child.signalCode !== null;
  if (childExited() && !groupAlive()) return;
  const signalGroup = (sig) => {
    try {
      process.kill(-child.pid, sig);
    } catch {}
    try {
      child.kill(sig);
    } catch {}
  };
  signalGroup("SIGTERM");
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline && (!childExited() || groupAlive())) {
    await sleep(200);
  }
  if (!childExited() || groupAlive()) {
    signalGroup("SIGKILL");
  }
}

export async function dbInfo(baseUrl, name = "DB") {
  try {
    const response = await fetch(
      `${baseUrl}/cdn-cgi/local/explorer/api/d1/database`,
      {
        signal: AbortSignal.timeout(2000),
      },
    );
    if (!response.ok) return null;
    const payload = await response.json();
    const db = (payload.result ?? []).find((entry) => entry.name === name);
    if (!db) return null;
    return { name: db.name, uuid: db.uuid };
  } catch {
    return null;
  }
}

export async function waitForDatabase(
  baseUrl,
  child,
  name = "DB",
  options = {},
) {
  const timeoutMs = options.timeoutMs ?? 120000;
  const isShuttingDown = options.isShuttingDown ?? (() => false);
  const label = options.label ?? "local";
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (isShuttingDown()) {
      throw new Error(`${label} interrupted`);
    }
    if (child && child.exitCode !== null) {
      throw new Error(
        `${label} server exited with code ${child.exitCode} before database ${name} appeared`,
      );
    }
    const info = await dbInfo(baseUrl, name);
    if (info?.name === name) return info;
    if (Date.now() > deadline) {
      throw new Error(
        `${label} database ${name} did not appear at ${baseUrl} within ${timeoutMs / 1000}s`,
      );
    }
    await sleep(1000);
  }
}

export async function runDbMigrate(root, baseUrl, options = {}) {
  const trackChild = options.trackChild ?? ((child) => child);
  const isShuttingDown = options.isShuttingDown ?? (() => false);
  const label = options.label ?? "local";
  const stdio = options.stdio ?? "inherit";
  if (isShuttingDown()) {
    throw new Error(`${label} interrupted`);
  }
  const child = trackChild(
    spawn(process.execPath, [path.join(root, "scripts", "db-migrate.mjs")], {
      cwd: root,
      shell,
      detached: process.platform !== "win32",
      stdio,
      env: { ...process.env, DB_BASE_URL: baseUrl },
    }),
  );
  if (stdio === "pipe" || Array.isArray(stdio)) {
    if (child.stdout && options.onStdout)
      child.stdout.on("data", options.onStdout);
    if (child.stderr && options.onStderr)
      child.stderr.on("data", options.onStderr);
  }
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (status) => resolve(status ?? 1));
  });
  if (code !== 0) {
    throw new Error(`${label} migrate failed with exit ${code}`);
  }
}

export async function startViteServer({
  root,
  port,
  stateDir,
  baseUrl,
  trackChild = (child) => child,
  isShuttingDown = () => false,
  onStdout,
  onStderr,
  label = "local",
  timeoutMs = 120000,
}) {
  if (isShuttingDown()) {
    throw new Error(`${label} interrupted`);
  }
  const child = trackChild(
    spawn(
      "pnpm",
      [
        "exec",
        "vite",
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--strictPort",
      ],
      {
        cwd: root,
        shell,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          CF_STATE_DIR: stateDir,
          E2E_BASE_URL: baseUrl,
          VERIFY_BASE_URL: baseUrl,
          DB_BASE_URL: baseUrl,
        },
      },
    ),
  );
  let taken = false;
  child.stdout.on("data", (chunk) => {
    if (isPortTaken(chunk)) taken = true;
    onStdout?.(chunk);
  });
  child.stderr.on("data", (chunk) => {
    if (isPortTaken(chunk)) taken = true;
    onStderr?.(chunk);
  });
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (isShuttingDown()) {
      await stopProcessTree(child, 5000);
      throw new Error(`${label} interrupted`);
    }
    if (taken) {
      await stopProcessTree(child);
      throw new PortTakenError(port);
    }
    if (child.exitCode !== null) {
      await stopProcessTree(child);
      throw new Error(
        `${label} server exited early with code ${child.exitCode}`,
      );
    }
    if (Date.now() > deadline) {
      await stopProcessTree(child);
      throw new Error(
        `${label} server did not answer at ${baseUrl} within ${timeoutMs / 1000}s`,
      );
    }
    try {
      const response = await fetch(`${baseUrl}/api/access/me`, {
        signal: AbortSignal.timeout(2000),
      });
      if (response) break;
    } catch {}
    await sleep(1000);
  }
  return child;
}

export function resolveSafeStateDir(root, stateDir, label = "local") {
  const dir = path.resolve(root, stateDir);
  if (dir === root || !dir.startsWith(root + path.sep)) {
    throw new Error(`${label} refuses a state dir outside the repo: ${dir}`);
  }
  return dir;
}

export async function bootIsolatedServer({
  root,
  startPort = 5175,
  stateDir,
  databaseName = "DB",
  fresh = false,
  trackChild = (child) => child,
  isShuttingDown = () => false,
  onStdout,
  onStderr,
  migrateStdio = "inherit",
  label = "local",
  timeoutMs = 120000,
}) {
  let attemptPort =
    Number.isInteger(startPort) && startPort > 0 ? startPort : 5175;
  if (attemptPort === 5173) {
    throw new Error(`${label} refuses port 5173: dev server port is reserved`);
  }
  const resolvedStateDir = resolveSafeStateDir(root, stateDir, label);
  if (fresh) {
    rmSync(resolvedStateDir, { recursive: true, force: true });
  }

  let port = 0;
  let baseUrl = "";
  let child = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    if (isShuttingDown()) {
      throw new Error(`${label} interrupted`);
    }
    port = await pickPort(attemptPort, isPortFree);
    baseUrl = `http://127.0.0.1:${port}`;
    try {
      child = await startViteServer({
        root,
        port,
        stateDir: resolvedStateDir,
        baseUrl,
        trackChild,
        isShuttingDown,
        onStdout,
        onStderr,
        label,
        timeoutMs,
      });
      break;
    } catch (error) {
      if (!(error instanceof PortTakenError) || attempt === 4) {
        if (error instanceof PortTakenError) {
          throw new Error(
            `${label} could not bind a free port after 5 attempts`,
          );
        }
        throw error;
      }
      attemptPort = port + 1;
    }
  }

  try {
    const database = await waitForDatabase(baseUrl, child, databaseName, {
      timeoutMs,
      isShuttingDown,
      label,
    });
    await runDbMigrate(root, baseUrl, {
      trackChild,
      isShuttingDown,
      stdio: migrateStdio,
      onStdout,
      onStderr,
      label,
    });
    return {
      port,
      baseUrl,
      stateDir: resolvedStateDir,
      child,
      database,
      stop: (graceMs = 8000) => stopProcessTree(child, graceMs),
    };
  } catch (error) {
    await stopProcessTree(child, 5000);
    throw error;
  }
}

export function readDevSeedKey(root, env = process.env) {
  const fromEnv =
    typeof env.DEV_SEED_KEY === "string" ? env.DEV_SEED_KEY.trim() : "";
  if (fromEnv !== "") return fromEnv;
  const devVarsPath = path.join(root, ".dev.vars");
  if (!existsSync(devVarsPath)) return "";
  const content = readFileSync(devVarsPath, "utf8");
  const match = /^DEV_SEED_KEY\s*=\s*(.*)$/m.exec(content);
  const raw = match?.[1];
  return raw ? raw.trim().replace(/^["']|["']$/g, "") : "";
}

export async function ensureDevSeeded(
  baseUrl,
  { root, phone = "0901000003", env = process.env } = {},
) {
  const sessionUrl = `${baseUrl}/api/dev/session`;
  const seedKey = readDevSeedKey(root, env);
  const check = await fetch(sessionUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "x-seed-key": seedKey },
    body: JSON.stringify({ phone }),
    signal: AbortSignal.timeout(10000),
  });
  if (check.ok) {
    return { seeded: true, alreadySeeded: true };
  }
  const checkBody = await check.json().catch(() => null);
  const checkCode =
    checkBody !== null && typeof checkBody.error === "string"
      ? checkBody.error
      : "";
  if (check.status === 404 || checkCode === "not_dev") {
    throw new Error(
      `dev sign-in is disabled at ${baseUrl} — run vite dev, not a production build`,
    );
  }
  if (check.status !== 409 && checkCode !== "dev_seed_missing") {
    throw new Error(
      `dev session check answered ${check.status}${checkCode ? ` ${checkCode}` : ""}`,
    );
  }

  if (!seedKey) {
    throw new Error(
      `the isolated database has no employee ${phone} and DEV_SEED_KEY is missing in env or .dev.vars`,
    );
  }
  const seedResponse = await fetch(`${baseUrl}/api/dev/seed`, {
    method: "POST",
    headers: { "x-seed-key": seedKey },
    signal: AbortSignal.timeout(30000),
  });
  if (!seedResponse.ok) {
    const seedBody = await seedResponse.json().catch(() => null);
    const seedCode =
      seedBody !== null && typeof seedBody.error === "string"
        ? seedBody.error
        : "";
    throw new Error(
      `auto-seed failed with HTTP ${seedResponse.status}${seedCode ? ` ${seedCode}` : ""}`,
    );
  }
  const recheck = await fetch(sessionUrl, {
    method: "POST",
    headers: { "content-type": "application/json", "x-seed-key": seedKey },
    body: JSON.stringify({ phone }),
    signal: AbortSignal.timeout(10000),
  });
  if (!recheck.ok) {
    throw new Error(
      `employee ${phone} is still unavailable after auto-seed (HTTP ${recheck.status})`,
    );
  }
  return { seeded: true, alreadySeeded: false };
}
