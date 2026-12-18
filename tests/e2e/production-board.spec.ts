import path from "node:path";

import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const DIRECTOR = "0901000003";
const ACCOUNTANT = "0901000002";
const WORKSHOP = "0901000005";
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

async function newPage(page: Page, phone: string): Promise<Page> {
  await establishSession(page, phone);
  return page;
}

type StockRow = { id: string; warehouse: string; closingQuantity: number };

async function stockRows(page: Page): Promise<StockRow[]> {
  const answer = await api(
    page,
    "GET",
    "/api/inventory/stock-balance?period=all",
  );
  expect(answer.status).toBe(200);
  return (answer.rows ?? []) as StockRow[];
}

function closingOf(rows: StockRow[], itemId: string): number {
  const row = rows.find(
    (entry) => entry.id === itemId && entry.warehouse === "van_phat",
  );
  return row === undefined ? 0 : row.closingQuantity;
}

async function ensureScrapMaterial(page: Page, stamp: number): Promise<string> {
  const materialList = await api(page, "GET", "/api/catalog/materials");
  expect(materialList.status).toBe(200);
  const known = (
    materialList.materials as {
      id: string;
      code: string;
      group: string | null;
      kind: string | null;
      unit: string | null;
    }[]
  )
    .filter(
      (entry) =>
        entry.group === "scrap" &&
        entry.kind === "laminated_film" &&
        entry.unit === "kg",
    )
    .sort((left, right) => left.code.localeCompare(right.code))[0];
  if (known !== undefined) return known.id;
  const scrap = await api(page, "POST", "/api/catalog/materials", {
    name: `Màng ghép phế ${stamp}`,
    fullName: `Màng ghép phế ${stamp}`,
    group: "scrap",
    kind: "laminated_film",
    unit: "kg",
  });
  expect(scrap.status).toBe(201);
  return must(scrap.material as { id: string } | undefined, "scrap").id;
}

async function supplierWithFilm(page: Page, stamp: number, metres: number) {
  const supplier = await api(page, "POST", "/api/catalog/partners", {
    name: `NCC màng ${stamp}`,
    fullName: `NCC màng ${stamp}`,
    roles: ["supplier"],
    supplierKind: "material",
    supplierPaymentMode: "credit",
  });
  expect(supplier.status).toBe(201);
  const supplierId = must(
    supplier.partner as { id: string } | undefined,
    "supplier",
  ).id;
  const film = await api(page, "POST", "/api/catalog/materials", {
    name: `Màng PET ${stamp}`,
    fullName: `Màng PET ${stamp}`,
    group: "film",
    unit: "meter",
  });
  expect(film.status).toBe(201);
  const filmId = must(film.material as { id: string } | undefined, "film").id;
  const purchase = await api(page, "POST", "/api/purchase/orders", {
    origin: "stock",
    supplierId,
    lines: [
      {
        kind: "plain_film",
        materialId: filmId,
        quantity: metres,
        unitPrice: 50_000,
      },
    ],
  });
  expect(purchase.status).toBe(201);
  const purchaseId = must(
    purchase.order as { id: string } | undefined,
    "purchase",
  ).id;
  const purchaseDetail = await api(
    page,
    "GET",
    `/api/purchase/orders/${purchaseId}`,
  );
  expect(purchaseDetail.status).toBe(200);
  const purchaseLineId = must(
    (purchaseDetail.order as { lines: { id: string }[] }).lines[0]?.id,
    "purchase line",
  );
  const receipt = await api(
    page,
    "POST",
    `/api/purchase/orders/${purchaseId}/receipts`,
    {
      lines: [{ lineId: purchaseLineId, quantity: metres }],
    },
  );
  expect(receipt.status).toBe(201);
  return { supplierId, filmId };
}

async function approvedSalesOrder(
  page: Page,
  input: {
    customerId: string;
    productId: string;
    quantity: number;
    stamp: number;
  },
) {
  const created = await api(page, "POST", "/api/sales/orders", {
    customerId: input.customerId,
    orderType: "new_print",
    designFileKey: `design/stage-${input.stamp}.png`,
    lines: [
      { productId: input.productId, quantity: input.quantity, unitPrice: 5000 },
    ],
  });
  expect(created.status).toBe(201);
  const order = created.order as {
    id: string;
    code: string;
    amountToCollect: number;
  };
  const confirmed = await api(
    page,
    "POST",
    `/api/sales/orders/${order.id}/confirm`,
  );
  expect(confirmed.status).toBe(200);
  const routed = await api(
    page,
    "POST",
    `/api/sales/orders/${order.id}/route`,
    { route: "in_house" },
  );
  expect(routed.status).toBe(200);
  const detail = await api(page, "GET", `/api/sales/orders/${order.id}`);
  expect(detail.status).toBe(200);
  const lineId = must(
    (detail.order as { lines: { id: string }[] }).lines[0]?.id,
    "sales line",
  );
  return { ...order, lineId };
}

async function approvedRollOrder(
  page: Page,
  input: {
    customerId: string;
    productId: string;
    quantity: number;
    stamp: number;
  },
) {
  const created = await api(page, "POST", "/api/sales/orders", {
    customerId: input.customerId,
    orderType: "new_print",
    designFileKey: `design/roll-${input.stamp}.png`,
    lines: [
      { productId: input.productId, quantity: input.quantity, unitPrice: 5000 },
    ],
  });
  expect(created.status).toBe(201);
  const order = created.order as {
    id: string;
    code: string;
    amountToCollect: number;
  };
  const confirmed = await api(
    page,
    "POST",
    `/api/sales/orders/${order.id}/confirm`,
  );
  expect(confirmed.status).toBe(200);
  const detail = await api(page, "GET", `/api/sales/orders/${order.id}`);
  expect(detail.status).toBe(200);
  const lineId = must(
    (detail.order as { lines: { id: string }[] }).lines[0]?.id,
    "sales line",
  );
  return { ...order, lineId };
}

async function newWorkOrder(
  page: Page,
  lineId: string,
): Promise<{ id: string; code: string }> {
  const created = await api(page, "POST", "/api/production/orders", {
    origin: "sales",
    salesOrderLineId: lineId,
  });
  expect(created.status).toBe(201);
  return created.order as { id: string; code: string };
}

