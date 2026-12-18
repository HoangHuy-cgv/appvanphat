import { establishSession, expect, resetFixture, test } from "./fixture.ts";

test("a quoted offset pouch reserves film and becomes ready for lamination", async ({
  page,
}, testInfo) => {
  await resetFixture(page.request);
  await establishSession(page, "0901000003");

  async function call<T>(
    method: string,
    path: string,
    status: number,
    data?: unknown,
  ): Promise<T> {
    const response = await page.request.fetch(path, { method, data });
    expect(
      response.status(),
      `${method} ${path}: ${await response.text()}`,
    ).toBe(status);
    return (await response.json()) as T;
  }

  const { partner: customer } = await call<{ partner: { id: string } }>(
    "POST",
    "/api/catalog/partners",
    201,
    {
      name: "Khách luồng túi offset",
      fullName: "Khách luồng túi offset",
      brands: ["Bình An"],
      roles: ["customer"],
      customerPaymentMode: "postpaid",
    },
  );
  const { partner: supplier } = await call<{ partner: { id: string } }>(
    "POST",
    "/api/catalog/partners",
    201,
    {
      name: "NCC luồng túi offset",
      fullName: "NCC luồng túi offset",
      roles: ["supplier"],
      supplierKind: "material",
      supplierPaymentMode: "credit",
    },
  );
  const { material } = await call<{ material: { id: string } }>(
    "POST",
    "/api/catalog/materials",
    201,
    {
      name: "Màng luồng túi offset 1100mm",
      fullName: "Màng luồng túi offset 1100mm",
      group: "film",
      unit: "meter",
      widthMm: 1100,
      thicknessMic: 123,
    },
  );

  type PurchaseLine = {
    kind: string;
    quantity: number;
    salesOrderLineId?: string;
  };
  async function purchase(line: PurchaseLine, salesOrderId?: string) {
    const { order } = await call<{ order: { id: string; code: string } }>(
      "POST",
      "/api/purchase/orders",
      201,
      {
        origin: salesOrderId ? "order" : "stock",
        supplierId: supplier.id,
        salesOrderId,
        lines: [{ ...line, materialId: material.id, unitPrice: 5000 }],
      },
    );
    const path = `/api/purchase/orders/${order.id}`;
    const detail = await call<{ order: { lines: [{ id: string }] } }>(
      "GET",
      path,
      200,
    );
    return {
      code: order.code,
      receive: () =>
        call("POST", `${path}/receipts`, 201, {
          lines: [
            { lineId: detail.order.lines[0].id, quantity: line.quantity },
          ],
        }),
    };
  }

  const { quotation } = await call<{
    quotation: { id: string; lines: [{ id: string }] };
  }>("POST", "/api/sales/quotations", 201, {
    customerId: customer.id,
    brand: "Bình An",
    productGroup: "laminated_pouch",
    printType: "offset",
    designFileKey: "design/flow-offset.png",
    lines: [
      {
        productName: "Túi luồng offset - Bình An",
        materialSpec: "PET / PE",
        quantity: 1000,
        pouchStyle: "three_side_seal",
        sealType: "none",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: 240,
        widthMm: 160,
        thicknessMic: 80,
      },
    ],
  });
  const quotePath = `/api/sales/quotations/${quotation.id}`;
  await call("POST", `${quotePath}/price`, 200, {
    lines: [{ lineId: quotation.lines[0].id, unitPrice: 5000, moq: 1000 }],
    plateFee: 0,
  });
  const { orderId } = await call<{ orderId: string }>(
    "POST",
    `${quotePath}/convert`,
    201,
    {},
  );
  const orderPath = `/api/sales/orders/${orderId}`;
  const { order } = await call<{
    order: { lines: [{ id: string; productId: string }] };
  }>("GET", orderPath, 200);
  const line = order.lines[0];
  await call("POST", `/api/catalog/products/${line.productId}/bom`, 200, {
    lines: [{ materialId: material.id, quantity: "0.01" }],
  });
  await page.goto("/production");
  await page.getByTestId("production-slit-open").click();
  const warning = page
    .getByRole("dialog", { name: "Chia cuộn" })
    .locator(".strip--warning");
  await expect(warning).toHaveText("Kho Vạn Phát hết cuộn nguồn phù hợp.");
  await expect(warning).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await warning.screenshot({
    path: test.info().outputPath("slit-warning.png"),
  });
  await page.getByRole("button", { name: "Đóng", exact: true }).click();

  await (await purchase({ kind: "plain_film", quantity: 100 })).receive();

  await call("POST", `${orderPath}/confirm`, 200);
  await call("POST", `${orderPath}/route`, 200, { route: "in_house" });

  // The BOM reserves 10 m of the 100 m received for this sales line.
  expect(
    await call("POST", "/api/production/slit", 400, {
      sourceMaterialId: material.id,
      lengthMeters: 91,
      targetWidthMm: 450,
      cutCount: 2,
    }),
  ).toMatchObject({ error: "negative_stock" });

  const printed = await purchase(
    { kind: "printed_film", quantity: 50, salesOrderLineId: line.id },
    orderId,
  );
  const { order: workOrder } = await call<{
    order: { id: string; code: string };
  }>("POST", "/api/production/orders", 201, {
    origin: "sales",
    salesOrderLineId: line.id,
  });
  const workPath = `/api/production/orders/${workOrder.id}`;
  await call("POST", `${workPath}/approve`, 200);
  const openWorkOrder = async () => {
    await page.goto("/production");
    await page.getByTestId(`production-card-${workOrder.id}`).click();
  };
  const prep = page.getByTestId("material-prep");
  const printedTrack = page.getByTestId("material-prep-printedFilm");
  const slitTrack = page.getByTestId("material-prep-plainFilmSlitting");
  const bodyReady = prep.getByText("Đủ ghép thân");
  await openWorkOrder();
  const printedStatus = printedTrack.getByLabel("Trạng thái");
  await expect(printedStatus).toHaveValue("ordered");
  expect((await printedStatus.boundingBox())?.width).toBeGreaterThan(105);
  await expect(printedTrack.getByLabel("Khổ in (mm)")).toBeHidden();
  const poLink = printedTrack.getByRole("link", { name: printed.code });
  await expect(poLink).toBeVisible();
  await expect(poLink).toHaveCSS("text-decoration-line", "none");
  await prep.screenshot({
    path: test.info().outputPath("1-material-prep-compact.png"),
  });
  await printedTrack.locator("summary").click();
  await expect(printedTrack.getByLabel("Khổ in (mm)")).toHaveClass(
    "inline-field__input",
  );
  await expect(
    printedTrack.locator("label > .inline-field__affix").first(),
  ).toHaveCSS("white-space", "nowrap");
  await prep.screenshot({
    path: test.info().outputPath("1b-material-prep-expanded.png"),
  });
  await expect(poLink).toBeVisible();
  await printed.receive();
  await openWorkOrder();
  await expect(printedTrack.getByLabel("Trạng thái")).toHaveValue("ready");
  await expect(bodyReady).toHaveCount(0);
  expect(await call("POST", `${workPath}/claim`, 400)).toMatchObject({
    error: "pouch_body_not_ready",
  });

  await call("PATCH", `${workPath}/material-prep/printedFilm`, 200, {
    status: "ready",
    widthMm: 450,
    purchaseOrderCode: printed.code,
  });
  await openWorkOrder();
  await slitTrack.getByTestId("material-prep-slit-open").click();
  await expect(page).toHaveURL(/\/production$/);
  const drawer = page.getByRole("dialog", { name: "Chia cuộn" });
  await expect(drawer).toContainText(`Lệnh ${workOrder.code}`);
  const slitSource = drawer.getByTestId("slit-source-select");
  await slitSource.selectOption(material.id);
  // Work-order approval has already issued the 10 m reserved by the BOM.
  await expect(slitSource.locator("option:checked")).toContainText("90 m");
  await drawer.getByTestId("slit-length-input").fill("25");
  await expect(drawer.getByTestId("slit-target-width-input")).toHaveValue(
    "450",
  );
  await drawer.getByTestId("slit-cut-count-input").fill("2");
  await drawer.getByLabel("Biên (mm)").fill("20");
  await drawer.getByLabel("Biên (kg)").fill("1.25");
  await expect(drawer.getByTestId("slit-keep-offcut-checkbox")).toBeChecked();
  const labels = drawer.locator(".inline-row__label");
  await expect(labels).toHaveText([
    "Cuộn nguồn",
    "Dài xả (m)",
    "Khổ cắt (mm)",
    "Số cuộn",
    "Biên (mm)",
    "Biên (kg)",
    "Dư 180mm",
    "Ghi chú",
  ]);
  const labelsThatDoNotFit = await labels.evaluateAll((elements) =>
    elements.flatMap((label) => {
      const range = label.ownerDocument.createRange();
      range.selectNodeContents(label);
      const lines = range.getClientRects();
      const firstLine = lines.item(0);
      return lines.length === 1 &&
        firstLine !== null &&
        firstLine.width <= label.getBoundingClientRect().width
        ? []
        : [label.textContent];
    }),
  );
  expect(labelsThatDoNotFit).toEqual([]);
  await drawer.screenshot({
    path: testInfo.outputPath("production-linked-slit.png"),
  });
  const [split] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/production/slit" &&
        response.request().method() === "POST",
    ),
    drawer.getByTestId("slit-submit-btn").click(),
  ]);
  expect(split.status(), await split.text()).toBe(201);
  const { slit } = (await split.json()) as {
    slit: {
      code: string;
      targetMaterial: { id: string };
      offcutMaterial: { id: string };
    };
  };
  expect(slit).toMatchObject({
    sourceMaterialId: material.id,
    targetQuantityMeters: 50,
    offcutQuantityMeters: 25,
    workOrderId: workOrder.id,
    workOrderCode: workOrder.code,
    trimWidthMm: 20,
    trimScrapKg: 1.25,
  });
  await expect(slitTrack.getByRole("status")).toContainText(slit.code);
  await expect(slitTrack.getByLabel("Ghi chú")).toHaveValue(
    `Đã chia cuộn ${slit.code}`,
  );
  await slitTrack.getByLabel("Trạng thái").selectOption("ready");
  await slitTrack.getByRole("button", { name: "Lưu" }).click();
  await expect(bodyReady).toBeVisible();
  await page.goto("/inventory?group=plain_film");
  await page.reload();
  const sourceRow = page.getByTestId(`inventory-row-${material.id}`);
  const targetRow = page.getByTestId(`inventory-row-${slit.targetMaterial.id}`);
  const offcutRow = page.getByTestId(`inventory-row-${slit.offcutMaterial.id}`);
  await expect(sourceRow.locator('td[data-label="Tồn cuối"]')).toHaveText("65");
  await expect(targetRow).toContainText("450mm");
  await expect(targetRow.locator('td[data-label="Tồn cuối"]')).toHaveText("50");
  await expect(offcutRow).toContainText("Cuộn dư 180mm");
  await expect(offcutRow.locator('td[data-label="Tồn cuối"]')).toHaveText("25");
  await expect(
    page.getByRole("button", { name: "Chia cuộn", exact: true }),
  ).toHaveCount(0);
  await page.screenshot({
    path: testInfo.outputPath("inventory-linked-slit-reloaded.png"),
  });
  const offcutFilter = page.getByRole("checkbox", { name: "Cuộn dư" });
  await offcutFilter.click();
  await expect(offcutFilter).toBeChecked();
  await expect(offcutRow).toBeVisible();
  await expect(sourceRow).toHaveCount(0);
  await expect(targetRow).toHaveCount(0);
  await offcutRow.click();
  const offcutMovement = page
    .getByTestId("inventory-card-row")
    .filter({ hasText: slit.code });
  await expect(offcutMovement).toContainText(workOrder.code);
  await expect(offcutMovement).toContainText("Biên 20mm · 1,25kg");
  await page.screenshot({
    path: testInfo.outputPath("inventory-linked-slit-ledger.png"),
  });
  await openWorkOrder();
  await expect(bodyReady).toBeVisible();
  expect(await call("POST", `${workPath}/claim`, 200)).toMatchObject({
    order: {
      currentStage: "laminate",
      stages: expect.arrayContaining([
        expect.objectContaining({ stage: "laminate", claimed: true }),
      ]),
    },
  });
});
