// control-v3: lean doctor + snapshot driver for the running app.
//
// Only two commands survive the Package B slim-down: `doctor` probes the dev
// instance, and `snapshot` drives one route and captures PNG + ARIA JSON.
// Every UI journey lives in tests/e2e/ (see tests/e2e/nav-labels.spec.ts).
import path from "node:path";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";

import { schemaDrift } from "./lib/schema.mjs";
import { resolveDatabaseName } from "./lib/worktree.mjs";
import {
  bootIsolatedServer,
  ensureDevSeeded,
  readDevSeedKey,
  stopProcessTree,
} from "./lib/local-server.mjs";

class ControlError extends Error {}

const DEFAULT_PHONE = "0901000003";
const DEFAULT_BASE = "http://localhost:5173";
const DEFAULT_OUT = ".audit/evidence/control-v3";
const STATE_BASE = ".cloudflare/state-control";
const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
const root = path.resolve(import.meta.dirname, "..");

let baseUrl = (
  process.env.CONTROL_BASE_URL ??
  process.env.VERIFY_BASE_URL ??
  DEFAULT_BASE
).replace(/\/+$/, "");

const VIEWPORTS = {
  desktop: { name: "desktop", width: 1920, height: 1080 },
};

function parseViewport(value) {
  if (VIEWPORTS[value]) return VIEWPORTS[value];
  const m = /^(\d+)x(\d+)$/i.exec(value ?? "");
  if (m && Number(m[1]) >= 200 && Number(m[2]) >= 200)
    return {
      name: `${m[1]}x${m[2]}`,
      width: Number(m[1]),
      height: Number(m[2]),
    };
  throw new ControlError('--viewport must be "desktop" or WxH (min 200x200)');
}

function resolveTarget(target) {
  if (!target) throw new ControlError('a route path is required ("/sales")');
  const entryPath = target.startsWith("/") ? target : `/${target}`;
  const slug =
    target.replace(/^\/+/, "").replace(/[^a-zA-Z0-9_-]+/g, "-") || "home";
  return { slug, entryPath };
}

function parseBaseUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new ControlError(`--base-url is not a URL: ${value}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
    throw new ControlError("--base-url must use http:// or https://");
  return value.replace(/\/+$/, "");
}

function printHelp(stream = process.stdout) {
  stream.write(`control-v3: drive the running app via Playwright.

Usage
  node scripts/control-v3.mjs doctor [--isolated] [--fresh] [--base-url <url>]
  node scripts/control-v3.mjs snapshot <route> [verbs] [--before] [--expect-*]
    [--allow-empty] [--viewport V] [--out <dir>] [--isolated] [--fresh]
    [--base-url <url>] [--phone <phone>] [--dry-run]

Verbs (in order): --click <testid>, --click-role <role> --name <text>,
--fill <testid=value>, --fill-label <label=value>, --select <testid=value>,
--select <testid> --option <text>, --press <key>.
Expects: --expect-screen/--expect-heading/--expect-text/--expect-no-text.
--isolated boots an ephemeral Vite/D1 server on a per-run
.cloudflare/state-control-<runId> dir (removed on exit; never touches
.cloudflare/state or .cloudflare/state-e2e) and auto-seeds ${DEFAULT_PHONE}.
`);
}

// Plain-value flags and push-to-list flags, so the loop below stays small.
const STR_FLAGS = {
  "--phone": "phone",
  "--expect-screen": "expectScreen",
  "--expect-heading": "expectHeading",
  "--out": "out",
};
const LIST_FLAGS = {
  "--expect-text": "expectText",
  "--expect-no-text": "expectNoText",
};

function parseArgs(rest, command) {
  const flags = new Set();
  const options = {
    phone: DEFAULT_PHONE,
    actions: [],
    pendingClickRole: null,
    pendingSelect: null,
    before: false,
    expectScreen: null,
    expectHeading: null,
    expectText: [],
    expectNoText: [],
    out: null,
    baseUrl: null,
    isolated: false,
    fresh: false,
    allowEmpty: false,
    viewport: VIEWPORTS.desktop,
    viewportGiven: false,
  };
  const positionals = [];
  const args = [...rest];
  const need = (flag, what) => {
    const value = args.shift();
    if (value === undefined) throw new ControlError(`${flag} needs ${what}`);
    return value;
  };
  const pair = (flag, text) => {
    if (text === undefined) throw new ControlError(`${flag} needs a value`);
    const cut = text.indexOf("=");
    if (cut <= 0) throw new ControlError(`${flag} wants name=value`);
    return [text.slice(0, cut), text.slice(cut + 1)];
  };
  while (args.length > 0) {
    const arg = args.shift();
    if (arg === "--dry-run") flags.add("dry-run");
    else if (arg === "--help" || arg === "-h") flags.add("help");
    else if (arg === "--before") options.before = true;
    else if (arg === "--allow-empty") options.allowEmpty = true;
    else if (arg === "--isolated") options.isolated = true;
    else if (arg === "--fresh") {
      options.fresh = true;
      options.isolated = true;
    } else if (arg in STR_FLAGS) options[STR_FLAGS[arg]] = need(arg, "a value");
    else if (arg in LIST_FLAGS)
      options[LIST_FLAGS[arg]].push(need(arg, "text"));
    else if (arg === "--viewport") {
      options.viewport = parseViewport(need(arg, "a viewport"));
      options.viewportGiven = true;
    } else if (arg === "--base-url")
      options.baseUrl = parseBaseUrl(need(arg, "a URL"));
    else if (arg === "--click")
      options.actions.push({ type: "click", testid: need(arg, "a testid") });
    else if (arg === "--press")
      options.actions.push({ type: "press", key: need(arg, "a key") });
    else if (arg === "--click-role") {
      if (options.pendingClickRole !== null)
        throw new ControlError("--click-role needs --name first");
      options.pendingClickRole = need(arg, "an ARIA role");
    } else if (arg === "--name") {
      if (options.pendingClickRole === null)
        throw new ControlError("--name needs --click-role first");
      options.actions.push({
        type: "click-role",
        role: options.pendingClickRole,
        name: need(arg, "a name"),
      });
      options.pendingClickRole = null;
    } else if (arg === "--fill" || arg === "--fill-label") {
      const [name, value] = pair(arg, args.shift());
      options.actions.push({
        type: arg.slice(2),
        [arg === "--fill" ? "testid" : "label"]: name,
        value,
      });
    } else if (arg === "--select") {
      const raw = need(arg, "testid=value or a bare testid");
      const cut = raw.indexOf("=");
      if (cut > 0)
        options.actions.push({
          type: "select",
          testid: raw.slice(0, cut),
          value: raw.slice(cut + 1),
        });
      else {
        if (options.pendingSelect !== null)
          throw new ControlError("--select needs --option first");
        options.pendingSelect = raw;
      }
    } else if (arg === "--option") {
      if (options.pendingSelect === null)
        throw new ControlError("--option needs --select first");
      options.actions.push({
        type: "select",
        testid: options.pendingSelect,
        option: need(arg, "an option"),
      });
      options.pendingSelect = null;
    } else if (arg.startsWith("-"))
      throw new ControlError(`unknown option "${arg}" (see --help)`);
    else positionals.push(arg);
  }
  if (options.pendingClickRole !== null)
    throw new ControlError("--click-role needs --name");
  if (options.pendingSelect !== null)
    throw new ControlError("--select needs --option");
  if (options.isolated && options.baseUrl !== null)
    throw new ControlError("--isolated excludes --base-url");
  return { flags, options, positionals };
}

function unreachable() {
  return `dev server not reachable at ${baseUrl} — run pnpm dev, pass --isolated, or set CONTROL_BASE_URL / --base-url`;
}

async function reach(target = baseUrl) {
  const url = `${String(target).replace(/\/+$/, "")}/api/access/me`;
  try {
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    return { reachable: true, status: response.status };
  } catch {
    return { reachable: false, status: null };
  }
}

async function checkSeeded(target = baseUrl, phone = DEFAULT_PHONE) {
  const url = `${String(target).replace(/\/+$/, "")}/api/dev/session`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-seed-key": readDevSeedKey(root),
      },
      body: JSON.stringify({ phone }),
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function browserStatus() {
  try {
    const { chromium } = await import("@playwright/test");
    const executable = chromium.executablePath();
    return { name: "chromium", available: existsSync(executable), executable };
  } catch {
    return { name: "chromium", available: false, executable: null };
  }
}

async function postDevSession(apiRequest, phone) {
  if (phone === "none") return;
  let response;
  try {
    response = await apiRequest.post(`${baseUrl}/api/dev/session`, {
      data: { phone },
      headers: { "x-seed-key": readDevSeedKey(root) },
      failOnStatusCode: false,
    });
  } catch {
    throw new ControlError(unreachable());
  }
  if (response.ok()) return;
  const body = await response.json().catch(() => null);
  const code =
    body !== null && typeof body.error === "string" ? body.error : "";
  if (response.status() === 404)
    throw new ControlError(`dev sign-in is disabled at ${baseUrl}`);
  throw new ControlError(
    `dev sign-in ${response.status()}${code === "" ? "" : ` ${code}`}`,
  );
}

function normText(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase();
}

function assertExpectations(landed, options, bodyText) {
  const refusal = "Không có quyền";
  if (
    bodyText.includes(refusal) &&
    !options.expectText.some((t) => t.includes(refusal))
  )
    throw new ControlError(`refusal at ${landed.url}`);
  const emptyText = "Chưa có dữ liệu";
  const emptyOk =
    options.allowEmpty ||
    options.actions.length > 0 ||
    options.expectText.some((t) => t.includes(emptyText));
  if (bodyText.includes(emptyText) && !emptyOk)
    throw new ControlError(`empty state at ${landed.url}`);
  if (
    options.expectScreen != null &&
    normText(landed.screen) !== normText(options.expectScreen)
  )
    throw new ControlError(
      `screen mismatch at ${landed.url}: ${landed.screen}`,
    );
  if (
    options.expectHeading != null &&
    normText(landed.heading) !== normText(options.expectHeading)
  )
    throw new ControlError(
      `heading mismatch at ${landed.url}: ${landed.heading}`,
    );
  for (const text of options.expectText)
    if (!bodyText.includes(text))
      throw new ControlError(`text missing at ${landed.url}: ${text}`);
  for (const text of options.expectNoText)
    if (bodyText.includes(text))
      throw new ControlError(`unexpected text at ${landed.url}: ${text}`);
}

async function screenIdentity(page) {
  const clean = (v) =>
    String(v ?? "")
      .replace(/\s+/g, " ")
      .trim();
  const heading = clean(
    await page
      .locator("main h1")
      .first()
      .innerText()
      .catch(() => ""),
  );
  if (heading !== "") return { name: heading, source: "heading", heading };
  const title = clean(await page.title());
  return { name: title === "" ? "unknown" : title, source: "title", heading };
}

async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
    const running = document
      .getAnimations()
      .map((a) => a.finished.catch(() => undefined));
    await Promise.race([
      Promise.all(running),
      new Promise((done) => setTimeout(done, 2000)),
    ]);
  });
}

async function drive(page, action) {
  if (action.type === "press") await page.keyboard.press(action.key);
  else if (action.type === "click-role") {
    const target = page.getByRole(action.role, { name: action.name }).first();
    await target.waitFor({ state: "visible", timeout: 10000 });
    await target.click();
  } else if (action.type === "fill-label") {
    const field = page.getByLabel(action.label).first();
    await field.waitFor({ state: "visible", timeout: 10000 });
    await field.fill(action.value);
  } else if (action.type === "select") {
    const field = page.getByTestId(action.testid).first();
    await field.waitFor({ state: "visible", timeout: 10000 });
    if ("option" in action) await field.selectOption({ label: action.option });
    else await field.selectOption(action.value);
  } else {
    const target = page.getByTestId(action.testid).first();
    await target.waitFor({ state: "visible", timeout: 10000 });
    if (action.type === "fill") await target.fill(action.value);
    else await target.click();
  }
  await settle(page);
}

async function withScreen(target, options, run) {
  if (!(await reach()).reachable) throw new ControlError(unreachable());
  const { chromium } = await import("@playwright/test");
  let browser;
  try {
    browser = await chromium.launch();
  } catch {
    throw new ControlError(
      "chromium is not installed — run pnpm exec playwright install chromium",
    );
  }
  try {
    const viewport = options.viewport ?? VIEWPORTS.desktop;
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      ...(viewport.width < 768 ? { hasTouch: true } : {}),
    });
    await postDevSession(context.request, options.phone);
    const page = await context.newPage();
    await page.goto(new URL(target.entryPath, baseUrl).href, {
      waitUntil: "networkidle",
    });
    await page.evaluate(() => document.fonts.ready);
    if (options.before && options.actions.length > 0 && options.beforePath)
      await page.screenshot({ path: options.beforePath });
    for (const action of options.actions) await drive(page, action);
    const waitMs = options.actions.length > 0 ? 10000 : 0;
    const deadline = Date.now() + waitMs;
    for (;;) {
      const identity = await screenIdentity(page);
      const body = await page.locator("body").innerText();
      const landed = {
        url: page.url(),
        screen: identity.name,
        screenSource: identity.source,
        heading: identity.heading,
        auth: options.phone === "none" ? "anonymous" : "dev-session",
      };
      try {
        assertExpectations(landed, options, body);
        return await run(page, landed);
      } catch (error) {
        if (!(error instanceof ControlError) || Date.now() >= deadline)
          throw error;
        if (String(error.message).startsWith("refusal at")) throw error;
        await page.waitForTimeout(250);
      }
    }
  } finally {
    await browser.close().catch(() => {});
  }
}

const UNSAFE_SEGMENT = /[^a-zA-Z0-9_-]+/g;

function evidencePaths(dir, stem) {
  return {
    png: path.join(dir, `${stem}.png`),
    json: path.join(dir, `${stem}.json`),
    exit: path.join(dir, `${stem}.exit`),
  };
}

function evidenceStem(slug, viewport) {
  const head = [slug ?? "home", "snapshot"];
  if (viewport) head.push(String(viewport).replace(UNSAFE_SEGMENT, "-"));
  return [...head, new Date().toISOString().replace(/[:.]/g, "-")].join("-");
}

function resolveControlRunId() {
  const fromEnv = (
    process.env.CONTROL_RUN_ID ??
    process.env.RUN_ID ??
    ""
  ).trim();
  const clean = fromEnv
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  if (clean !== "") return clean;
  return `${process.pid.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// Only a per-run state-control-<runId> directory under .cloudflare/ may be
// removed. The basename and parent checks make it impossible to touch
// `.cloudflare/state` (real data), `.cloudflare/state-e2e`, or anything else.
function removePerRunStateDir(resolved) {
  try {
    if (!path.basename(resolved).startsWith("state-control-")) return false;
    if (path.dirname(resolved) !== path.resolve(root, ".cloudflare"))
      return false;
    rmSync(resolved, { recursive: true, force: true });
    return true;
  } catch {
    return false;
  }
}

async function withTargetServer(options, fn) {
  const explicitEnvUrl =
    process.env.CONTROL_BASE_URL || process.env.VERIFY_BASE_URL || null;
  if (options.baseUrl !== null) {
    baseUrl = options.baseUrl;
    return await fn({ isolated: false });
  }
  if (!options.isolated && !options.fresh) {
    if (explicitEnvUrl !== null) {
      baseUrl = explicitEnvUrl;
      return await fn({ isolated: false });
    }
    if ((await reach(DEFAULT_BASE)).reachable) {
      baseUrl = DEFAULT_BASE;
      return await fn({ isolated: false });
    }
  }
  let shuttingDown = false;
  let server = null;
  const stopAll = () =>
    server?.child ? stopProcessTree(server.child, 8000) : Promise.resolve();
  const hooks = [];
  for (const [signal, code] of Object.entries(SIGNALS)) {
    const onSignal = () => {
      shuttingDown = true;
      stopAll().finally(() => process.exit(code));
    };
    process.on(signal, onSignal);
    hooks.push([signal, onSignal]);
  }
  const runId = resolveControlRunId();
  const stateDir = `${STATE_BASE}-${runId}`;
  const resolvedStateDir = path.resolve(root, stateDir);
  try {
    const tag = (chunk) => {
      for (const line of String(chunk).split("\n")) {
        if (line !== "") process.stderr.write(`[control] ${line}\n`);
      }
    };
    const startPort = Number(process.env.CONTROL_PORT ?? 5175);
    server = await bootIsolatedServer({
      root,
      startPort:
        Number.isInteger(startPort) && startPort > 0 ? startPort : 5175,
      stateDir,
      databaseName: resolveDatabaseName(),
      fresh: options.fresh,
      isShuttingDown: () => shuttingDown,
      onStdout: tag,
      onStderr: tag,
      migrateStdio: "pipe",
      label: "control-v3",
    });
    try {
      await ensureDevSeeded(server.baseUrl, { root, phone: DEFAULT_PHONE });
    } catch (error) {
      throw new ControlError(
        error instanceof Error ? error.message : String(error),
      );
    }
    baseUrl = server.baseUrl;
    return await fn({ isolated: true, server });
  } finally {
    try {
      await stopAll();
    } finally {
      removePerRunStateDir(resolvedStateDir);
      server?.child?.unref?.();
      for (const [signal, listener] of hooks) process.off(signal, listener);
    }
  }
}

function outDir(options) {
  if (options.out === null) return path.join(root, DEFAULT_OUT);
  return path.resolve(root, options.out);
}

async function runDoctor(rest) {
  const { flags, options, positionals } = parseArgs(rest, "doctor");
  if (flags.has("help")) return printHelp();
  if (positionals.length > 0)
    throw new ControlError("doctor takes no arguments");
  return withTargetServer(options, async () => {
    const databaseName = resolveDatabaseName();
    const [reached, browser] = await Promise.all([
      reach(baseUrl),
      browserStatus(),
    ]);
    const schema = reached.reachable
      ? await schemaDrift(baseUrl, databaseName)
      : { databaseId: null, applied: 0, pending: [] };
    const seeded =
      reached.reachable && schema.pending.length === 0
        ? await checkSeeded(baseUrl, DEFAULT_PHONE)
        : false;
    const usable =
      reached.reachable &&
      browser.available &&
      schema.pending.length === 0 &&
      seeded;
    console.log(
      JSON.stringify(
        {
          url: baseUrl,
          databaseName,
          reachable: reached.reachable,
          httpStatus: reached.status,
          browser,
          schema,
          seeded,
          usable,
        },
        null,
        2,
      ),
    );
    if (!reached.reachable) throw new ControlError(unreachable());
    if (!browser.available) throw new ControlError("chromium is not installed");
    if (schema.pending.length > 0)
      throw new ControlError(
        `${schema.pending.length} migration(s) behind: ${schema.pending.join(", ")}`,
      );
    if (!seeded)
      throw new ControlError(`no employee ${DEFAULT_PHONE} (pass --isolated)`);
  });
}

function snapshotPlan(target, options) {
  return {
    dryRun: true,
    route: target.entryPath,
    url: new URL(target.entryPath, baseUrl).href,
    phone: options.phone,
    actions: options.actions,
    expect: {
      screen: options.expectScreen,
      heading: options.expectHeading,
      text: options.expectText,
      noText: options.expectNoText,
    },
    viewport: `${options.viewport.width}x${options.viewport.height}`,
    before: options.before,
  };
}

async function runSnapshot(rest) {
  const { flags, options, positionals } = parseArgs(rest, "snapshot");
  if (flags.has("help")) return printHelp();
  if (options.before && options.actions.length === 0)
    throw new ControlError("--before needs an action");
  const target = resolveTarget(positionals[0]);
  const stem = evidenceStem(
    target.slug,
    options.viewportGiven ? options.viewport.name : null,
  );
  const dir = outDir(options);
  const files = evidencePaths(dir, stem);
  const summary = {
    route: target.entryPath,
    url: new URL(target.entryPath, baseUrl).href,
  };
  if (flags.has("dry-run")) {
    if (options.baseUrl !== null) baseUrl = options.baseUrl;
    console.log(
      JSON.stringify(
        { ...snapshotPlan(target, options), stem, out: dir, files },
        null,
        2,
      ),
    );
    return 0;
  }
  return withTargetServer(options, async () => {
    const liveSummary = {
      route: target.entryPath,
      url: new URL(target.entryPath, baseUrl).href,
    };
    mkdirSync(dir, { recursive: true });
    let report = liveSummary;
    let code = 0;
    let reason = null;
    try {
      const beforePng = options.before
        ? files.png.replace(/\.png$/, ".before.png")
        : null;
      const captured = await withScreen(
        target,
        { ...options, beforePath: beforePng },
        async (page, landed) => {
          await page.screenshot({ path: files.png });
          return {
            route: target.entryPath,
            ...landed,
            capturedAt: new Date().toISOString(),
            viewport: page.viewportSize(),
            aria: await page.ariaSnapshotJSON(),
          };
        },
      );
      report = {
        ...captured,
        png: files.png,
        json: files.json,
        ...(beforePng === null ? {} : { beforePng }),
      };
    } catch (error) {
      code = 1;
      reason = error instanceof Error ? error.message : String(error);
      console.error(`control-v3: ${reason}`);
    }
    const printed = {
      stem,
      ...report,
      ...(reason === null ? {} : { error: reason }),
    };
    writeFileSync(files.json, `${JSON.stringify(printed, null, 2)}\n`, "utf8");
    writeFileSync(files.exit, `${code}\n`, "utf8");
    console.log(JSON.stringify(printed, null, 2));
    return code;
  });
}

const [command, ...rest] = process.argv.slice(2);
if (command === undefined || command === "--help" || command === "-h") {
  printHelp();
  process.exit(0);
}
if (command !== "doctor" && command !== "snapshot") {
  console.error(
    `control-v3: unknown command "${command}" — want "doctor" or "snapshot"`,
  );
  printHelp(process.stderr);
  process.exit(2);
}

try {
  process.exitCode =
    (await (command === "doctor" ? runDoctor(rest) : runSnapshot(rest))) ?? 0;
} catch (error) {
  const message =
    error instanceof ControlError
      ? error.message
      : `unexpected failure: ${error}`;
  console.error(`control-v3: ${message}`);
  process.exitCode = 1;
}