async function openCard(page: Page, id: string): Promise<void> {
  await page.getByTestId(`production-card-${id}`).click();
  await expect(page.locator(".drawer-panel")).toBeVisible();
}

async function closeDrawer(page: Page): Promise<void> {
  await page.locator(".drawer-header__close").click();
  await expect(page.locator(".drawer-panel")).toHaveCount(0);
}

async function columnCard(page: Page, column: string, id: string) {
  return page
    .getByTestId(`production-column-${column}`)
    .getByTestId(`production-card-${id}`);
}

async function approveCard(page: Page, orderId: string): Promise<void> {
  const [approved] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/production/orders/${orderId}/approve`) &&
        response.request().method() === "POST",
    ),
    page.getByTestId(`production-card-approve-${orderId}`).click(),
  ]);
  expect(approved.status()).toBe(200);
}

async function claimCard(page: Page, orderId: string): Promise<void> {
  const [claimed] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/production/orders/${orderId}/claim`) &&
        response.request().method() === "POST",
    ),
    page.getByTestId(`production-card-claim-${orderId}`).click(),
  ]);
  expect(claimed.status()).toBe(200);
}

async function openReport(page: Page, orderId: string): Promise<void> {
  await page.getByTestId(`production-card-report-${orderId}`).click();
  await expect(page.getByTestId("production-report-modal")).toBeVisible();
}

async function reportSave(
  page: Page,
  orderId: string,
  quantity: string,
): Promise<void> {
  await openReport(page, orderId);
  await page.getByTestId("production-report-qty").fill(quantity);
  await expect(page.getByTestId("production-report-qty")).toHaveValue(
    new Intl.NumberFormat("vi-VN").format(Number(quantity)),
  );
  await page.getByTestId("production-report-save").click();
  await expect(page.getByTestId("production-report-modal")).toHaveCount(0);
}

async function reportComplete(
  page: Page,
  orderId: string,
  quantity: string,
  kg: string,
  kind = "laminated_film",
): Promise<void> {
  await openReport(page, orderId);
  await page.getByTestId("production-report-qty").fill(quantity);
  await page.getByTestId("production-report-scrap").fill(kg);
  await page.getByTestId("production-report-scrap-kind").selectOption(kind);
  await page.getByTestId("production-report-complete").click();
  await expect(page.getByTestId("production-report-modal")).toHaveCount(0);
}

async function pauseCard(
  page: Page,
  orderId: string,
  reason: string,
): Promise<void> {
  await page.getByTestId(`production-card-pause-${orderId}`).click();
  await expect(page.getByTestId("production-pause-modal")).toBeVisible();
  await page.getByTestId("production-pause-reason").fill(reason);
  await page.getByTestId("production-pause-confirm").click();
  await expect(page.getByTestId("production-pause-modal")).toHaveCount(0);
}

async function prepareAndFinishLaminate(
  page: Page,
  orderId: string,
): Promise<void> {
  for (const track of ["printedFilm", "plainFilmSlitting", "bottomFilm"]) {
    expect(
      (
        await api(
          page,
          "PATCH",
          `/api/production/orders/${orderId}/material-prep/${track}`,
          { status: "ready" },
        )
      ).status,
    ).toBe(200);
  }
  expect(
    (
      await api(
        page,
        "POST",
        `/api/production/orders/${orderId}/stages/laminate/report`,
        {
          quantity: 100,
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: 0,
        },
      )
    ).status,
  ).toBe(200);
}

