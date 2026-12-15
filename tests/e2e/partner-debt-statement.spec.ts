import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import {
  assertNonEmptyState,
  establishSession,
  expect,
  resetFixture,
  test,
  type Browser,
  type Page,
} from "./fixture.ts";

const DIRECTOR_PHONE = "0901000003";
const ACCOUNTANT_PHONE = "0901000002";
const SALES_PHONE = "0901000004";

type ApiReply = {
  status: number;
  error?: string;
  partner?: { id: string; code: string };
  order?: { id: string; code: string };
  [key: string]: unknown;
};

function must<T>(value: T | undefined, label = "value"): T {
  if (value === undefined) throw new Error(`missing ${label}`);
  return value;
}

async function newPage(browser: Browser, phone: string): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    window.print = () => {};
  });
  const page = await context.newPage();
  await establishSession(page, phone);
  return page;
}

function api(
  page: Page,
  method: string,
  url: string,
  body?: unknown,
): Promise<ApiReply> {
  return page.evaluate(
    async ({ requestMethod, requestUrl, requestBody }) => {
      const response = await fetch(requestUrl, {
        method: requestMethod,
        headers: { "content-type": "application/json" },
        body: requestBody === undefined ? null : JSON.stringify(requestBody),
      });
      const answer = (await response.json().catch(() => ({}))) as Record<
        string,
        unknown
      >;
      return { status: response.status, ...answer };
    },
    { requestMethod: method, requestUrl: url, requestBody: body },
  );
}

