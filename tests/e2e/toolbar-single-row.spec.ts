import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const DIRECTOR = "0901000003";

async function expectSingleRowToolbar(
  page: Page,
  csvTestId: string,
): Promise<void> {
  const metrics = await page.evaluate((testId) => {
    const csv = document.querySelector<HTMLElement>(
      `[data-testid="${testId}"]`,
    );
    if (csv === null) return null;
    const bar = csv.closest<HTMLElement>(
      ".catalog-toolbar, .catalog-tabs-bar, .money-filter",
    );
    if (bar === null) return null;
    const barRect = bar.getBoundingClientRect();
    const csvRect = csv.getBoundingClientRect();
    const doc = document.documentElement;
    const controls = [
      ...bar.querySelectorAll<HTMLElement>("button, input"),
    ].filter((el) => el.getBoundingClientRect().height > 0);
    const rowBands = new Set(
      controls.map((el) => Math.round(el.getBoundingClientRect().top / 8)),
    ).size;
    const wrappedControls = controls
      .filter((el) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (
          let node = walker.nextNode();
          node !== null;
          node = walker.nextNode()
        ) {
          if ((node.textContent ?? "").trim() === "") continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          if (range.getClientRects().length > 1) return true;
        }
        return false;
      })
      .map((el) => (el.textContent ?? "").trim());
    return {
      wrap: getComputedStyle(bar).flexWrap,
      barHeight: Math.round(barRect.height),
      barOverflow: bar.scrollWidth - bar.clientWidth,
      rowBands,
      wrappedControls,
      csvInsideBar:
        csvRect.top >= barRect.top - 1 && csvRect.bottom <= barRect.bottom + 1,
      docOverflow: doc.scrollWidth - doc.clientWidth,
    };
  }, csvTestId);
  expect(metrics, `${csvTestId} and its toolbar render`).not.toBeNull();
  expect(metrics?.wrap, `${csvTestId} toolbar must not wrap`).toBe("nowrap");
  expect(
    metrics?.barHeight ?? 0,
    `${csvTestId} toolbar is one ~40px row`,
  ).toBeLessThanOrEqual(44);
  expect(
    metrics?.rowBands ?? 2,
    `${csvTestId} controls share one row band`,
  ).toBe(1);
  expect(
    metrics?.wrappedControls ?? ["unknown"],
    `${csvTestId} control labels stay on one line`,
  ).toEqual([]);
  expect(
    metrics?.barOverflow ?? 1,
    `${csvTestId} toolbar must not clip horizontally`,
  ).toBeLessThanOrEqual(0);
  expect(
    metrics?.csvInsideBar,
    `${csvTestId} sits inside the toolbar row`,
  ).toBe(true);
  expect(
    metrics?.docOverflow ?? 1,
    "page must not overflow horizontally",
  ).toBeLessThanOrEqual(0);
}

test(
  "every list toolbar stays on one desktop row with Xuất CSV",
  { tag: ["@CSV2"] },
  async ({ page, request }) => {
    test.setTimeout(180_000);
    await resetFixture(request);
    await establishSession(page, DIRECTOR);
    await page.setViewportSize({ width: 1280, height: 800 });

    const screens: Array<{ route: string; csv: string }> = [
      { route: "/sales", csv: "export-sales-csv" },
      { route: "/quotations", csv: "export-quotations-csv" },
      ...["partner", "material", "product", "print-tool", "employee"].map(
        (tab) => ({
          route: `/catalog?tab=${tab}`,
          csv: `export-catalog-${tab}-csv`,
        }),
      ),
      { route: "/purchase?tab=order", csv: "export-order-purchase-csv" },
      { route: "/purchase?tab=silk", csv: "export-silk-purchase-csv" },
      { route: "/purchase?tab=stock", csv: "export-stock-purchase-csv" },
      { route: "/inventory", csv: "export-inventory-csv" },
      { route: "/delivery", csv: "export-delivery-candidates-csv" },
      { route: "/inventory?view=scrap", csv: "export-scrap-csv" },
      { route: "/money?tab=cashbook", csv: "export-ledger-csv" },
      { route: "/money?tab=receivable", csv: "export-receivable-csv" },
      { route: "/money?tab=payable", csv: "export-payable-csv" },
      { route: "/money?tab=accounts", csv: "export-accounts-csv" },
      { route: "/blowing", csv: "export-blowing-csv" },
      { route: "/blowing-documents", csv: "export-blowing-documents-csv" },
      { route: "/blowing-inventory", csv: "export-inventory-csv" },
    ];

    for (const screen of screens) {
      await test.step(`${screen.route} keeps one toolbar row`, async () => {
        await page.goto(screen.route);
        await expect(page.getByTestId(screen.csv)).toBeVisible();
        await expectSingleRowToolbar(page, screen.csv);
        if (
          screen.route.startsWith("/catalog") ||
          screen.route === "/quotations"
        ) {
          await page
            .locator(
              screen.route === "/quotations"
                ? ".catalog-toolbar"
                : ".catalog-tabs-bar",
            )
            .screenshot({
              path: test.info().outputPath(`${screen.csv}.png`),
            });
        }
      });
    }

    await test.step("delivery notes keep one toolbar row", async () => {
      await page.goto("/delivery");
      await page.getByTestId("delivery-tab-notes").click();
      await expect(page.getByTestId("export-delivery-notes-csv")).toBeVisible();
      await expectSingleRowToolbar(page, "export-delivery-notes-csv");
    });
  },
);