test(
  "the board runs a spouted order through draft, claim, report, pause, and the money gate",
  {
    tag: [
      "@M1",
      "@M3",
      "@M7",
      "@M11",
      "@M12",
      "@M13",
      "@S9",
      "@verify-flow-production",
    ],
  },
  async ({ page, request, browser }) => {
    test.setTimeout(300_000);
    await resetFixture(request);
    const stamp = Date.now();

    await newPage(page, DIRECTOR);
    const { filmId } = await supplierWithFilm(page, stamp, 6000);
    const scrapId = await ensureScrapMaterial(page, stamp);

    const postpaid = await api(page, "POST", "/api/catalog/partners", {
      name: `Khách trả sau ${stamp}`,
      fullName: `Khách trả sau ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "postpaid",
    });
    expect(postpaid.status).toBe(201);
    const customerId = must(
      postpaid.partner as { id: string } | undefined,
      "customer",
    ).id;

    const productName = `Túi vòi ${stamp}`;
    const product = await api(page, "POST", "/api/catalog/products", {
      name: productName,
      fullName: productName,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      pouchStyle: "stand_up_pouch",
      sealType: "none",
      closure: "spout",
      features: [],
      handleType: "none",
      lengthMm: "240",
      widthMm: "160",
      thicknessMic: "80",
      bottomGussetMm: "40",
      cutPitchMm: "100",
      sellingPrice: "5000",
      customerId,
    });
    expect(product.status).toBe(201);
    const productId = must(
      product.product as { id: string } | undefined,
      "product",
    ).id;
    const bom = await api(
      page,
      "POST",
      `/api/catalog/products/${productId}/bom`,
      {
        lines: [{ materialId: filmId, quantity: "1.2" }],
      },
    );
    expect(bom.status).toBe(200);

    const salesOrder = await approvedSalesOrder(page, {
      customerId,
      productId,
      quantity: 1000,
      stamp,
    });
    const workOrder = await newWorkOrder(page, salesOrder.lineId);

    await page.goto("/production");
    await expect(page.getByTestId("production-board")).toBeVisible();
    for (const column of ["draft", "laminate", "cut", "accessories"]) {
      await expect(
        page.getByTestId(`production-column-${column}`),
      ).toBeVisible();
    }
    await expect(page.getByTestId("production-column-blowing")).toHaveCount(0);
    await expect(page.getByTestId("production-column-done")).toHaveCount(0);
    await expect(await columnCard(page, "draft", workOrder.id)).toBeVisible();
    await expect(
      page.getByTestId(`production-card-code-${workOrder.id}`),
    ).toHaveText(workOrder.code);

    await approveCard(page, workOrder.id);
    await expect(
      await columnCard(page, "laminate", workOrder.id),
    ).toBeVisible();
    await prepareAndFinishLaminate(page, workOrder.id);
    await page.reload();
    await expect(await columnCard(page, "cut", workOrder.id)).toBeVisible();
    await expect(await columnCard(page, "draft", workOrder.id)).toHaveCount(0);
    await expect(
      page.getByTestId(`production-card-output-${workOrder.id}`),
    ).toContainText("0");
    await expect(
      page.getByTestId(`production-card-claim-${workOrder.id}`),
    ).toBeVisible();

    await test.step("the accountant claims, reports, pauses, and resumes on behalf of workers, and cannot create, approve, close, prioritize, or correct", async () => {
      const accountantContext = await browser.newContext();
      const accountantPage = await accountantContext.newPage();
      await newPage(accountantPage, ACCOUNTANT);
      await accountantPage.goto("/production");
      await expect(
        accountantPage.getByTestId("production-board"),
      ).toBeVisible();
      await expect(
        accountantPage.getByTestId("production-create-open"),
      ).toHaveCount(0);
      await expect(
        accountantPage.getByTestId(`production-card-claim-${workOrder.id}`),
      ).toBeVisible();
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/claim`,
          )
        ).status,
      ).toBe(200);
      await accountantPage.reload();
      await expect(
        accountantPage.getByTestId(`production-card-pause-${workOrder.id}`),
      ).toBeVisible();
      await reportSave(accountantPage, workOrder.id, "5");
      await openCard(accountantPage, workOrder.id);
      await expect(
        accountantPage.getByTestId(`production-stage-cut`),
      ).toContainText("5");
      await closeDrawer(accountantPage);
      await expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/pause`,
            { reason: "Cho tho nghi trua" },
          )
        ).status,
      ).toBe(200);
      await accountantPage.reload();
      await expect(
        accountantPage.getByTestId(`production-card-claim-${workOrder.id}`),
      ).toHaveText("Tiếp tục");
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/resume`,
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/claim`,
          )
        ).status,
      ).toBe(200);
      await accountantPage.reload();
      await openReport(accountantPage, workOrder.id);
      await expect(
        accountantPage.getByTestId("production-report-complete"),
      ).toBeVisible();
      await accountantPage.getByTestId("production-report-cancel").click();
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/approve`,
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/close`,
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/priority`,
            { priority: true },
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/stages/cut/correct`,
            { quantity: 5 },
          )
        ).status,
      ).toBe(403);
      expect(
        (
          await api(
            accountantPage,
            "POST",
            `/api/production/orders/${workOrder.id}/pause`,
            { reason: "Ban giao ca" },
          )
        ).status,
      ).toBe(200);
      await accountantContext.close();
    });

    await page.reload();
    await claimCard(page, workOrder.id);
    await expect(
      page.getByTestId(`production-card-${workOrder.id}`),
    ).toHaveClass(/is-active/);
    await reportSave(page, workOrder.id, "895");
    await expect(
      page.getByTestId(`production-card-output-${workOrder.id}`),
    ).toContainText("900");
    await openCard(page, workOrder.id);
    await expect(page.getByTestId("production-view-produced")).toHaveText(
      "900 cái",
    );
    await closeDrawer(page);

    await test.step("the priority tag covers the one card and the pause returns it to waiting", async () => {
      await openCard(page, workOrder.id);
      const [marked] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${workOrder.id}/priority`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId("production-priority").click(),
      ]);
      expect(marked.status()).toBe(200);
      await expect(page.getByTestId("production-history")).toContainText(
        "Ưu tiên",
      );
      await closeDrawer(page);
      await expect(
        page.getByTestId(`production-card-${workOrder.id}`),
      ).toHaveClass(/is-active/);

      await page.getByTestId("production-filter-priority").click();
      await expect(await columnCard(page, "cut", workOrder.id)).toBeVisible();
      await page.getByTestId("production-filter-all").click();

      await pauseCard(page, workOrder.id, "Hết màng");
      await expect(
        page.getByTestId(`production-card-${workOrder.id}`),
      ).not.toHaveClass(/is-active/);
      await expect(
        page.getByTestId(`production-card-${workOrder.id}`),
      ).toHaveClass(/is-flagged/);
      await expect(
        page.getByTestId(`production-card-${workOrder.id}`),
      ).toHaveAttribute("title", "Hết màng");
      await expect(
        page.getByTestId(`production-card-claim-${workOrder.id}`),
      ).toHaveText("Tiếp tục");

      await openCard(page, workOrder.id);
      await expect(page.getByTestId("production-paused-notice")).toContainText(
        "Hết màng",
      );
      const refused = await api(
        page,
        "POST",
        `/api/production/orders/${workOrder.id}/stages/cut/output`,
        {
          quantity: 10,
        },
      );
      expect(refused.status).toBe(400);
      expect(refused.error).toBe("order_paused");
      const [resumed] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${workOrder.id}/resume`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId("production-resume").click(),
      ]);
      expect(resumed.status()).toBe(200);
      await closeDrawer(page);
      await expect(await columnCard(page, "cut", workOrder.id)).toBeVisible();
      await claimCard(page, workOrder.id);
      await page.screenshot({
        path: path.join(test.info().outputDir, "stage-board.png"),
        fullPage: false,
      });
    });

    await test.step("the completion tick closes cut and the money gate locks accessories", async () => {
      await reportComplete(page, workOrder.id, "", "1.5");
      await expect(
        await columnCard(page, "accessories", workOrder.id),
      ).toBeVisible();
      await expect(await columnCard(page, "cut", workOrder.id)).toHaveCount(0);

      await expect(
        page.getByTestId(`production-card-locked-${workOrder.id}`),
      ).toBeVisible();
      await openCard(page, workOrder.id);
      await expect(
        page.getByTestId("production-settlement-notice"),
      ).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("production-before-payment.png"),
        animations: "disabled",
      });
      await closeDrawer(page);
      const refused = await api(
        page,
        "POST",
        `/api/production/orders/${workOrder.id}/stages/accessories/output`,
        {
          quantity: 900,
        },
      );
      expect(refused.status).toBe(400);
      expect(refused.error).toBe("gate2_receivable_unpaid");
      await expect(
        page.getByTestId(`production-card-report-${workOrder.id}`),
      ).toBeHidden();
      const detail = await api(
        page,
        "GET",
        `/api/sales/orders/${salesOrder.id}`,
      );
      expect(detail.status).toBe(200);
      expect(detail.order).toMatchObject({
        orderPaid: 0,
        orderReceivable: 5_400_000,
      });
      await page.screenshot({
        path: path.join(test.info().outputDir, "stage-settlement.png"),
        fullPage: false,
      });
    });

    await test.step("the collection unlocks the card and accessories reports below cut", async () => {
      const collected = await api(page, "POST", "/api/money/vouchers", {
        category: "customer_receipt",
        partnerId: customerId,
        account: "sacom",
        unit: "van_phat",
        amount: 5_400_000,
        note: `Thu đủ ${salesOrder.code}`,
        allocations: [
          {
            referenceType: "sales_order",
            referenceId: salesOrder.id,
            allocatedAmount: 5_400_000,
          },
        ],
      });
      expect(collected.status).toBe(201);
      const detail = await api(
        page,
        "GET",
        `/api/sales/orders/${salesOrder.id}`,
      );
      expect(detail.status).toBe(200);
      expect(detail.order).toMatchObject({
        orderPaid: 5_400_000,
        orderReceivable: 0,
      });
      await page.reload();
      await expect(
        await columnCard(page, "accessories", workOrder.id),
      ).toBeVisible();
      await expect(
        page.getByTestId(`production-card-locked-${workOrder.id}`),
      ).toHaveCount(0);
      await claimCard(page, workOrder.id);
      await openReport(page, workOrder.id);
      await expect(page.getByTestId("production-report-save")).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath("production-after-payment.png"),
        animations: "disabled",
      });
      await page.getByTestId("production-report-qty").fill("901");
      await page.getByTestId("production-report-save").click();
      await expect(page.getByTestId("production-report-error")).toContainText(
        "vượt quá",
      );
      await page.getByTestId("production-report-qty").fill("900");
      await page.getByTestId("production-report-save").click();
      await expect(page.getByTestId("production-report-modal")).toHaveCount(0);
      await expect(
        page.getByTestId(`production-card-output-${workOrder.id}`),
      ).toContainText("900");
    });

    await test.step("a supplementary issue lowers the film before close", async () => {
      await openCard(page, workOrder.id);
      const issuesBefore = await page
        .getByTestId("production-issues")
        .locator("tbody tr")
        .count();
      await page.getByTestId("production-issue-material").selectOption(filmId);
      await page.getByTestId("production-issue-qty").fill("100");
      const [issued] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${workOrder.id}/issues`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId("production-issue-submit").click(),
      ]);
      expect(issued.status()).toBe(201);
      expect(closingOf(await stockRows(page), filmId)).toBe(4700);
      await expect(
        page.getByTestId("production-issues").locator("tbody tr"),
      ).toHaveCount(issuesBefore + 1);

      await page.getByTestId("production-issue-material").selectOption(filmId);
      await page.getByTestId("production-issue-qty").fill("5000");
      const [shortIssue] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${workOrder.id}/issues`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId("production-issue-submit").click(),
      ]);
      expect(shortIssue.status()).toBe(400);
      expect(((await shortIssue.json()) as { error?: string }).error).toBe(
        "negative_stock",
      );
      await closeDrawer(page);
    });

    await test.step("accessories completes, closes, and returns the unused film", async () => {
      await reportComplete(page, workOrder.id, "", "0", "mono_film");
      await expect(page.getByTestId("production-view-pill")).toHaveText("Xong");
      await closeDrawer(page);
      await expect(await columnCard(page, "cut", workOrder.id)).toHaveCount(0);
      await expect(
        await columnCard(page, "accessories", workOrder.id),
      ).toHaveCount(0);

      const stock = await stockRows(page);
      expect(closingOf(stock, filmId)).toBe(4920);
      expect(closingOf(stock, productId)).toBe(900);
      expect(closingOf(stock, scrapId)).toBe(1.5);

      const detail = await api(
        page,
        "GET",
        `/api/sales/orders/${salesOrder.id}`,
      );
      const order = detail.order as {
        amountToCollect: number;
        orderPaid: number;
        orderReceivable: number;
      };
      expect(order.amountToCollect).toBe(4_860_000);
      expect(order.orderPaid).toBe(5_400_000);
      expect(order.orderReceivable).toBe(0);
    });

    // This confirmed order reserves the remaining film, so run it after issues and returns.
    await test.step("an approve that stock cannot cover refuses whole and leaves the order draft", async () => {
      const starved = await approvedSalesOrder(page, {
        customerId,
        productId,
        quantity: 5000,
        stamp: stamp + 1,
      });
      const blocked = await newWorkOrder(page, starved.lineId);
      const refused = await api(
        page,
        "POST",
        `/api/production/orders/${blocked.id}/approve`,
      );
      expect(refused.status).toBe(400);
      expect(refused.error).toBe("insufficient_raw_material");
      const left = await api(
        page,
        "GET",
        `/api/production/orders/${blocked.id}`,
      );
      expect((left.order as { state: string }).state).toBe("draft");
    });

    await page.context().close();
  },
);

test(
  "a done order corrects its cut total down and runs a rework on the same line",
  { tag: ["@M9"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    await newPage(page, DIRECTOR);
    const { filmId } = await supplierWithFilm(page, stamp, 3000);
    const scrapId = await ensureScrapMaterial(page, stamp);
    const scrapBefore = closingOf(await stockRows(page), scrapId);

    const customer = await api(page, "POST", "/api/catalog/partners", {
      name: `Khách lên bù ${stamp}`,
      fullName: `Khách lên bù ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "postpaid",
    });
    expect(customer.status).toBe(201);
    const customerId = must(
      customer.partner as { id: string } | undefined,
      "customer",
    ).id;

    const product = await api(page, "POST", "/api/catalog/products", {
      name: `Túi lên bù ${stamp}`,
      fullName: `Túi lên bù ${stamp}`,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      pouchStyle: "stand_up_pouch",
      sealType: "none",
      closure: "open",
      features: [],
      handleType: "none",
      lengthMm: "240",
      widthMm: "160",
      thicknessMic: "80",
      bottomGussetMm: "40",
      cutPitchMm: "100",
      sellingPrice: "5000",
      customerId,
    });
    expect(product.status).toBe(201);
    const productId = must(
      product.product as { id: string } | undefined,
      "product",
    ).id;
    const bom = await api(
      page,
      "POST",
      `/api/catalog/products/${productId}/bom`,
      {
        lines: [{ materialId: filmId, quantity: "1.2" }],
      },
    );
    expect(bom.status).toBe(200);

    const salesOrder = await approvedSalesOrder(page, {
      customerId,
      productId,
      quantity: 1000,
      stamp,
    });
    const workOrder = await newWorkOrder(page, salesOrder.lineId);
    expect(
      (
        await api(
          page,
          "POST",
          `/api/production/orders/${workOrder.id}/approve`,
        )
      ).status,
    ).toBe(200);
    await prepareAndFinishLaminate(page, workOrder.id);

    await page.goto("/production");
    await claimCard(page, workOrder.id);
    await reportSave(page, workOrder.id, "900");
    await reportComplete(page, workOrder.id, "", "0");
    await expect(page.getByTestId("production-view-pill")).toHaveText("Xong");

    await test.step("the done cut total corrects down and the stock follows", async () => {
      await page.getByTestId("production-correct-stage").selectOption("cut");
      await page.getByTestId("production-correct-output").fill("800");
      const [corrected] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(
                `/api/production/orders/${workOrder.id}/stages/cut/correct`,
              ) && response.request().method() === "POST",
        ),
        page.getByTestId("production-correct-submit").click(),
      ]);
      expect(corrected.status()).toBe(200);
      await expect(page.getByTestId("production-view-produced")).toHaveText(
        "800 cái",
      );
      expect(closingOf(await stockRows(page), productId)).toBe(800);
    });

    await test.step("the rework opens on the same line with its reason", async () => {
      await page.getByTestId("production-rework").click();
      await expect(page.getByTestId("production-prior")).toHaveText(
        /^\d{2}\/\d{2} · 1\.000 cái$/,
      );
      await expect(page.getByTestId("production-create-save")).toBeDisabled();
      await page.getByTestId("production-quantity").fill("100");
      await page.getByTestId("production-note").fill("Hàng lỗi màng, chạy bù");
      await expect(page.getByTestId("production-create-save")).toBeEnabled();
      const [created] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/production/orders" &&
            response.request().method() === "POST",
        ),
        page.getByTestId("production-create-save").click(),
      ]);
      expect(created.status()).toBe(201);
      const body = (await created.json()) as {
        order: {
          id: string;
          code: string;
          salesOrderLineId: string;
          reworkOfCode: string;
        };
      };
      expect(body.order.code).toMatch(/^SX-\d{4}-\d{3}$/);
      expect(body.order.salesOrderLineId).toBe(salesOrder.lineId);
      expect(body.order.reworkOfCode).toBe(workOrder.code);
      const reworkId = body.order.id;

      const [approved] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${reworkId}/approve`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId("production-approve").click(),
      ]);
      expect(approved.status()).toBe(200);
      await closeDrawer(page);
      await prepareAndFinishLaminate(page, reworkId);
      await page.reload();
      await claimCard(page, reworkId);
      await reportSave(page, reworkId, "100");
      await reportComplete(page, reworkId, "", "0");
      await expect(page.getByTestId("production-view-pill")).toHaveText("Xong");

      const prior = await api(
        page,
        "GET",
        `/api/production/orders/${workOrder.id}`,
      );
      const rework = await api(
        page,
        "GET",
        `/api/production/orders/${reworkId}`,
      );
      expect(
        (prior.order as { producedQuantity: number }).producedQuantity,
      ).toBe(800);
      expect(
        (rework.order as { producedQuantity: number }).producedQuantity,
      ).toBe(100);
      const stock = await stockRows(page);
      expect(closingOf(stock, productId)).toBe(900);
      expect(closingOf(stock, filmId)).toBe(1800);
      expect(closingOf(stock, scrapId) - scrapBefore).toBe(0);
    });

    await page.context().close();
  },
);

test(
  "a stock work order creates from the drawer and runs into stock with no sales order",
  { tag: ["@M2"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    await newPage(page, DIRECTOR);
    const { filmId } = await supplierWithFilm(page, stamp, 1000);
    const scrapId = await ensureScrapMaterial(page, stamp);
    const scrapBefore = closingOf(await stockRows(page), scrapId);

    const productName = `Túi NGCS kho ${stamp}`;
    const product = await api(page, "POST", "/api/catalog/products", {
      name: productName,
      fullName: productName,
      productGroup: "tui_ngcs",
      printType: "silk_screen",
      pouchStyle: "stand_up_pouch",
      sealType: "back_center",
      closure: "spout",
      features: [],
      handleType: "none",
      lengthMm: "240",
      widthMm: "160",
      thicknessMic: "60",
      bottomGussetMm: "40",
      sizeClass: "large",
      colour: "red",
      cutPitchMm: "100",
      sellingPrice: "9400",
    });
    expect(product.status).toBe(201);
    const productId = must(
      product.product as { id: string } | undefined,
      "product",
    ).id;
    const bom = await api(
      page,
      "POST",
      `/api/catalog/products/${productId}/bom`,
      {
        lines: [{ materialId: filmId, quantity: "1.2" }],
      },
    );
    expect(bom.status).toBe(200);

    await page.goto("/production");
    await page.getByTestId("production-create-open").click();
    await page.getByTestId("production-create-origin-stock").click();
    await page.getByTestId("production-product-select").selectOption(productId);
    await page.getByTestId("production-quantity").fill("100");
    const [created] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/production/orders" &&
          response.request().method() === "POST",
      ),
      page.getByTestId("production-create-save").click(),
    ]);
    expect(created.status()).toBe(201);
    const body = (await created.json()) as {
      order: {
        id: string;
        code: string;
        salesOrderCode: string | null;
        salesOrderLineId: string | null;
      };
    };
    const orderId = body.order.id;
    expect(body.order.code).toMatch(/^SX-\d{4}-\d{3}$/);
    expect(body.order.salesOrderCode).toBeNull();
    expect(body.order.salesOrderLineId).toBeNull();
    await expect(page.getByTestId("production-view-pill")).toHaveText("Nháp");
    await test.step("the draft drawer shows its action footer", async () => {
      await expect(page.locator(".drawer-panel .drawer-footer")).toBeVisible();
    });

    const [approved] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response
            .url()
            .endsWith(`/api/production/orders/${orderId}/approve`) &&
          response.request().method() === "POST",
      ),
      page.getByTestId("production-approve").click(),
    ]);
    expect(approved.status()).toBe(200);
    expect(closingOf(await stockRows(page), filmId)).toBe(880);
    await closeDrawer(page);

    await claimCard(page, orderId);
    await reportSave(page, orderId, "100");
    await reportComplete(page, orderId, "", "0.5");
    await expect(await columnCard(page, "accessories", orderId)).toBeVisible();
    await claimCard(page, orderId);
    await reportSave(page, orderId, "100");
    await reportComplete(page, orderId, "", "0", "mono_film");
    await expect(page.getByTestId("production-view-pill")).toHaveText("Xong");
    await test.step("the finished stock drawer ends at the panel bottom with no footer reserve", async () => {
      await expect(page.locator(".drawer-panel .drawer-footer")).toHaveCount(0);
      const state = await page.locator(".drawer-panel").evaluate((panel) => {
        const bodyEl = panel.querySelector(".drawer-view__body");
        if (bodyEl === null) throw new Error("the drawer has no body");
        const panelRect = panel.getBoundingClientRect();
        const bodyRect = bodyEl.getBoundingClientRect();
        return {
          viewportHeight: window.innerHeight,
          panelBottom: panelRect.bottom,
          bodyBottom: bodyRect.bottom,
        };
      });
      expect(
        Math.abs(state.panelBottom - state.viewportHeight),
      ).toBeLessThanOrEqual(1);
      expect(
        Math.abs(state.bodyBottom - state.panelBottom),
      ).toBeLessThanOrEqual(1);

      const viewport = page.viewportSize() ?? { width: 0, height: 0 };
      const artifactDir = process.env.DEVMODE_ARTIFACT_DIR;
      if (artifactDir !== undefined) {
        await page.screenshot({
          path: path.join(
            artifactDir,
            `devmode-production-drawer-finished-${viewport.width}x${viewport.height}.png`,
          ),
        });
      }
      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "devmode-production-drawer-finished.png",
        ),
      });
    });
    await closeDrawer(page);

    const stock = await stockRows(page);
    expect(closingOf(stock, productId)).toBe(100);
    expect(closingOf(stock, filmId)).toBe(880);
    expect(closingOf(stock, scrapId) - scrapBefore).toBe(0.5);
    await expect(await columnCard(page, "cut", orderId)).toHaveCount(0);

    await page.context().close();
  },
);

test(
  "workshop manager opens the board and sales is refused",
  { tag: ["@A3"] },
  async ({ browser, request }) => {
    await resetFixture(request);
    const workshop = await browser.newContext();
    const workshopPage = await workshop.newPage();
    await establishSession(workshopPage, WORKSHOP);
    await workshopPage.goto("/production");
    await expect(workshopPage.getByTestId("production-board")).toBeVisible();
    await expect(
      workshopPage.getByTestId("production-create-open"),
    ).toBeVisible();
    await workshop.close();

    const salesContext = await browser.newContext();
    const salesPage = await salesContext.newPage();
    await establishSession(salesPage, SALES);
    await salesPage.goto("/production");
    await expect(salesPage.getByTestId("screen-refusal")).toBeVisible();
    await salesContext.close();
  },
);

test(
  "an overrun bills the overrun and a credit order reports accessories with its receivable open",
  { tag: ["@S9", "@M13"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    await newPage(page, DIRECTOR);
    const { filmId } = await supplierWithFilm(page, stamp, 3000);

    const credit = await api(page, "POST", "/api/catalog/partners", {
      name: `Khách công nợ ${stamp}`,
      fullName: `Khách công nợ ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "credit",
    });
    expect(credit.status).toBe(201);
    const customerId = must(
      credit.partner as { id: string } | undefined,
      "customer",
    ).id;

    const product = await api(page, "POST", "/api/catalog/products", {
      name: `Túi chạy vượt ${stamp}`,
      fullName: `Túi chạy vượt ${stamp}`,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      pouchStyle: "stand_up_pouch",
      sealType: "none",
      closure: "spout",
      features: [],
      handleType: "none",
      lengthMm: "240",
      widthMm: "160",
      thicknessMic: "80",
      bottomGussetMm: "40",
      cutPitchMm: "100",
      sellingPrice: "5000",
      customerId,
    });
    expect(product.status).toBe(201);
    const productId = must(
      product.product as { id: string } | undefined,
      "product",
    ).id;
    const bom = await api(
      page,
      "POST",
      `/api/catalog/products/${productId}/bom`,
      {
        lines: [{ materialId: filmId, quantity: "1.2" }],
      },
    );
    expect(bom.status).toBe(200);

    const salesOrder = await approvedSalesOrder(page, {
      customerId,
      productId,
      quantity: 1000,
      stamp,
    });
    const workOrder = await newWorkOrder(page, salesOrder.lineId);
    expect(
      (
        await api(
          page,
          "POST",
          `/api/production/orders/${workOrder.id}/approve`,
        )
      ).status,
    ).toBe(200);
    await prepareAndFinishLaminate(page, workOrder.id);

    await page.goto("/production");
    await claimCard(page, workOrder.id);
    await reportSave(page, workOrder.id, "1050");
    await reportComplete(page, workOrder.id, "", "0");
    await claimCard(page, workOrder.id);
    await reportSave(page, workOrder.id, "1050");
    await reportComplete(page, workOrder.id, "", "0");

    const detail = await api(page, "GET", `/api/sales/orders/${salesOrder.id}`);
    const order = detail.order as {
      amountToCollect: number;
      orderReceivable: number;
    };
    expect(order.orderReceivable).toBe(5_670_000);
    expect(order.amountToCollect).toBe(5_670_000);

    await page.context().close();
  },
);

