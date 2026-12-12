import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { ControlError, DEFAULT_PHONE } from "./cli.mjs";

export const DEFAULT_BASE_URL = "http://localhost:5173";

export let baseUrl = (
  process.env.CONTROL_BASE_URL ??
  process.env.VERIFY_BASE_URL ??
  DEFAULT_BASE_URL
).replace(/\/+$/, "");

export function setBaseUrl(next) {
  baseUrl = String(next ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
  return baseUrl;
}

export async function reach(targetUrl = baseUrl) {
  const normalized = String(targetUrl).replace(/\/+$/, "");
  try {
    const response = await fetch(`${normalized}/api/access/me`, {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    return { reachable: true, status: response.status };
  } catch {
    return { reachable: false, status: null };
  }
}

// POST /api/dev/session requires the deployment seed secret as x-seed-key
// (see src/modules/access/service/dev-session.ts). Read it like the seed
// route callers do: env first, then the repo-root .dev.vars.
function devSeedKey() {
  if (process.env.DEV_SEED_KEY) return process.env.DEV_SEED_KEY;
  const devVarsPath = path.join(import.meta.dirname, "..", "..", ".dev.vars");
  if (!existsSync(devVarsPath)) return "";
  const match = /^DEV_SEED_KEY\s*=\s*(.*)$/m.exec(
    readFileSync(devVarsPath, "utf8"),
  );
  const raw = match?.[1];
  return raw ? raw.trim().replace(/^["']|["']$/g, "") : "";
}

export async function checkSeeded(targetUrl = baseUrl, phone = DEFAULT_PHONE) {
  const normalized = String(targetUrl).replace(/\/+$/, "");
  try {
    const response = await fetch(`${normalized}/api/dev/session`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-seed-key": devSeedKey(),
      },
      body: JSON.stringify({ phone }),
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function browserStatus() {
  try {
    const { chromium } = await import("@playwright/test");
    const executable = chromium.executablePath();
    return { name: "chromium", available: existsSync(executable), executable };
  } catch {
    return { name: "chromium", available: false, executable: null };
  }
}

export function unreachableMessage(targetUrl = baseUrl) {
  return `dev server not reachable at ${targetUrl} — run pnpm dev first, pass --isolated, or set CONTROL_BASE_URL / --base-url to the running app`;
}

export function browserMessage() {
  return "chromium is not installed — run pnpm exec playwright install chromium";
}

export function plan(target, options, extra) {
  const entry = new URL(target.entryPath, baseUrl).href;
  const viewport = options.viewport ?? {
    name: "desktop",
    width: 1920,
    height: 1080,
  };
  const actions =
    options.actions ??
    (options.click ? [{ type: "click", testid: options.click }] : []);
  const actionSteps = actions.map((action) => {
    if (action.type === "fill")
      return `fill [data-testid="${action.testid}"] with ${JSON.stringify(action.value)}`;
    if (action.type === "fill-label")
      return `fill label ${JSON.stringify(action.label)} with ${JSON.stringify(action.value)}`;
    if (action.type === "select" && "option" in action)
      return `select [data-testid="${action.testid}"] visible option ${JSON.stringify(action.option)}`;
    if (action.type === "select")
      return `select [data-testid="${action.testid}"] option ${JSON.stringify(action.value)}`;
    if (action.type === "press") return `press "${action.key}"`;
    if (action.type === "click-role")
      return `click role="${action.role}" name=${JSON.stringify(action.name)}`;
    return `click [data-testid="${action.testid}"]`;
  });
  return {
    dryRun: true,
    route: target.entryPath,
    url: entry,
    phone: options.phone,
    auth: options.phone === "none" ? "anonymous" : "dev-session",
    expect: {
      screen: options.expectScreen,
      heading: options.expectHeading,
      text: options.expectText,
      noText: options.expectNoText,
    },
    viewport: `${viewport.width}x${viewport.height}`,
    steps: [
      "launch chromium",
      options.phone === "none"
        ? "anonymous session (no /api/dev/session call)"
        : `POST ${baseUrl}/api/dev/session as ${options.phone}`,
      `open ${entry}`,
      ...(options.before ? ["capture before-click screenshot"] : []),
      ...actionSteps,
      ...extra,
    ],
  };
}

export async function postDevSession(apiRequest, phone) {
  if (phone === "none") return;
  let response;
  try {
    response = await apiRequest.post(`${baseUrl}/api/dev/session`, {
      data: { phone },
      headers: { "x-seed-key": devSeedKey() },
      failOnStatusCode: false,
    });
  } catch {
    throw new ControlError(unreachableMessage());
  }
  if (response.ok()) return;
  const body = await response.json().catch(() => null);
  const code =
    body !== null && typeof body.error === "string" ? body.error : "";
  if (response.status() === 404) {
    throw new ControlError(
      `dev sign-in is disabled at ${baseUrl} — run pnpm dev, not a production build`,
    );
  }
  if (code === "dev_seed_missing") {
    throw new ControlError(
      `the dev database has no employee ${phone} — run POST /api/dev/seed with the DEV_SEED_KEY from .dev.vars (pnpm test:e2e seeds it)`,
    );
  }
  throw new ControlError(
    `dev sign-in answered ${response.status()}${code === "" ? "" : ` ${code}`} — seed the dev database (POST /api/dev/seed) and run pnpm dev`,
  );
}

export async function exportSessionState(phone, outPath) {
  const reached = await reach();
  if (!reached.reachable) throw new ControlError(unreachableMessage());
  const { request } = await import("@playwright/test");
  const api = await request.newContext({ baseURL: baseUrl });
  try {
    await postDevSession(api, phone);
    mkdirSync(path.dirname(outPath), { recursive: true });
    await api.storageState({ path: outPath });
    return { phone, url: baseUrl, statePath: outPath };
  } finally {
    await api.dispose();
  }
}

async function screenIdentity(page) {
  const clean = (value) =>
    String(value ?? "")
      .replace(/\s+/g, " ")
      .trim();
  const heading = page.locator("main h1").first();
  const headingText =
    (await heading.count()) > 0 ? clean(await heading.innerText()) : "";
  if (headingText !== "")
    return { name: headingText, source: "heading", heading: headingText };
  const current = page.locator('nav a[aria-current="page"]').first();
  if ((await current.count()) > 0) {
    const name = clean(await current.innerText());
    if (name !== "") return { name, source: "nav", heading: headingText };
  }
  const title = clean(await page.title());
  return {
    name: title === "" ? "unknown" : title,
    source: "title",
    heading: headingText,
  };
}

async function readLanded(page, options, retry) {
  const read = async () => {
    const identity = await screenIdentity(page);
    const bodyText = await page.locator("body").innerText();
    return {
      result: {
        url: page.url(),
        screen: identity.name,
        screenSource: identity.source,
        heading: identity.heading,
        auth: options.phone === "none" ? "anonymous" : "dev-session",
      },
      bodyText,
    };
  };
  if (!retry) return read();
  const deadline = Date.now() + 10000;
  for (;;) {
    const landed = await read();
    try {
      assertExpectations(landed.result, options, landed.bodyText);
      return landed;
    } catch (error) {
      if (!(error instanceof ControlError) || Date.now() >= deadline)
        throw error;
      if (String(error.message).startsWith("refusal screen at")) throw error;
      await page.waitForTimeout(250);
    }
  }
}

function sameText(left, right) {
  return (
    String(left ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase() ===
    String(right ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase()
  );
}

export function assertExpectations(landed, options, bodyText) {
  const refusal = "Không có quyền";
  if (
    bodyText.includes(refusal) &&
    !(options.expectText ?? []).some((text) => text.includes(refusal))
  ) {
    throw new ControlError(
      `refusal screen at ${landed.url}: the body contains ${JSON.stringify(refusal)} — pass --expect-text ${JSON.stringify(refusal)} when the refusal is the behavior under test`,
    );
  }
  const emptyText = "Chưa có dữ liệu";
  const hasActions =
    (options.actions?.length ?? 0) > 0 || Boolean(options.click);
  if (
    bodyText.includes(emptyText) &&
    !options.allowEmpty &&
    !hasActions &&
    !(options.expectText ?? []).some((text) => text.includes(emptyText))
  ) {
    throw new ControlError(
      `empty state at ${landed.url}: the body contains ${JSON.stringify(emptyText)} — a drive that asserts nothing on no rows is worse than no drive; pass --allow-empty or --expect-text ${JSON.stringify(emptyText)} when the empty list is the behavior under test`,
    );
  }
  if (
    options.expectScreen != null &&
    !sameText(landed.screen, options.expectScreen)
  ) {
    throw new ControlError(
      `screen mismatch at ${landed.url}: expected ${JSON.stringify(options.expectScreen)}, landed ${JSON.stringify(landed.screen)} (source ${landed.screenSource}) — a route that refuses or redirects lands on another screen`,
    );
  }
  if (
    options.expectHeading != null &&
    !sameText(landed.heading, options.expectHeading)
  ) {
    throw new ControlError(
      `heading mismatch at ${landed.url}: expected ${JSON.stringify(options.expectHeading)}, main h1 is ${JSON.stringify(landed.heading)} — a role refusal can keep the heading`,
    );
  }
  for (const text of options.expectText ?? []) {
    if (!bodyText.includes(text)) {
      throw new ControlError(
        `text missing at ${landed.url}: expected the body to contain ${JSON.stringify(text)}`,
      );
    }
  }
  for (const text of options.expectNoText ?? []) {
    if (bodyText.includes(text)) {
      throw new ControlError(
        `unexpected text at ${landed.url}: the body contains ${JSON.stringify(text)} — a refusal is a real screen`,
      );
    }
  }
}

export async function shellScreens(page) {
  const links = await page.locator("aside.sidebar a[href^='/']").all();
  const screens = [];
  const seen = new Set();
  for (const link of links) {
    const href = await link.getAttribute("href");
    if (href === null || seen.has(href)) continue;
    seen.add(href);
    const listed = await link.getAttribute("data-screen");
    const label = (await link.innerText()).replace(/\s+/g, " ").trim();
    screens.push({ route: href.split("?")[0], screen: listed, label });
  }
  return screens;
}

async function drive(page, action) {
  if (action.type === "fill") {
    const field = page.getByTestId(action.testid).first();
    await field.waitFor({ state: "visible", timeout: 10000 });
    await field.fill(action.value);
  } else if (action.type === "fill-label") {
    const field = page.getByLabel(action.label).first();
    await field.waitFor({ state: "visible", timeout: 10000 });
    await field.fill(action.value);
  } else if (action.type === "select") {
    const field = page.getByTestId(action.testid).first();
    await field.waitFor({ state: "visible", timeout: 10000 });
    if ("option" in action) await field.selectOption({ label: action.option });
    else await field.selectOption(action.value);
  } else if (action.type === "press") {
    await page.keyboard.press(action.key);
  } else if (action.type === "click-role") {
    const trigger = page.getByRole(action.role, { name: action.name }).first();
    await trigger.waitFor({ state: "visible", timeout: 10000 });
    await trigger.click();
  } else {
    const trigger = page.getByTestId(action.testid).first();
    await trigger.waitFor({ state: "visible", timeout: 10000 });
    await trigger.click();
  }
  await settle(page);
}

async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    const running = document
      .getAnimations()
      .map((animation) => animation.finished.catch(() => undefined));
    await Promise.race([
      Promise.all(running),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  });
}

function attachCollectors(page, sink) {
  page.on("console", (message) => {
    sink.console.push({
      type: message.type(),
      text: message.text(),
      location: message.location(),
    });
  });
  page.on("pageerror", (error) => {
    const stack =
      typeof error.stack === "string"
        ? error.stack.split("\n").slice(0, 3).join("\n")
        : "";
    sink.pageErrors.push({ message: error.message, stack });
  });
  page.on("requestfailed", (request) => {
    sink.requests.push({
      method: request.method(),
      url: request.url(),
      status: null,
      failure: request.failure()?.errorText ?? "failed",
    });
  });
  page.on("response", (response) => {
    const status = response.status();
    if (status < 400) return;
    sink.requests.push({
      method: response.request().method(),
      url: response.url(),
      status,
      failure: null,
    });
  });
}

const SIGNAL_EXIT_CODE = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
const activeBrowsers = new Set();
let browserSignalHandlerEnabled = true;
let signalHandlersInstalled = false;
let shutdownPromise = null;

async function closeBrowserSafely(browser, timeoutMs = 4000) {
  const proc = typeof browser.process === "function" ? browser.process() : null;
  let timer;
  try {
    await Promise.race([
      browser.close().catch(() => {}),
      new Promise((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  if (proc && proc.exitCode === null && proc.signalCode === null) {
    try {
      proc.kill("SIGKILL");
    } catch {}
  }
}

function handleBrowserSignal(signal) {
  const exitCode = SIGNAL_EXIT_CODE[signal] ?? 1;
  if (shutdownPromise !== null) return;
  const browsers = [...activeBrowsers];
  activeBrowsers.clear();
  shutdownPromise = Promise.allSettled(
    browsers.map((browser) => closeBrowserSafely(browser)),
  ).finally(() => {
    process.exit(exitCode);
  });
}

const boundSignalHandlers = Object.keys(SIGNAL_EXIT_CODE).map((signal) => [
  signal,
  () => handleBrowserSignal(signal),
]);

function removeSignalListeners() {
  if (!signalHandlersInstalled) return;
  signalHandlersInstalled = false;
  for (const [signal, listener] of boundSignalHandlers) {
    process.off(signal, listener);
  }
}

function installSignalHandlers() {
  if (!browserSignalHandlerEnabled || signalHandlersInstalled) return;
  signalHandlersInstalled = true;
  for (const [signal, listener] of boundSignalHandlers) {
    process.on(signal, listener);
  }
}

function uninstallSignalHandlers() {
  if (!signalHandlersInstalled || activeBrowsers.size > 0) return;
  removeSignalListeners();
}

export function setBrowserSignalHandlerEnabled(enabled) {
  browserSignalHandlerEnabled = Boolean(enabled);
  if (!browserSignalHandlerEnabled) {
    removeSignalListeners();
  } else if (activeBrowsers.size > 0) {
    installSignalHandlers();
  }
}

export async function closeAllManagedBrowsers() {
  const browsers = [...activeBrowsers];
  activeBrowsers.clear();
  await Promise.allSettled(
    browsers.map((browser) => closeBrowserSafely(browser)),
  );
  uninstallSignalHandlers();
}

export async function launchManagedBrowser(options = {}) {
  const { chromium } = await import("@playwright/test");
  let browser;
  try {
    browser = await chromium.launch({
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      ...options,
    });
  } catch {
    throw new ControlError(browserMessage());
  }
  if (shutdownPromise !== null) {
    await closeBrowserSafely(browser);
    throw new ControlError("browser launch interrupted by signal");
  }
  activeBrowsers.add(browser);
  installSignalHandlers();
  const release = () => {
    activeBrowsers.delete(browser);
    uninstallSignalHandlers();
  };
  browser.once?.("disconnected", release);
  return {
    browser,
    async close() {
      activeBrowsers.delete(browser);
      try {
        await browser.close();
      } finally {
        uninstallSignalHandlers();
      }
    },
  };
}

export async function withScreen(target, options, run) {
  const reached = await reach();
  if (!reached.reachable) throw new ControlError(unreachableMessage());
  const { devices } = await import("@playwright/test");
  const managed = await launchManagedBrowser();
  const { browser } = managed;
  try {
    const viewport = options.viewport ?? {
      name: "desktop",
      width: 1920,
      height: 1080,
    };
    const context = await browser.newContext({
      ...devices["Desktop Chrome"],
      viewport: { width: viewport.width, height: viewport.height },
      ...(viewport.width < 768 ? { hasTouch: true } : {}),
    });
    await postDevSession(context.request, options.phone);
    const page = await context.newPage();
    const sink = { console: [], pageErrors: [], requests: [] };
    attachCollectors(page, sink);
    const url = new URL(target.entryPath, baseUrl).href;
    await page.goto(url, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const actions =
      options.actions ??
      (options.click ? [{ type: "click", testid: options.click }] : []);
    if (options.before && actions.length > 0 && options.beforePath) {
      await page.screenshot({ path: options.beforePath });
    }
    for (const action of actions) {
      await drive(page, action);
    }
    if (actions.length > 0) {
      await settle(page);
    }
    const landed = await readLanded(page, options, actions.length > 0);
    assertExpectations(landed.result, options, landed.bodyText);
    return await run(page, landed.result, sink);
  } finally {
    await managed.close();
  }
}
