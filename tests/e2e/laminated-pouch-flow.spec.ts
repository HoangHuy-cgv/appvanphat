import { establishSession, expect, resetFixture, test } from "./fixture.ts";

test("a quoted offset pouch reserves film and becomes ready for lamination", async ({
  page,
}) => {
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
  await (await purchase({ kind: "plain_film", quantity: 100 })).receive();

  await call("POST", `${orderPath}/confirm`, 200);
  await call("POST", `${orderPath}/route`, 200, { route: "in_house" });

  // The BOM reserves 10 m of the 100 m received for this sales line.
  expect(
    await call("POST", "/api/inventory/slit", 400, {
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
  const { order: workOrder } = await call<{ order: { id: string } }>(
    "POST",
    "/api/production/orders",
    201,
    { origin: "sales", salesOrderLineId: line.id },
  );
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
  await expect(printedTrack.getByLabel("Trạng thái")).toHaveValue("ordered");
  await expect(
    printedTrack.getByRole("link", { name: printed.code }),
  ).toBeVisible();
  await printed.receive();
  await openWorkOrder();
  await expect(printedTrack.getByLabel("Trạng thái")).toHaveValue("ready");
  await expect(bodyReady).toHaveCount(0);
  expect(await call("POST", `${workPath}/claim`, 400)).toMatchObject({
    error: "pouch_body_not_ready",
  });

  await slitTrack.getByTestId("material-prep-slit-link").click();
  await page.getByRole("tab", { name: "Màng NVL", exact: true }).click();
  await page.getByRole("button", { name: "Chia cuộn", exact: true }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByTestId("slit-source-select").selectOption(material.id);
  await drawer.getByTestId("slit-length-input").fill("25");
  await drawer.getByTestId("slit-target-width-input").fill("450");
  await drawer.getByTestId("slit-cut-count-input").fill("2");
  await expect(drawer.getByTestId("slit-keep-offcut-checkbox")).toBeChecked();
  const [split] = await Promise.all([
    page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/inventory/slit" &&
        response.request().method() === "POST",
    ),
    drawer.getByTestId("slit-submit-btn").click(),
  ]);
  expect(split.status(), await split.text()).toBe(201);
  const { slit } = (await split.json()) as {
    slit: { targetMaterial: { id: string }; offcutMaterial: { id: string } };
  };
  expect(slit).toMatchObject({
    sourceMaterialId: material.id,
    targetQuantityMeters: 50,
    offcutQuantityMeters: 25,
  });
  const targetRow = page.getByTestId(`inventory-row-${slit.targetMaterial.id}`);
  const offcutRow = page.getByTestId(`inventory-row-${slit.offcutMaterial.id}`);
  await expect(targetRow).toContainText("450mm");
  await expect(targetRow.getByRole("cell").nth(5)).toHaveText("50");
  await expect(offcutRow).toContainText("Cuộn dư 200mm");
  await expect(offcutRow.getByRole("cell").nth(5)).toHaveText("25");

  await openWorkOrder();
  await slitTrack.getByLabel("Ghi chú").fill("Đã chia màng khổ 450 mm");
  await slitTrack.getByLabel("Trạng thái").selectOption("ready");
  await slitTrack.getByRole("button", { name: "Lưu" }).click();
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
