import path from "node:path";

import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const DIRECTOR = "0901000003";
const SALES = "0901000004";

type Reply = Record<string, unknown> & { status: number; error?: string };

async function api(
  page: Page,
  method: string,
  url: string,
  data?: unknown,
): Promise<Reply> {
  const response = await page.request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
  });
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status(), ...body };
}

function must<T>(value: T | undefined, label = "value"): T {
  if (value === undefined) throw new Error(`missing ${label}`);
  return value;
}

async function createMaterial(
  page: Page,
  input: {
    name: string;
    group: "film" | "chemical" | "scrap";
    kind?: string;
    unit: "meter" | "kg";
    widthMm?: number;
    thicknessMic?: number;
    isOffcut?: boolean;
  },
): Promise<string> {
  const material = await api(page, "POST", "/api/catalog/materials", {
    name: input.name,
    fullName: input.name,
    group: input.group,
    ...(input.kind === undefined ? {} : { kind: input.kind }),
    unit: input.unit,
    widthMm: input.widthMm,
    thicknessMic: input.thicknessMic,
    isOffcut: input.isOffcut,
  });
  expect(material.status).toBe(201);
  return must(material.material as { id: string } | undefined, "material").id;
}

async function seedStock(
  page: Page,
  input: {
    itemId: string;
    warehouse: "van_phat" | "blowing_machine";
    quantity: number;
  },
): Promise<void> {
  const adjustment = await api(page, "POST", "/api/inventory/adjust", {
    itemId: input.itemId,
    warehouse: input.warehouse,
    actualQuantity: input.quantity,
    note: "Seed for the inventory spec",
  });
  expect(adjustment.status).toBe(201);
}

async function readScrapClosing(page: Page, itemId: string): Promise<number> {
  const balance = await api(
    page,
    "GET",
    "/api/inventory/stock-balance?period=all&group=scrap",
  );
  expect(balance.status).toBe(200);
  const rows = must(
    balance.rows as
      | Array<{ id: string; warehouse: string; closingQuantity: number }>
      | undefined,
    "rows",
  );
  const row = rows.find(
    (entry) => entry.id === itemId && entry.warehouse === "van_phat",
  );
  return must(row, "scrap row").closingQuantity;
}

