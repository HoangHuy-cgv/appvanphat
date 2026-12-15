import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow, "horizontal page overflow").toBeLessThanOrEqual(1);
}

test(
  "M1 mobile: sign-in fits a 390px viewport without horizontal overflow",
  { tag: ["@M1"] },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/sign-in");
    await expect(
      page.getByRole("heading", { name: "Đăng nhập" }),
    ).toBeVisible();
    await expect(page.locator("#phoneNumber")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.screenshot({
      path: test.info().outputDir + "/mobile-sign-in.png",
    });
  },
);

test(
  "M2 mobile: authenticated screen smoke fits 390px without overflow",
  { tag: ["@M2"] },
  async ({ browser, request }) => {
    test.setTimeout(180_000);
    await resetFixture(request);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    const page = await context.newPage();
    await establishSession(page, "0901000003");

    await page.goto("/sales");
    await expect(page.getByTestId("sales-title")).toBeAttached();
    await expect(page.getByTestId("sales-create-open")).toHaveCount(0);
    await expect(page.getByTestId("export-sales-csv")).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await page.goto("/production");
    await expect(page.getByTestId("production-stage-tabs")).toBeVisible();
    await expect(page.getByTestId("production-board")).toBeVisible();
    await expect(page.getByTestId("production-create-open")).toHaveCount(0);
    await expect(page.getByTestId("production-mobile-filters")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByTestId("production-stage-tab-cut").click();
    await expect(page.getByTestId("production-stage-tab-cut")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByTestId("production-column-cut")).toBeVisible();
    await expect(page.getByTestId("production-column-laminate")).toBeHidden();
    await expectNoHorizontalOverflow(page);

    await page.goto("/money");
    await expect(page.getByTestId("money-title")).toBeAttached();
    await expect(page.locator(".money-kpi")).toHaveCount(4);
    for (const kpi of await page.locator(".money-kpi").all()) {
      await expect(kpi).toBeVisible();
    }
    await expect(page.getByTestId("money-open-compose")).toHaveCount(0);
    await expectNoHorizontalOverflow(page);

    await page.goto("/quotations");
    await expect(page.getByTestId("quote-create-open")).toHaveCount(0);
    await expect(page.getByTestId("quote-search")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.goto("/purchase");
    await expect(page.getByTestId("purchase-tab-order")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.goto("/inventory");
    await expect(page.getByTestId("inventory-page")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.goto("/delivery");
    await expect(page.getByTestId("delivery-tab-candidates")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.goto("/catalog");
    await expect(page.getByTestId("catalog-tab-partner")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.getByTestId("catalog-tab-print-tool").click();
    const firstRow = page.getByTestId("print-tool-row").first();
    await expect(firstRow).toBeVisible();
    await firstRow.click();
    await expect(page.locator(".drawer-panel")).toBeVisible();
    await expectNoHorizontalOverflow(page);
    const drawerFit = await page.locator(".drawer-panel").evaluate((panel) => ({
      scrollWidth: panel.scrollWidth,
      clientWidth: panel.clientWidth,
    }));
    expect(drawerFit.scrollWidth).toBeLessThanOrEqual(
      drawerFit.clientWidth + 1,
    );
    await context.close();
  },
);
