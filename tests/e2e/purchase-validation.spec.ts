import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const DIRECTOR = "0901000003";

type OptionsBody = {
  suppliers: { id: string; supplierKind: string | null }[];
  materials: { id: string }[];
};

async function rewriteOptions(
  page: Page,
  rewrite: (body: OptionsBody) => void,
): Promise<void> {
  await page.route("**/api/purchase/screen", async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as OptionsBody;
    rewrite(body);
    await route.fulfill({ response, json: body });
  });
}

test("PO drawer holds supplier_required when no material supplier exists", async ({
  page,
  request,
}) => {
  await resetFixture(request);
  await rewriteOptions(page, (body) => {
    body.suppliers = body.suppliers.filter(
      (supplier) => supplier.supplierKind !== "material",
    );
  });
  await establishSession(page, DIRECTOR);
  await page.goto("/purchase");
  await page.getByTestId("purchase-tab-stock").click();
  await page.getByTestId("stock-create-po-btn").click();
  await expect(page.locator(".drawer-panel")).toBeVisible();

  await page.getByTestId("po-create-submit-btn").click();
  await expect(page.locator(".drawer-panel").getByRole("alert")).toHaveText(
    "Vui lòng chọn nhà cung cấp",
  );
  const alert = page.locator(".drawer-panel").getByRole("alert");
  await expect(alert).toHaveClass("strip strip--danger");
  await alert.screenshot({
    path: test.info().outputPath("purchase-error.png"),
  });
  await expect(page.locator(".drawer-panel")).toBeVisible();

  await page.locator(".drawer-header__close").click();
  await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
  await expect(page.locator('tr[data-testid^="stock-order-row-"]')).toHaveCount(
    0,
  );
});

test("PO drawer holds purchase_lines_required when no material line exists", async ({
  page,
  request,
}) => {
  await resetFixture(request);
  await rewriteOptions(page, (body) => {
    body.materials = [];
  });
  await establishSession(page, DIRECTOR);
  const supplier = await page.request.post("/api/catalog/partners", {
    data: {
      name: "Nhà cung cấp kiểm tra dòng mua",
      fullName: "Nhà cung cấp kiểm tra dòng mua",
      roles: ["supplier"],
      supplierKind: "material",
      supplierPaymentMode: "credit",
    },
  });
  expect(supplier.status()).toBe(201);
  await page.goto("/purchase");
  await page.getByTestId("purchase-tab-stock").click();
  await page.getByTestId("stock-create-po-btn").click();
  await expect(page.locator(".drawer-panel")).toBeVisible();

  await page.getByTestId("po-create-submit-btn").click();
  await expect(page.locator(".drawer-panel").getByRole("alert")).toHaveText(
    "Đơn mua cần có ít nhất một dòng hàng",
  );
  await expect(page.locator(".drawer-panel")).toBeVisible();

  await page.locator(".drawer-header__close").click();
  await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
  await expect(page.locator('tr[data-testid^="stock-order-row-"]')).toHaveCount(
    0,
  );
});

test("work order drawer holds quantity_required when the quantity is empty", async ({
  page,
  request,
}) => {
  await resetFixture(request);
  await establishSession(page, DIRECTOR);
  await page.goto("/production");
  await page.getByTestId("production-create-open").click();
  await expect(page.getByTestId("production-quantity")).toBeVisible();

  await page.getByTestId("production-create-save").click();
  await expect(
    page.locator(".drawer-panel").getByTestId("production-alert"),
  ).toHaveText("Số lượng phải lớn hơn 0");
  await expect(page.getByTestId("production-quantity")).toBeVisible();

  const board = await page.request.get("/api/production/board");
  expect(board.status()).toBe(200);
  const body = (await board.json()) as {
    board?: { columns?: { waiting?: unknown[]; doing?: unknown[] }[] };
  };
  const columns = body.board?.columns ?? [];
  const cards = columns.flatMap((column) => [
    ...(column.waiting ?? []),
    ...(column.doing ?? []),
  ]);
  expect(cards).toHaveLength(0);
});

test("Purchase notes appear only when populated on desktop and mobile", async ({
  page,
  request,
}) => {
  await resetFixture(request);
  await establishSession(page, DIRECTOR);
  const supplier = await page.request.post("/api/catalog/partners", {
    data: {
      name: "NCC ghi chú",
      fullName: "NCC ghi chú",
      roles: ["supplier"],
      supplierKind: "material",
      supplierPaymentMode: "credit",
    },
  });
  expect(supplier.status()).toBe(201);
  const { partner } = (await supplier.json()) as { partner: { id: string } };
  const materialReply = await page.request.post("/api/catalog/materials", {
    data: {
      name: "Màng ghi chú",
      fullName: "Màng ghi chú",
      group: "film",
      unit: "meter",
    },
  });
  expect(materialReply.status()).toBe(201);
  const { material } = (await materialReply.json()) as {
    material: { id: string };
  };
  const note = "Giao ngoài giờ tại cổng phụ";
  const importLine =
    "Nhập Phase4 · DH-AR-EZ · Phát sinh T12 — cọc trước mở kỳ 01/12 đã thu 100.164.600";
  for (const [text, showNote] of [
    ["", false],
    [importLine, false],
    [`${importLine}\n${note}`, true],
  ] as const) {
    const reply = await page.request.post("/api/purchase/orders", {
      data: {
        origin: "stock",
        supplierId: partner.id,
        note: text,
        lines: [
          {
            kind: "plain_film",
            materialId: material.id,
            quantity: 10,
            unitPrice: 5000,
          },
        ],
      },
    });
    expect(reply.status()).toBe(201);
    const { order } = (await reply.json()) as { order: { id: string } };
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/purchase?tab=stock");
      await page.getByTestId(`stock-order-row-${order.id}`).click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      const row = page.getByTestId("po-note-strip");
      if (showNote) {
        await expect(row).toHaveText(`Ghi chú:${note}`);
        await row.screenshot({
          path: test.info().outputPath(`purchase-note-${width}.png`),
        });
      } else {
        await expect(row).toHaveCount(0);
      }
    }
  }
});