test(
  "I1-I3 balance, stock card, and direct count",
  { tag: ["@I1", "@I3"] },
  async ({ page }) => {
    await resetFixture(page.request);
    await establishSession(page, DIRECTOR);
    const stamp = Date.now();

    const filmName = `Màng kiểm thẻ ${stamp}`;
    const filmId = await createMaterial(page, {
      name: filmName,
      group: "film",
      unit: "meter",
    });
    await seedStock(page, {
      itemId: filmId,
      warehouse: "van_phat",
      quantity: 100,
    });

    const resinName = `Hạt nhựa ${stamp}`;
    const resinId = await createMaterial(page, {
      name: resinName,
      group: "chemical",
      kind: "resin",
      unit: "kg",
    });
    await seedStock(page, {
      itemId: resinId,
      warehouse: "blowing_machine",
      quantity: 40,
    });

    await page.goto("/inventory");
    await expect(page.getByTestId("inventory-page")).toBeVisible();
    await expect(
      page.getByTestId("inventory-tab-printed_film"),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("inventory-tab-plain_film")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    await page.getByTestId("inventory-tab-plain_film").click();
    await expect(page.getByTestId("inventory-tab-plain_film")).toHaveAttribute(
      "aria-selected",
      "true",
    );

    const filmRow = page.getByTestId(`inventory-row-${filmId}`);
    await expect(filmRow).toBeVisible();
    await expect(filmRow).toContainText(filmName);
    await expect(filmRow).toContainText("100");
    await expect(filmRow).toContainText("Đủ hàng");

    await page.getByTestId("inventory-search").fill(filmName);
    await expect(filmRow).toBeVisible();
    await page.getByTestId("inventory-search").fill(`khong-co-${stamp}`);
    await expect(page.getByTestId("inventory-table")).toContainText(
      "Chưa có dữ liệu",
    );
    await page.getByTestId("inventory-search").fill("");
    await expect(filmRow).toBeVisible();

    await filmRow.click();
    const drawer = page.getByRole("dialog");
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(filmName);
    const cardTable = page.getByTestId("inventory-card-table");
    await expect(cardTable).toContainText("Điều chỉnh");
    await expect(cardTable).toContainText("+100");
    await expect(cardTable).toContainText("100");

    await test.step("stock_count_saved: a real count saves and shows the success strip", async () => {
      await page.getByTestId("inventory-adjust-open").click();
      await page.getByTestId("inventory-adjust-input").fill("95");
      await page.getByTestId("inventory-adjust-note").fill("Kiểm kê cuối ngày");
      await page.getByTestId("inventory-adjust-save").click();
      await expect(page.getByTestId("inventory-adjust-success")).toHaveText(
        "Đã ghi kiểm kê",
      );
    });
    await expect(cardTable).toContainText("-5");
    await expect(cardTable).toContainText("95");
    await page.getByRole("button", { name: "Đóng" }).click();
    await expect(drawer).toHaveCount(0);
    await expect(filmRow).toContainText("95");

    await filmRow.click();
    await page.getByTestId("inventory-adjust-open").click();
    await test.step("no_stock_change: an unchanged count is refused and nothing is written", async () => {
      await page.getByTestId("inventory-adjust-input").fill("95");
      await page.getByTestId("inventory-adjust-save").click();
      await expect(page.getByTestId("inventory-card-error")).toHaveText(
        "Số thực tế trùng với số sổ sách",
      );
      await expect(page.getByTestId("inventory-adjust-input")).toBeVisible();
    });
    await test.step("invalid_count_quantity: a count that is not a number keeps the drawer open on its error", async () => {
      await page.getByTestId("inventory-adjust-input").fill("abc");
      await page.getByTestId("inventory-adjust-save").click();
      await expect(page.getByTestId("inventory-card-error")).toHaveText(
        "Số lượng kiểm kê không hợp lệ (túi và cuộn phải là số nguyên)",
      );
      await expect(page.getByTestId("inventory-adjust-input")).toBeVisible();
    });
    await page.getByTestId("inventory-adjust-cancel").click();
    await page.getByRole("button", { name: "Đóng" }).click();

    await page.getByTestId("nav-blowing-inventory").click();
    const resinRow = page.getByTestId(`inventory-row-${resinId}`);
    await expect(resinRow).toBeVisible();
    await expect(resinRow).toContainText("40");
    await expect(resinRow).toContainText("Đủ hàng");

    await page.goto("/inventory");
    await page.getByTestId("inventory-tab-pouch_ngcs").click();
    await expect(page.getByTestId("inventory-table")).toContainText(
      "Chưa có dữ liệu",
    );

    await page.getByTestId("inventory-tab-plain_film").click();
    await expect(filmRow).toBeVisible();

    await test.step("an inactive item keeps a read-only stock card, and an unknown link still reports stock_item_not_found", async () => {
      await api(
        page,
        "POST",
        `/api/catalog/materials/${filmId}/deactivate`,
        {},
      );
      await page.goto(`/inventory?card=${filmId}&warehouse=van_phat`);
      await expect(page.getByTestId("inventory-card-table")).toBeVisible();
      await expect(page.getByTestId("inventory-card-table")).toContainText(
        "100",
      );
      await expect(page.getByTestId("inventory-adjust-open")).toHaveCount(0);
      await page.screenshot({
        path: path.join(test.info().outputDir, "inactive-stock-card.png"),
        fullPage: true,
      });

      await page.goto("/inventory?card=khong-co&warehouse=van_phat");
      await expect(page.getByTestId("inventory-card-error")).toBeVisible();
      await expect(page.getByTestId("inventory-adjust-open")).toHaveCount(0);
    });
  },
);

test(
  "I4 count-reload-reread: a -5 count survives reload with balance and movement row",
  { tag: ["@I4"] },
  async ({ page }) => {
    await resetFixture(page.request);
    await establishSession(page, DIRECTOR);
    const stamp = Date.now();

    const filmName = `Màng reread ${stamp}`;
    const filmId = await createMaterial(page, {
      name: filmName,
      group: "film",
      unit: "meter",
    });
    await seedStock(page, {
      itemId: filmId,
      warehouse: "van_phat",
      quantity: 100,
    });

    await test.step("record a discrepant manual count through the UI (100 -> 95)", async () => {
      await page.goto("/inventory");
      await expect(
        page.getByTestId("inventory-tab-printed_film"),
      ).toHaveAttribute("aria-selected", "true");
      await page.getByTestId("inventory-tab-plain_film").click();
      await expect(
        page.getByTestId("inventory-tab-plain_film"),
      ).toHaveAttribute("aria-selected", "true");
      const row = page.getByTestId(`inventory-row-${filmId}`);
      await expect(row).toBeVisible();
      await expect(row).toContainText("100");
      await row.click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText(filmName);
      await page.getByTestId("inventory-adjust-open").click();
      await page.getByTestId("inventory-adjust-input").fill("95");
      await page.getByTestId("inventory-adjust-note").fill("Reread count");
      await page.getByTestId("inventory-adjust-save").click();
      await expect(page.getByTestId("inventory-adjust-success")).toBeVisible();
      await page.getByRole("button", { name: "Đóng" }).click();
      await expect(row).toContainText("95");
    });

    await test.step("reload re-reads the stored row and card from persisted storage", async () => {
      await page.reload();
      const row = page.getByTestId(`inventory-row-${filmId}`);
      await expect(row).toBeVisible();
      await expect(row).toContainText(filmName);
      await expect(row).toContainText("95");
      await row.click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText(filmName);
      const cardTable = page.getByTestId("inventory-card-table");
      await expect(cardTable).toContainText("-5");
      await expect(cardTable).toContainText("95");
      await page.screenshot({
        path: path.join(test.info().outputDir, "inventory-reread-reloaded.png"),
        fullPage: false,
      });
    });

    await test.step("storage agrees: balance 95 and a persisted -5 movement row", async () => {
      const balance = await api(page, "GET", "/api/inventory/stock-balance");
      expect(balance.status).toBe(200);
      const rows = (
        balance as unknown as {
          rows: Array<{
            id: string;
            warehouse: string;
            closingQuantity: number;
          }>;
        }
      ).rows;
      const stored = rows.find(
        (entry) => entry.id === filmId && entry.warehouse === "van_phat",
      );
      expect(stored?.closingQuantity).toBe(95);
      const card = await api(
        page,
        "GET",
        `/api/inventory/stock-card/${filmId}?warehouse=van_phat`,
      );
      expect(card.status).toBe(200);
      const moves = (card as unknown as { rows: Array<{ quantity: number }> })
        .rows;
      expect(moves.some((entry) => entry.quantity === -5)).toBe(true);
    });
  },
);

test(
  "I5 scrap sale pairs a posted PT with the stock deduction across reload and cancel",
  { tag: ["@I5"] },
  async ({ page }) => {
    test.setTimeout(240_000);
    await resetFixture(page.request);
    await establishSession(page, DIRECTOR);
    const stamp = Date.now();

    const scrapName = `Phe lieu ${stamp}`;
    const scrapId = await createMaterial(page, {
      name: scrapName,
      group: "scrap",
      kind: "mono_film",
      unit: "kg",
    });
    await seedStock(page, {
      itemId: scrapId,
      warehouse: "van_phat",
      quantity: 100,
    });

    let voucherCode = "";
    await test.step("records a scrap sale through the UI: stock drops, KK+PT row appears", async () => {
      await page.goto("/inventory");
      await expect(
        page.getByTestId("inventory-tab-printed_film"),
      ).toHaveAttribute("aria-selected", "true");
      await page.getByTestId("inventory-view-scrap").click();
      await expect(page.getByTestId("inventory-view-scrap")).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await expect(page.getByTestId("inventory-table")).toHaveCount(0);
      expect(await readScrapClosing(page, scrapId)).toBe(100);

      await page.getByTestId("inventory-scrap-open").click();
      const drawer = page.getByRole("dialog");
      await drawer
        .getByTestId("inventory-scrap-warehouse")
        .selectOption("van_phat");
      await drawer
        .getByTestId("inventory-scrap-material")
        .selectOption(scrapId);
      await drawer.getByTestId("inventory-scrap-quantity").fill("30");
      await drawer.getByTestId("inventory-scrap-amount").fill("150000");
      await expect(drawer.getByTestId("inventory-scrap-quantity")).toHaveValue(
        "30",
      );
      await expect(drawer.getByTestId("inventory-scrap-amount")).toHaveValue(
        "150.000",
      );
      await drawer.getByTestId("inventory-scrap-account").selectOption("sacom");
      await drawer
        .getByTestId("inventory-scrap-note")
        .fill("Ban phe lieu dot 1");
      const [created] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/inventory/scrap-sales" &&
            response.request().method() === "POST",
        ),
        drawer.getByTestId("inventory-scrap-submit").click(),
      ]);
      expect(created.status()).toBe(201);
      const body = (await created.json()) as {
        sale: { stockCode: string; voucherCode: string; state: string };
      };
      expect(body.sale.stockCode).toMatch(/^KK-\d{4}-\d{3}$/);
      expect(body.sale.voucherCode).toMatch(/^PT-\d{4}-\d{3}$/);
      expect(body.sale.state).toBe("posted");
      voucherCode = body.sale.voucherCode;
      await expect(drawer.getByTestId("inventory-scrap-success")).toBeVisible();
      await page.screenshot({
        path: path.join(test.info().outputDir, "scrap-sale-created-1920.png"),
        fullPage: false,
      });
      await drawer.getByRole("button", { name: "Đóng", exact: true }).click();

      expect(await readScrapClosing(page, scrapId)).toBe(70);
      const saleRow = page
        .getByTestId("inventory-scrap-table")
        .getByRole("row", { name: new RegExp(voucherCode) });
      await expect(saleRow).toBeVisible();
      await expect(saleRow).toContainText("Đã ghi sổ");
    });

    await test.step("reload re-reads the deducted stock and the paired KK/PT row", async () => {
      await page.reload();
      expect(await readScrapClosing(page, scrapId)).toBe(70);
      const saleRow = page
        .getByTestId("inventory-scrap-table")
        .getByRole("row", { name: new RegExp(voucherCode) });
      await expect(saleRow).toBeVisible();
      await saleRow.click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText(voucherCode);
      await expect(drawer).toContainText("Đã ghi sổ");
      await page.screenshot({
        path: path.join(test.info().outputDir, "scrap-sale-reloaded-1920.png"),
        fullPage: false,
      });
      await drawer.getByRole("button", { name: "Đóng", exact: true }).click();
    });

    await test.step("cancelling restores stock and cancels the paired PT, then reload shows both", async () => {
      const saleRow = page
        .getByTestId("inventory-scrap-table")
        .getByRole("row", { name: new RegExp(voucherCode) });
      await saleRow.click();
      const drawer = page.getByRole("dialog");
      await drawer.getByTestId("inventory-scrap-cancel-open").click();
      await drawer
        .getByTestId("inventory-scrap-cancel-reason")
        .fill("Khach doi y");
      const [cancelled] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname.endsWith("/cancel") &&
            response.request().method() === "POST",
        ),
        drawer.getByTestId("inventory-scrap-cancel-submit").click(),
      ]);
      expect(cancelled.status()).toBe(200);
      await drawer.getByRole("button", { name: "Đóng", exact: true }).click();

      expect(await readScrapClosing(page, scrapId)).toBe(100);

      await page.reload();
      expect(await readScrapClosing(page, scrapId)).toBe(100);
      const reloaded = page
        .getByTestId("inventory-scrap-table")
        .getByRole("row", { name: new RegExp(voucherCode) });
      await expect(reloaded).toContainText("Đã hủy");

      const stored = await api(page, "GET", "/api/inventory/scrap-sales");
      expect(stored.status).toBe(200);
      const sales = (
        stored as unknown as {
          sales: Array<{
            voucherCode: string;
            state: string;
            cancelReason: string | null;
          }>;
        }
      ).sales;
      const entry = sales.find((item) => item.voucherCode === voucherCode);
      expect(entry).toMatchObject({
        state: "cancel",
        cancelReason: "Khach doi y",
      });
    });
  },
);

