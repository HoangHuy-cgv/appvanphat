import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { establishSession, expect, test, type Page } from "./fixture.ts";

const DIRECTOR_PHONE = "0901000003";
const ARTIFACT_DIR =
  process.env.UI_PROBE_ARTIFACT_DIR ??
  path.resolve(import.meta.dirname, "../../.audit/ui-tbl-skip-meta");

type RouteProbe = {
  thTotal: number;
  thBare: number;
  catalogLabels: (string | null)[];
  description: string | null;
  themeColor: string | null;
  skipVisibleAfterTab: boolean;
  mainFocusedAfterEnter: boolean;
};

async function probeRoute(
  page: Page,
  route: string,
  shotPrefix: string,
): Promise<RouteProbe> {
  await page.goto(route);
  const skip = page.getByRole("link", { name: "Bỏ qua tới nội dung" });
  await expect(skip).toHaveAttribute("href", "#main-content");
  const hiddenTransform = await skip.evaluate(
    (node) => getComputedStyle(node as HTMLElement).transform,
  );
  expect(hiddenTransform, `${route} skip link rests off-screen`).not.toBe(
    "none",
  );
  await page.screenshot({ path: `${shotPrefix}-before.png` });
  await page.keyboard.press("Tab");
  await expect(skip, `${route} first Tab focuses the skip link`).toBeFocused();
  const skipVisibleAfterTab = await skip.isVisible();
  expect(
    skipVisibleAfterTab,
    `${route} skip link is visible when focused`,
  ).toBe(true);
  await page.screenshot({ path: `${shotPrefix}-skip-focused.png` });
  await page.keyboard.press("Enter");
  const main = page.locator("#main-content");
  await expect(main, `${route} Enter moves focus into main`).toBeFocused();
  await page.screenshot({ path: `${shotPrefix}-after-enter.png` });
  const dom = await page.evaluate(() => {
    const cells = [...document.querySelectorAll("th")];
    return {
      thTotal: cells.length,
      thBare: cells.filter((cell) => cell.getAttribute("scope") !== "col")
        .length,
      catalogLabels: [...document.querySelectorAll("table.catalog-table")].map(
        (table) => table.getAttribute("aria-label"),
      ),
      description:
        document
          .querySelector('meta[name="description"]')
          ?.getAttribute("content") ?? null,
      themeColor:
        document
          .querySelector('meta[name="theme-color"]')
          ?.getAttribute("content") ?? null,
    };
  });
  return { ...dom, skipVisibleAfterTab, mainFocusedAfterEnter: true };
}

test("P2 UI TBL/SKIP/META: scoped headers, skip link, metadata", async ({
  browser,
}) => {
  mkdirSync(ARTIFACT_DIR, { recursive: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  await establishSession(page, DIRECTOR_PHONE);

  const results: Record<string, RouteProbe> = {
    "/": await probeRoute(page, "/", path.join(ARTIFACT_DIR, "home")),
    "/catalog": await probeRoute(
      page,
      "/catalog",
      path.join(ARTIFACT_DIR, "catalog"),
    ),
  };
  writeFileSync(
    path.join(ARTIFACT_DIR, "probe.json"),
    `${JSON.stringify(results, null, 2)}\n`,
  );

  for (const [route, result] of Object.entries(results)) {
    expect(result.thBare, `${route} bare th without scope`).toBe(0);
    expect(
      result.description?.length ?? 0,
      `${route} meta description`,
    ).toBeGreaterThan(20);
    expect(result.themeColor, `${route} meta theme-color`).toBe("#110f0d");
    expect(
      result.skipVisibleAfterTab,
      `${route} skip link visible on focus`,
    ).toBe(true);
    expect(result.mainFocusedAfterEnter, `${route} focus lands in main`).toBe(
      true,
    );
  }
  const catalog = results["/catalog"];
  expect(
    catalog?.thTotal ?? 0,
    "/catalog renders table headers",
  ).toBeGreaterThan(0);
  expect(
    catalog?.catalogLabels.length ?? 0,
    "/catalog renders catalog tables",
  ).toBeGreaterThan(0);
  for (const label of catalog?.catalogLabels ?? []) {
    expect(
      label?.length ?? 0,
      "/catalog table carries an accessible label",
    ).toBeGreaterThan(0);
  }
  await context.close();
});