test(
  "a stock work order created in the drawer rereads its order and stock after reload",
  { tag: ["@M2"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    await newPage(page, DIRECTOR);
    const { filmId } = await supplierWithFilm(page, stamp, 1000);

    const product = await api(page, "POST", "/api/catalog/products", {
      name: `Túi NGCS tồn kho ${stamp}`,
      fullName: `Túi NGCS tồn kho ${stamp}`,
      productGroup: "tui_ngcs",
      printType: "silk_screen",
      pouchStyle: "stand_up_pouch",
      sealType: "back_center",
      closure: "spout",
      features: [],
      handleType: "none",
      lengthMm: "240",
      widthMm: "160",
      thicknessMic: "60",
      bottomGussetMm: "40",
      sizeClass: "large",
      colour: "red",
      cutPitchMm: "100",
      sellingPrice: "9400",
    });
    expect(product.status).toBe(201);
    const productId = must(
      product.product as { id: string } | undefined,
      "product",
    ).id;
    const bom = await api(
      page,
      "POST",
      `/api/catalog/products/${productId}/bom`,
      {
        lines: [{ materialId: filmId, quantity: "1.2" }],
      },
    );
    expect(bom.status).toBe(200);

    await page.goto("/production");
    await page.getByTestId("production-create-open").click();
    await page.getByTestId("production-create-origin-stock").click();
    await page.getByTestId("production-product-select").selectOption(productId);
    await page.getByTestId("production-quantity").fill("100");
    const [created] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/production/orders" &&
          response.request().method() === "POST",
      ),
      page.getByTestId("production-create-save").click(),
    ]);
    expect(created.status()).toBe(201);
    const createdBody = (await created.json()) as {
      order: { id: string; code: string };
    };
    const orderId = createdBody.order.id;
    const orderCode = createdBody.order.code;
    expect(orderCode).toMatch(/^SX-\d{4}-\d{3}$/);
    await expect(page.getByTestId("production-view-pill")).toHaveText("Nháp");

    const [approved] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response
            .url()
            .endsWith(`/api/production/orders/${orderId}/approve`) &&
          response.request().method() === "POST",
      ),
      page.getByTestId("production-approve").click(),
    ]);
    expect(approved.status()).toBe(200);
    expect(closingOf(await stockRows(page), filmId)).toBe(880);
    await closeDrawer(page);

    await page.reload();
    await expect(page.getByTestId("production-board")).toBeVisible();
    await expect(await columnCard(page, "cut", orderId)).toBeVisible();
    await expect(
      page.getByTestId(`production-card-code-${orderId}`),
    ).toHaveText(orderCode);
    await openCard(page, orderId);
    await expect(page.getByTestId("production-view-pill")).toHaveText(
      "Sẵn sàng",
    );
    await closeDrawer(page);

    const reread = await api(page, "GET", `/api/production/orders/${orderId}`);
    expect((reread.order as { state: string }).state).toBe("ready");
    expect(closingOf(await stockRows(page), filmId)).toBe(880);

    await claimCard(page, orderId);
    await reportSave(page, orderId, "100");
    await reportComplete(page, orderId, "", "0");
    await claimCard(page, orderId);
    await reportSave(page, orderId, "100");
    await reportComplete(page, orderId, "", "0", "mono_film");
    await expect(page.getByTestId("production-view-pill")).toHaveText("Xong");
    await closeDrawer(page);

    await page.reload();
    await expect(page.getByTestId("production-board")).toBeVisible();
    await expect(page.getByTestId(`production-card-${orderId}`)).toHaveCount(0);
    const stock = await stockRows(page);
    expect(closingOf(stock, productId)).toBe(100);
    expect(closingOf(stock, filmId)).toBe(880);

    await page.context().close();
  },
);