test(
  "partner debt statement prints from money receivable with installments and unallocated note",
  { tag: ["@P1"] },
  async ({ browser, request }) => {
    test.setTimeout(600_000);
    await resetFixture(request);
    await assertNonEmptyState(request, DIRECTOR_PHONE);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerRow = await api(director, "GET", "/api/access/employees");
    expect(sellerRow.status).toBe(200);

    const customer = await api(director, "POST", "/api/catalog/partners", {
      name: `Doi Soat ${stamp}`,
      fullName: `Doi Soat ${stamp}`,
      brands: [`Doi Soat ${stamp}`],
      roles: ["customer"],
      customerPaymentMode: "postpaid",
      taxCode: "0312345678",
      contactPhone: "0901234567",
      shippingAddress: `123 Doi Soat ${stamp}, TP.HCM`,
    });
    expect(customer.status).toBe(201);
    const customerId = must(customer.partner, "partner").id;

    const mat = await api(director, "POST", "/api/catalog/materials", {
      name: `Mang doi soat ${stamp}`,
      fullName: `Mang doi soat ${stamp}`,
      group: "film",
      unit: "kg",
    });
    expect(mat.status).toBe(201);
    const product = await api(director, "POST", "/api/catalog/products", {
      name: `Tui Doi Soat ${stamp}`,
      fullName: `Tui Doi Soat ${stamp}`,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      pouchStyle: "stand_up_pouch",
      sealType: "none",
      closure: "spout",
      features: [],
      handleType: "none",
      lengthMm: "220",
      widthMm: "150",
      thicknessMic: "80",
      bottomGussetMm: "40",
      sellingPrice: "5000",
      customerId,
    });
    expect(product.status).toBe(201);
    const matId = (mat as { material?: { id: string } }).material?.id;
    const prodId = (product as { product?: { id: string } }).product?.id;
    expect(matId).toBeTruthy();
    expect(prodId).toBeTruthy();
    const bom = await api(
      director,
      "POST",
      `/api/catalog/products/${prodId}/bom`,
      { lines: [{ materialId: matId, quantity: "1", unit: "kg" }] },
    );
    expect(bom.status).toBe(200);

    const first = await api(director, "POST", "/api/sales/orders", {
      customerId,
      orderType: "new_print",
      designFileKey: "design/mau.png",
      lines: [{ productId: prodId, quantity: 1000, unitPrice: 5000 }],
    });
    expect(first.status).toBe(201);
    const firstId = must(first.order, "order").id;
    expect(
      (await api(director, "POST", `/api/sales/orders/${firstId}/confirm`))
        .status,
    ).toBe(200);

    const second = await api(director, "POST", "/api/sales/orders", {
      customerId,
      orderType: "new_print",
      designFileKey: "design/mau.png",
      lines: [{ productId: prodId, quantity: 2000, unitPrice: 5000 }],
    });
    expect(second.status).toBe(201);
    const secondId = must(second.order, "order").id;
    expect(
      (await api(director, "POST", `/api/sales/orders/${secondId}/confirm`))
        .status,
    ).toBe(200);

    const receipt = await api(director, "POST", "/api/money/vouchers", {
      category: "customer_receipt",
      partnerId: customerId,
      account: "sacom",
      unit: "van_phat",
      amount: 2000000,
      allocations: [
        {
          referenceType: "sales_order",
          referenceId: firstId,
          allocatedAmount: 2000000,
        },
      ],
    });
    expect(receipt.status).toBe(201);

    const advance = await api(director, "POST", "/api/money/vouchers", {
      category: "customer_receipt",
      partnerId: customerId,
      account: "sacom",
      unit: "van_phat",
      amount: 1000000,
    });
    expect(advance.status).toBe(201);

    const statement = await api(
      director,
      "GET",
      `/api/money/partner-statement/${customerId}`,
    );
    expect(statement.status).toBe(200);
    const payload = statement.statement as {
      orders: { id: string }[];
      receivable: number;
      unallocatedTotal: number;
    };
    expect(payload.orders).toHaveLength(2);
    expect(payload.unallocatedTotal).toBe(1000000);

    const sales = await newPage(browser, SALES_PHONE);
    const denied = await api(
      sales,
      "GET",
      `/api/money/partner-statement/${customerId}`,
    );
    expect(denied.status).toBe(403);
    await sales.context().close();

    const accountant = await newPage(browser, ACCOUNTANT_PHONE);
    await accountant.goto("/money");
    await accountant.getByTestId("money-tab-receivable").click();
    await expect(
      accountant.getByTestId("money-receivable-partner"),
    ).toContainText(`Doi Soat ${stamp}`);

    const dir = process.env.ARTIFACT_DIR;
    if (dir) {
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      await accountant
        .getByTestId("money-receivable-table")
        .screenshot({ path: path.join(dir, "money-phai-thu-in-button.png") });
    }

    await accountant
      .getByTestId(`partner-statement-print-${customerId}`)
      .click();

    const modal = accountant.getByTestId("pdf-preview-modal");
    await expect(modal).toBeVisible();
    await expect(modal.locator(".pdf-preview-toolbar__title")).toContainText(
      "BIÊN BẢN ĐỐI CHIẾU CÔNG NỢ",
    );
    await expect(modal.locator(".pdf-preview-toolbar__meta")).toHaveText(
      /\.pdf · \d+ trang$/,
    );
    const firstPage = modal.getByTestId("pdf-preview-page").first();
    await expect(firstPage).toBeVisible({ timeout: 60_000 });
    await expect(firstPage).toHaveClass(/pdf-preview-page--a4-portrait/);
    const svgBox = await firstPage.locator("svg").first().boundingBox();
    expect(svgBox).not.toBeNull();
    expect(svgBox!.width).toBeGreaterThan(0);
    expect(svgBox!.height).toBeGreaterThan(0);

    if (dir) {
      await firstPage.screenshot({
        path: path.join(dir, "print-doi-soat-cong-no.png"),
      });
      const [download] = await Promise.all([
        accountant.waitForEvent("download"),
        modal.getByTestId("pdf-preview-download").click(),
      ]);
      await download.saveAs(path.join(dir, "doi-soat-cong-no-download.pdf"));
    }

    await accountant.keyboard.press("Escape");
    await expect(modal).toBeHidden();

    await accountant.context().close();
    await director.context().close();
  },
);
