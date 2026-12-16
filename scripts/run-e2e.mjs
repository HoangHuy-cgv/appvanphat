import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rmSync } from "node:fs";
import path from "node:path";

import { resolveDatabaseName } from "./lib/worktree.mjs";
import { portOffset } from "./e2e-port.mjs";
import {
  bootIsolatedServer,
  dbInfo,
  stopProcessTree,
} from "./lib/local-server.mjs";

const args = process.argv.slice(2);
const verifyFlow = args[0] === "--verify-flow";
if (verifyFlow && (args.length !== 2 || args[1] !== "production")) {
  console.error("Usage: pnpm verify:flow production");
  process.exit(2);
}
const argv = verifyFlow
  ? [
      "production-board.spec.ts",
      "--project=chromium",
      "--grep",
      "@verify-flow-production",
      "--retries=0",
    ]
  : args;

if (process.platform === "linux" && !process.env.CI && !verifyFlow) {
  if (process.env.ALLOW_LOCAL_E2E !== "1") {
    console.error(
      "e2e is left to GitHub CI on Linux/VPS; pass ALLOW_LOCAL_E2E=1 with a single spec or -g filter.",
    );
    process.exit(2);
  }
  const targeted = argv.some(
    (a) =>
      a.endsWith(".spec.ts") ||
      a === "-g" ||
      a === "--grep" ||
      a.startsWith("--grep="),
  );
  if (!targeted) {
    console.error(
      "full e2e suite is blocked on Linux/VPS; name a *.spec.ts file or -g filter.",
    );
    process.exit(2);
  }
}

const root = path.resolve(import.meta.dirname, "..");
const databaseName = resolveDatabaseName();
const flowStateDir = verifyFlow
  ? path.join(root, ".cloudflare", `state-e2e-flow-${randomUUID()}`)
  : undefined;
const begun = Date.now();
const shell = process.platform === "win32";
const SIGNAL_EXIT_CODE = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
const activeChildren = new Set();
let shuttingDown = false;
let shutdownPromise = null;

function trackChild(child) {
  activeChildren.add(child);
  const release = () => activeChildren.delete(child);
  child.once("close", release);
  child.once("error", release);
  return child;
}

function cleanupAll(graceMs = 5000) {
  if (shutdownPromise !== null) return shutdownPromise;
  const children = [...activeChildren];
  activeChildren.clear();
  shutdownPromise = Promise.allSettled(
    children.map((child) => stopProcessTree(child, graceMs)),
  ).then(() => {
    if (flowStateDir !== undefined) {
      rmSync(flowStateDir, { recursive: true, force: true });
    }
  });
  return shutdownPromise;
}

function handleSignal(signal) {
  shuttingDown = true;
  const exitCode = SIGNAL_EXIT_CODE[signal] ?? 1;
  if (shutdownPromise !== null) return;
  console.error(`e2e received ${signal}, cleaning up child processes...`);
  cleanupAll(5000).finally(() => {
    process.exit(exitCode);
  });
}

for (const signal of Object.keys(SIGNAL_EXIT_CODE)) {
  process.on(signal, () => handleSignal(signal));
}

function tag(chunk, stream) {
  for (const line of String(chunk).split("\n")) {
    if (line.length > 0) stream.write(`[e2e-server] ${line}\n`);
  }
}

async function runPlaywright(server, args) {
  if (shuttingDown) return 1;
  console.log(`e2e server ${server.baseUrl} state ${server.stateDir}`);
  const dev = await dbInfo("http://localhost:5173", databaseName);
  if (dev) console.log(`dev db ${dev.name} ${dev.uuid}`);
  console.log(`e2e db ${server.database.name} ${server.database.uuid}`);
  const globalTimeout = Number(
    process.env.E2E_GLOBAL_TIMEOUT_MS ?? 25 * 60 * 1000,
  );
  const child = trackChild(
    spawn(
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        "--global-timeout",
        String(globalTimeout),
        ...args,
      ],
      {
        cwd: root,
        shell,
        detached: process.platform !== "win32",
        stdio: "inherit",
        env: {
          ...process.env,
          VERIFY_BASE_URL: server.baseUrl,
        },
      },
    ),
  );
  let timedOut = false;
  const hardTimeout = setTimeout(() => {
    timedOut = true;
    void stopProcessTree(child, 5000);
  }, globalTimeout + 120000);
  hardTimeout.unref?.();
  const result = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (status, signal) => resolve({ status, signal }));
  }).finally(() => {
    clearTimeout(hardTimeout);
  });
  if (timedOut || result.signal) {
    console.error(
      `e2e playwright did not exit ${globalTimeout / 1000}s after its own global timeout and was killed (${result.signal ?? "SIGTERM"})`,
    );
  }
  return result.status ?? 1;
}

const separator = argv.indexOf("--");
const head = separator >= 0 ? argv.slice(0, separator) : argv;
const tail = separator >= 0 ? argv.slice(separator + 1) : [];
const playwrightArgs = [...head, ...tail];
const basePort = Number(process.env.E2E_PORT ?? 5175);
const startPort =
  (Number.isInteger(basePort) && basePort > 0 ? basePort : 5175) +
  portOffset(process.env.GITHUB_RUN_ID);
const stateDir =
  flowStateDir ?? process.env.CF_STATE_DIR ?? ".cloudflare/state-e2e";

let server;
let code = 1;
try {
  server = await bootIsolatedServer({
    root,
    startPort,
    stateDir,
    databaseName,
    fresh: true,
    trackChild,
    isShuttingDown: () => shuttingDown,
    onStdout: (chunk) => tag(chunk, process.stdout),
    onStderr: (chunk) => tag(chunk, process.stderr),
    migrateStdio: "inherit",
    label: "e2e",
  });
  code = await runPlaywright(server, playwrightArgs);
} catch (error) {
  if (!shuttingDown) {
    console.error(error instanceof Error ? error.message : error);
  }
  code = 1;
} finally {
  if (shutdownPromise !== null) {
    await shutdownPromise;
  } else {
    await cleanupAll(8000);
  }
  server?.child?.unref?.();
}

if (!shuttingDown) {
  if (verifyFlow) {
    if (code === 0) {
      console.log(
        `Production flow passed. Screenshots: .audit/playwright/${server.port}/`,
      );
    } else {
      console.error(
        `Production flow failed (exit ${code}). See the errors above.`,
      );
    }
  }
  console.log(
    `e2e done in ${Math.round((Date.now() - begun) / 1000)}s exit ${code}`,
  );
  process.exit(code);
}