test("a roll order suggests its laminate target, lets the user edit it, and runs in metres", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  await resetFixture(request);
  const stamp = Date.now();

  await newPage(page, DIRECTOR);
  const { filmId } = await supplierWithFilm(page, stamp, 3000);

  const customer = await api(page, "POST", "/api/catalog/partners", {
    name: `Khách cuộn ${stamp}`,
    fullName: `Khách cuộn ${stamp}`,
    roles: ["customer"],
    customerPaymentMode: "credit",
  });
  expect(customer.status).toBe(201);
  const customerId = must(
    customer.partner as { id: string } | undefined,
    "customer",
  ).id;

  const product = await api(page, "POST", "/api/catalog/products", {
    name: `Cuộn màng ${stamp}`,
    fullName: `Cuộn màng ${stamp}`,
    productGroup: "laminated_roll",
    printType: "rotogravure",
    closure: "open",
    sealType: "none",
    features: [],
    handleType: "none",
    thicknessMic: "80",
    finishedWidthMm: "800",
    cutPitchMm: "100",
    sellingPrice: "5000",
    customerId,
  });
  expect(product.status).toBe(201);
  const productId = must(
    product.product as { id: string } | undefined,
    "product",
  ).id;
  const bom = await api(
    page,
    "POST",
    `/api/catalog/products/${productId}/bom`,
    {
      lines: [{ materialId: filmId, quantity: "1.2" }],
    },
  );
  expect(bom.status).toBe(200);

  const salesOrder = await approvedRollOrder(page, {
    customerId,
    productId,
    quantity: 1000,
    stamp,
  });

  await page.goto("/production");
  await page.getByTestId("production-create-open").click();
  await page
    .getByTestId("production-line-select")
    .selectOption(salesOrder.lineId);
  await expect(page.getByTestId("production-create-laminate")).toHaveValue(
    "100",
  );
  await page.getByTestId("production-create-laminate").fill("120");
  await page.getByTestId("production-quantity").fill("1000");
  const [created] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/production/orders" &&
        response.request().method() === "POST",
    ),
    page.getByTestId("production-create-save").click(),
  ]);
  expect(created.status()).toBe(201);
  const createdBody = (await created.json()) as {
    order: { id: string; code: string; laminateTarget: number };
  };
  const orderId = createdBody.order.id;
  expect(createdBody.order.laminateTarget).toBe(120);
  await expect(page.getByTestId("production-laminate-target")).toHaveValue(
    "120",
  );
  await closeDrawer(page);

  await approveCard(page, orderId);
  await expect(await columnCard(page, "laminate", orderId)).toBeVisible();
  await expect(
    page.getByTestId(`production-card-output-${orderId}`),
  ).toContainText("120");
  await claimCard(page, orderId);
  await reportSave(page, orderId, "50");
  await expect(
    page.getByTestId(`production-card-output-${orderId}`),
  ).toContainText("50");
  await reportComplete(page, orderId, "70", "0");
  await expect(page.getByTestId("production-view-pill")).toHaveText("Xong");
  await closeDrawer(page);

  const reread = await api(page, "GET", `/api/production/orders/${orderId}`);
  expect((reread.order as { producedQuantity: number }).producedQuantity).toBe(
    120,
  );
  const stock = await stockRows(page);
  expect(closingOf(stock, productId)).toBe(120);
  expect(closingOf(stock, filmId)).toBe(2856);

  await page.context().close();
});

