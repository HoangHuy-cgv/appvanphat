import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  test as base,
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
  type Response as PageResponse,
} from "@playwright/test";

export {
  expect,
  type APIRequestContext,
  type Browser,
  type Locator,
  type Page,
  type PageResponse,
};

const root = path.resolve(import.meta.dirname, "../..");

export const FIXTURE = {
  phone: "0901000002",
  password: "VanPhat!2026",
} as const;

let runtimeErrors: string[] = [];
const guardedPages = new WeakSet<Page>();

function attachRuntimeGuard(page: Page): void {
  if (guardedPages.has(page)) return;
  guardedPages.add(page);
  page.on("pageerror", (error) => {
    runtimeErrors.push(`[pageerror] ${error.message}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) {
      runtimeErrors.push(
        `[http ${response.status()}] ${response.request().method()} ${response.url()}`,
      );
    }
  });
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (text.includes("the server responded with a status of 4")) return;
    runtimeErrors.push(`[console.error] ${text}`);
  });
}

async function trackContext(context: BrowserContext): Promise<BrowserContext> {
  context.on("page", attachRuntimeGuard);
  for (const page of context.pages()) attachRuntimeGuard(page);
  return context;
}

function guardedBrowser(browser: Browser): Browser {
  return new Proxy(browser, {
    get(target, property, receiver) {
      if (property === "newContext") {
        return async (...args: Parameters<Browser["newContext"]>) =>
          trackContext(await target.newContext(...args));
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export const test = base.extend<{ guard: void }>({
  browser: async ({ browser }, use) => {
    await use(guardedBrowser(browser));
  },
  guard: [
    async ({}, use) => {
      runtimeErrors = [];
      await use();
      expect(
        runtimeErrors,
        "Unexpected browser runtime, console.error, or HTTP 5xx errors",
      ).toEqual([]);
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    attachRuntimeGuard(page);
    await use(page);
  },
});

async function devSeedKey(): Promise<string> {
  const file = path.join(root, ".dev.vars");
  if (!existsSync(file)) return "";
  const text = await readFile(file, "utf8");
  const match = /^DEV_SEED_KEY\s*=\s*(.*)$/m.exec(text);
  const value = match?.[1];
  return value ? value.trim().replace(/^["']|["']$/g, "") : "";
}

export async function resetFixture(
  request: APIRequestContext,
  scope?: string,
): Promise<void> {
  if (process.env.E2E_EMPTY_STATE === "1") return;
  const key = await devSeedKey();
  if (!key)
    throw new Error(
      "tests/e2e: DEV_SEED_KEY is missing from .dev.vars; copy .dev.vars.example and fill it",
    );
  const headers: Record<string, string> = { "x-seed-key": key };
  if (scope !== undefined) headers["x-e2e-scope"] = scope;
  let response;
  try {
    response = await request.post("/api/dev/seed", { headers });
  } catch (error) {
    const base = process.env.VERIFY_BASE_URL ?? "http://localhost:5173";
    throw new Error(
      `tests/e2e: the dev server does not answer at ${base}; start pnpm dev`,
      { cause: error },
    );
  }
  if (response.status() !== 200) {
    throw new Error(
      `tests/e2e: seed answered ${response.status()}, is pnpm dev running?`,
    );
  }
}

export async function establishSession(
  page: Page,
  phone: string,
): Promise<void> {
  attachRuntimeGuard(page);
  const response = await page.request.post("/api/dev/session", {
    data: { phone },
    headers: { "x-seed-key": await devSeedKey() },
  });
  if (!response.ok()) {
    throw new Error(
      `tests/e2e: dev session answered ${response.status()} for ${phone}`,
    );
  }
  await page.goto("/");
}

export async function assertNonEmptyState(
  request: APIRequestContext,
  phone: string,
): Promise<void> {
  let probe;
  try {
    probe = await request.post("/api/dev/session", {
      data: { phone },
      headers: { "x-seed-key": await devSeedKey() },
    });
  } catch (error) {
    throw new Error(
      "tests/e2e: empty-state guard — the dev server does not answer; start pnpm test:e2e",
      {
        cause: error,
      },
    );
  }
  if (!probe.ok()) {
    throw new Error(
      `tests/e2e: empty-state guard — no seeded session for ${phone} (answered ${probe.status()}); the state is empty, seed first`,
    );
  }
}

export async function expectViewportFit(
  page: Page,
  options: { allowPageScroll?: boolean; minTapTargetPx?: number } = {},
): Promise<void> {
  const metrics = await page.evaluate((minPx) => {
    const doc = document.documentElement;
    const smallTargets: string[] = [];
    if (minPx !== undefined) {
      for (const el of document.querySelectorAll("button, a, select, input")) {
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        if (rect.height < minPx) {
          smallTargets.push(
            `${el.tagName.toLowerCase()}:${Math.round(rect.height)}px`,
          );
        }
      }
    }
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      scrollHeight: doc.scrollHeight,
      innerHeight: window.innerHeight,
      smallTargets,
    };
  }, options.minTapTargetPx);
  expect(metrics.scrollWidth, "horizontal overflow").toBeLessThanOrEqual(
    metrics.clientWidth,
  );
  if (options.allowPageScroll !== true) {
    expect(metrics.scrollHeight, "vertical page overflow").toBeLessThanOrEqual(
      metrics.innerHeight,
    );
  }
  if (options.minTapTargetPx !== undefined) {
    expect(
      metrics.smallTargets,
      `tap targets < ${options.minTapTargetPx}px`,
    ).toEqual([]);
  }
}

export async function setChipChecked(
  input: Locator,
  on: boolean,
): Promise<void> {
  if ((await input.isChecked()) === on) return;
  await input.evaluate((node) => {
    const host = (node.closest("label") ?? node) as HTMLElement;
    host.click();
  });
  await expect(input).toBeChecked({ checked: on });
}