test("plain-film stock reflects a standalone production split after reload", async ({
  page,
}, testInfo) => {
  await resetFixture(page.request);
  await establishSession(page, DIRECTOR);
  const sourceName = "Màng kiểm chia 1100mm";
  const sourceId = await createMaterial(page, {
    name: sourceName,
    group: "film",
    unit: "meter",
    widthMm: 1100,
  });
  await seedStock(page, {
    itemId: sourceId,
    warehouse: "van_phat",
    quantity: 100,
  });

  await page.goto("/inventory");
  await page.getByRole("tab", { name: "Màng NVL", exact: true }).click();
  const sourceRow = page.getByTestId(`inventory-row-${sourceId}`);
  await expect(sourceRow).toContainText(sourceName);
  await page.screenshot({
    path: testInfo.outputPath("film-split-toolbar.png"),
  });
  const open = page.getByRole("button", { name: "Chia cuộn", exact: true });
  await expect(open).toHaveCount(0);
  await page.goto("/production");
  await expect(open).toHaveCount(1);
  await expect(open).toBeVisible();
  await open.click();

  const drawer = page.getByRole("dialog");
  await drawer.getByTestId("slit-source-select").selectOption(sourceId);
  await drawer.getByTestId("slit-length-input").fill("25");
  await drawer.getByTestId("slit-target-width-input").fill("450");
  await drawer.getByTestId("slit-cut-count-input").fill("2");
  await expect(drawer.getByTestId("slit-keep-offcut-checkbox")).toBeChecked();
  await page.screenshot({ path: testInfo.outputPath("film-split-drawer.png") });
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/production/slit" &&
        response.request().method() === "POST",
    ),
    drawer.getByTestId("slit-submit-btn").click(),
  ]);
  expect(created.status()).toBe(201);
  const { slit } = (await created.json()) as {
    slit: {
      code: string;
      targetMaterial: { id: string };
      offcutMaterial: { id: string };
    };
  };
  await expect(drawer).toHaveCount(0);
  await page.goto("/inventory?group=plain_film");
  await page.reload();

  const balance = await api(
    page,
    "GET",
    "/api/inventory/stock-balance?period=all&group=plain_film",
  );
  expect(balance.status).toBe(200);
  const rows = balance.rows as Array<{
    id: string;
    warehouse: string;
    closingQuantity: number;
  }>;
  for (const [id, name, quantity, closingQuantity] of [
    [sourceId, sourceName, -25, 75],
    [slit.targetMaterial.id, "Màng kiểm chia 450mm", 50, 50],
    [slit.offcutMaterial.id, "Màng kiểm chia 200mm (Cuộn dư 200mm)", 25, 25],
  ] as const) {
    const row = page.getByTestId(`inventory-row-${id}`);
    await expect(row).toContainText(name);
    await expect(row.locator('td[data-label="Tồn cuối"]')).toHaveText(
      String(closingQuantity),
    );
    expect(
      rows.find((entry) => entry.id === id && entry.warehouse === "van_phat")
        ?.closingQuantity,
    ).toBe(closingQuantity);
    const card = await api(
      page,
      "GET",
      `/api/inventory/stock-card/${id}?warehouse=van_phat`,
    );
    expect(card.status).toBe(200);
    expect(card.rows).toContainEqual(
      expect.objectContaining({
        referenceCode: slit.code,
        move: "adjustment",
        quantity,
      }),
    );
  }
  await page.screenshot({
    path: testInfo.outputPath("film-split-reloaded.png"),
  });
  await sourceRow.click();
  const sourceMove = page
    .getByTestId("inventory-card-table")
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "-25", exact: true }) });
  await expect(sourceMove).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("film-split-ledger.png") });
  console.log(
    `Verified ${slit.code} after reload (m): source -25 / 75 remaining, 450 mm +50, 200 mm offcut +25.`,
  );
});