test("offset pouch preparation tracks unlock the two readiness badges independently", async ({
  page,
  request,
}) => {
  await resetFixture(request);
  const stamp = Date.now();
  await newPage(page, DIRECTOR);
  const { filmId } = await supplierWithFilm(page, stamp, 100);
  const customer = await api(page, "POST", "/api/catalog/partners", {
    name: `Khách túi offset ${stamp}`,
    fullName: `Khách túi offset ${stamp}`,
    roles: ["customer"],
    customerPaymentMode: "postpaid",
  });
  expect(customer.status).toBe(201);
  const customerId = (customer.partner as { id: string }).id;
  const name = `Túi offset ${stamp}`;
  const product = await api(page, "POST", "/api/catalog/products", {
    name,
    fullName: name,
    productGroup: "laminated_pouch",
    printType: "offset",
    pouchStyle: "three_side_seal",
    sealType: "none",
    closure: "open",
    lengthMm: 240,
    widthMm: 160,
    thicknessMic: 80,
    sellingPrice: 5000,
    customerId,
  });
  expect(product.status).toBe(201);
  const productId = (product.product as { id: string }).id;
  expect(
    (
      await api(page, "POST", `/api/catalog/products/${productId}/bom`, {
        lines: [{ materialId: filmId, quantity: "0.1" }],
      })
    ).status,
  ).toBe(200);
  const sale = await approvedSalesOrder(page, {
    customerId,
    productId,
    quantity: 1000,
    stamp,
  });
  const order = await newWorkOrder(page, sale.lineId);
  const endpoint = `/api/production/orders/${order.id}`;
  const report = (stage: string, quantity: number) =>
    api(page, "POST", `${endpoint}/stages/${stage}/report`, {
      quantity,
      complete: true,
      scrapKind: "laminated_film",
      scrapQuantity: 0,
    });
  expect((await api(page, "POST", `${endpoint}/approve`)).status).toBe(200);
  expect(closingOf(await stockRows(page), filmId)).toBe(0);
  expect(await report("laminate", 10)).toMatchObject({
    status: 400,
    error: "pouch_body_not_ready",
  });
  await page.goto("/production");
  await expect(page.getByTestId("production-slit-open")).toBeVisible();
  await page.getByTestId("production-slit-open").click();
  const slitting = page.getByRole("dialog", { name: "Chia cuộn" });
  await expect(slitting.getByLabel("Lệnh SX")).toHaveValue("");
  await slitting.getByLabel("Lệnh SX").selectOption(order.id);
  await expect(slitting.getByLabel("Lệnh SX")).toHaveValue(order.id);
  await slitting.getByRole("button", { name: "Đóng", exact: true }).click();

  await openCard(page, order.id);
  const prep = page.getByTestId("material-prep");
  const bodyReady = prep.getByText("Đủ ghép thân");
  const cuttingReady = prep.getByText("Đủ cắt túi");
  await expect(bodyReady).toHaveCount(0);
  await expect(page.getByTestId("production-prep-block")).toContainText(
    "màng in",
  );
  await expect(cuttingReady).toHaveCount(0);

  for (const track of ["printedFilm", "plainFilmSlitting", "bottomFilm"]) {
    const form = page.getByTestId(`material-prep-${track}`);
    if (track === "printedFilm") {
      await expect(form.getByLabel("Khổ in (mm)")).toBeHidden();
      await form.locator("summary").click();
      await form.getByLabel("Khổ in (mm)").fill("620");
      await form.getByLabel("Ghi chú").fill("Mặt trước và sau");
    }
    await form.getByLabel("Trạng thái").selectOption("ready");
    const [saved] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().endsWith(`/material-prep/${track}`) &&
          res.request().method() === "PATCH",
      ),
      form.getByRole("button", { name: "Lưu" }).click(),
    ]);
    expect(saved.status()).toBe(200);
    if (track === "printedFilm") {
      expect(await report("laminate", 10)).toMatchObject({
        status: 400,
        error: "pouch_body_not_ready",
      });
    }
    if (track === "plainFilmSlitting") {
      expect(await report("cut", 10)).toMatchObject({
        status: 400,
        error: "pouch_lamination_not_done",
      });
      expect((await report("laminate", 10)).status).toBe(200);
      expect(await report("cut", 10)).toMatchObject({
        status: 400,
        error: "pouch_bottom_not_ready",
      });
      await expect(bodyReady).toBeVisible();
      await expect(cuttingReady).toHaveCount(0);
    }
  }

  await expect(cuttingReady).toBeVisible();
  await closeDrawer(page);
  await page.reload();
  await openCard(page, order.id);
  await expect(cuttingReady).toBeVisible();
  const printedTrack = page.getByTestId("material-prep-printedFilm");
  await printedTrack.locator("summary").click();
  await expect(printedTrack.getByLabel("Khổ in (mm)")).toHaveValue("620");
  expect((await report("cut", 10)).status).toBe(200);
});
