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