test("plain-film tab displays width/thickness/offcut and filters by Cuộn dư and multi-token search", async ({
  page,
}, testInfo) => {
  await resetFixture(page.request);
  await establishSession(page, DIRECTOR);

  const petOffcut300 = await createMaterial(page, {
    name: "Màng PET trong",
    group: "film",
    unit: "meter",
    widthMm: 300,
    thicknessMic: 12,
    isOffcut: true,
  });
  const petOffcut300Matte = await createMaterial(page, {
    name: "Màng PET mờ",
    group: "film",
    unit: "meter",
    widthMm: 300,
    thicknessMic: 20,
    isOffcut: true,
  });
  const petRegular300 = await createMaterial(page, {
    name: "Màng PET nguyên",
    group: "film",
    unit: "meter",
    widthMm: 300,
    thicknessMic: 12,
    isOffcut: false,
  });
  const peOffcut285 = await createMaterial(page, {
    name: "Màng PE sữa",
    group: "film",
    unit: "meter",
    widthMm: 285,
    thicknessMic: 60,
    isOffcut: true,
  });
  const petRegular620 = await createMaterial(page, {
    name: "Màng PET khổ lớn",
    group: "film",
    unit: "meter",
    widthMm: 620,
    thicknessMic: 12,
    isOffcut: false,
  });
  for (const [itemId, quantity] of [
    [petOffcut300, 120],
    [petOffcut300Matte, 85],
    [petRegular300, 450],
    [peOffcut285, 90],
    [petRegular620, 600],
  ] as const) {
    await seedStock(page, { itemId, warehouse: "van_phat", quantity });
  }

  await page.goto("/inventory?group=plain_film");
  await expect(page.getByTestId("inventory-tab-plain_film")).toHaveAttribute(
    "aria-selected",
    "true",
  );

  // Toolbar stays on one horizontal row on desktop.
  const toolbar = page.locator(".catalog-toolbar");
  const toolbarBox = await toolbar.boundingBox();
  expect(toolbarBox?.height ?? 999).toBeLessThanOrEqual(48);

  // Film width (mm), thickness (mic), and Cuộn dư badge render clearly on the wide table.
  await expect(page.getByTestId(`inventory-width-${petOffcut300}`)).toHaveText(
    "300mm",
  );
  await expect(
    page.getByTestId(`inventory-thickness-${petOffcut300}`),
  ).toHaveText("12mic");
  await expect(
    page.getByTestId(`inventory-offcut-pill-${petOffcut300}`),
  ).toHaveText("Cuộn dư");
  await expect(page.getByTestId(`inventory-width-${peOffcut285}`)).toHaveText(
    "285mm",
  );
  await expect(
    page.getByTestId(`inventory-thickness-${peOffcut285}`),
  ).toHaveText("60mic");

  // Multi-token search across material + width matches cleanly.
  const search = page.getByTestId("inventory-search");
  await search.fill("PET 300");
  await expect(page.getByTestId(`inventory-row-${petOffcut300}`)).toBeVisible();
  await expect(
    page.getByTestId(`inventory-row-${petOffcut300Matte}`),
  ).toBeVisible();
  await expect(
    page.getByTestId(`inventory-row-${petRegular300}`),
  ).toBeVisible();
  await expect(page.getByTestId(`inventory-row-${peOffcut285}`)).toHaveCount(0);
  await expect(page.getByTestId(`inventory-row-${petRegular620}`)).toHaveCount(
    0,
  );

  // Combining Cuộn dư toggle + PET 300 isolates offcut rolls cleanly.
  const offcutsOnly = page.getByTestId("inventory-offcuts-only");
  await offcutsOnly.click();
  await expect(offcutsOnly).toBeChecked();
  await expect(page.getByTestId(`inventory-row-${petOffcut300}`)).toBeVisible();
  await expect(
    page.getByTestId(`inventory-row-${petOffcut300Matte}`),
  ).toBeVisible();
  await expect(page.getByTestId(`inventory-row-${petRegular300}`)).toHaveCount(
    0,
  );
  await page.screenshot({
    path: testInfo.outputPath("kho-mang-nvl-filtered.png"),
    fullPage: false,
  });

  // Thickness token and PE width search work too.
  await search.fill("12mic");
  await expect(page.getByTestId(`inventory-row-${petOffcut300}`)).toBeVisible();
  await expect(
    page.getByTestId(`inventory-row-${petOffcut300Matte}`),
  ).toHaveCount(0);

  await search.fill("PE 285");
  await expect(page.getByTestId(`inventory-row-${peOffcut285}`)).toBeVisible();
  await expect(page.getByTestId(`inventory-row-${petOffcut300}`)).toHaveCount(
    0,
  );
});

test(
  "I-access sales is refused on the inventory screen",
  { tag: ["@A3"] },
  async ({ page }) => {
    await resetFixture(page.request);
    await establishSession(page, SALES);
    await page.goto("/inventory");
    await expect(page.getByTestId("screen-refusal")).toBeVisible();
    await expect(page.getByTestId("screen-refusal-message")).toBeVisible();
    await expect(page.getByTestId("inventory-page")).toHaveCount(0);
  },
);
