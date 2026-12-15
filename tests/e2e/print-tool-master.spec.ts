import { PRINT_TOOL_LOCATIONS } from "../../src/modules/catalog/public.ts";
import {
  establishSession,
  expect,
  resetFixture,
  test,
  type APIRequestContext,
  type Page,
} from "./fixture.ts";

const DIRECTOR_PHONE = "0901000003";
const SALES_PHONE = "0901000004";

type Refusal = { status: number; error: string };

function postPrintTool(page: Page, body: unknown): Promise<Refusal> {
  return page.evaluate(async (payload) => {
    const response = await fetch("/api/catalog/print-tools", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = (await response.json()) as { error?: string };
    return { status: response.status, error: result.error ?? "" };
  }, body);
}

async function insertCarriedRow(
  request: APIRequestContext,
  row: { id: string; code: string; product: string; location: string },
): Promise<void> {
  const listing = await request.get("/cdn-cgi/local/explorer/api/d1/database");
  expect(listing.ok()).toBe(true);
  const body = (await listing.json()) as {
    result?: { name: string; uuid: string }[];
  };
  const database = body.result?.find((entry) => entry.name === "DB");
  expect(database?.uuid).toBeTruthy();
  const now = Date.now();
  const sql =
    "insert into print_tool (id, code, partner_id, product, location, created_at, updated_at) " +
    `values ('${row.id}', '${row.code}', null, '${row.product}', '${row.location}', ${now}, ${now})`;
  const response = await request.post(
    `/cdn-cgi/local/explorer/api/d1/database/${database?.uuid}/raw`,
    { data: { sql } },
  );
  expect(response.ok()).toBe(true);
  const inserted = (await response.json()) as {
    success?: boolean;
    result?: { success?: boolean }[];
  };
  expect(inserted.success).toBe(true);
  expect(inserted.result?.[0]?.success).toBe(true);
}

test(
  "print tool: four fields, the three refusals, an editable code, and a carried row with no customer",
  { tag: ["@C7"] },
  async ({ browser, request }) => {
    test.setTimeout(90_000);
    await resetFixture(request);

    const director = await browser.newContext();
    const page = await director.newPage();
    await establishSession(page, DIRECTOR_PHONE);
    await page.goto("/catalog");
    await page.getByTestId("catalog-tab-print-tool").click();
    await page.getByTestId("open-create-print-tool").click();
    await expect(page.getByTestId("create-print-tool")).toBeVisible();

    const locationValues = await page
      .getByTestId("create-print-tool-location")
      .locator("option")
      .evaluateAll((options) =>
        options
          .map((option) => (option as HTMLOptionElement).value)
          .filter((value) => value !== ""),
      );
    expect(locationValues).toEqual([...PRINT_TOOL_LOCATIONS]);
    const createForm = page.getByTestId("create-print-tool");
    for (const name of ["quantity", "unitPrice", "paid", "plate", "kind"]) {
      await expect(createForm.locator(`[name="${name}"]`)).toHaveCount(0);
    }
    for (const name of ["code", "product", "partnerId", "location"]) {
      await expect(createForm.locator(`[name="${name}"]`)).toHaveCount(1);
    }

    const customerName = `Khách trục C7 ${Date.now()}`;
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer-panel")).toHaveCount(0);
    await page.getByTestId("catalog-tab-partner").click();
    await page.getByTestId("open-create-partner").click();
    await page.locator("#create-partner-name").fill(customerName);
    await page.locator("#create-partner-full-name").fill(customerName);
    await page.getByTestId("create-partner-btn-customer").click();
    await page.getByTestId("create-partner-submit").click();
    await expect(page.getByTestId("action-strip")).toContainText(/DT-\d{5}/);

    const productName = `Túi cà phê 250g ${Date.now().toString().slice(-4)}`;
    const toolCode = `G${Date.now().toString().slice(-7)}`;
    await page.getByTestId("catalog-tab-print-tool").click();
    await page.getByTestId("open-create-print-tool").click();
    const customer = page
      .getByTestId("create-print-tool-customer")
      .locator("option", { hasText: customerName });
    await expect(customer).toHaveCount(1);
    const partnerId = await customer.getAttribute("value");
    await page.getByTestId("create-print-tool-code").fill(toolCode);
    await page.getByTestId("create-print-tool-product").fill(productName);
    await page
      .getByTestId("create-print-tool-customer")
      .selectOption(partnerId);
    await page
      .getByTestId("create-print-tool-location")
      .selectOption("vanphat");
    await page.getByTestId("create-print-tool-submit").click();
    await expect(page.getByTestId("action-strip")).toContainText(toolCode);

    const row = page.locator(
      `[data-testid="print-tool-row"][data-print-tool-code="${toolCode}"]`,
    );
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute("data-location", "vanphat");
    await expect(row.locator("td").nth(1)).toHaveText(productName);
    await expect(row.getByTestId("print-tool-customer")).toHaveText(
      customerName,
    );

    await row.click();
    await page.getByTestId("edit-print-tool").click();
    const editForm = page.getByTestId("edit-print-tool");
    await expect(page.getByTestId("save-print-tool")).toBeVisible();
    await expect(editForm.locator('[name="code"]')).toHaveValue(toolCode);
    await expect(editForm.locator('[name="product"]')).toHaveCount(1);
    await page
      .getByTestId("edit-print-tool-location")
      .selectOption("trang_tin");
    await page.getByTestId("save-print-tool").click();
    await expect(page.getByTestId("change-log-row").first()).toContainText(
      "Vị trí",
    );
    await expect(page.getByTestId("change-log-row").first()).toContainText(
      "Vạn Phát",
    );
    await expect(page.getByTestId("change-log-row").first()).toContainText(
      "Trang Tín",
    );
    const moved = page.locator(
      `[data-testid="print-tool-row"][data-print-tool-code="${toolCode}"]`,
    );
    await expect(moved).toHaveAttribute("data-location", "trang_tin");
    const toolId = await moved.getAttribute("data-print-tool-id");

    await page.getByLabel("Đóng").click();
    await expect(page.locator(".drawer-panel")).toHaveCount(0);

    const refusals = {
      noProduct: await postPrintTool(page, {
        code: `H${Date.now().toString().slice(-7)}`,
        partnerId,
        location: "vanphat",
      }),
      noCustomer: await postPrintTool(page, {
        code: `K${Date.now().toString().slice(-7)}`,
        product: "Túi thử",
        location: "vanphat",
      }),
      duplicateCode: await postPrintTool(page, {
        code: toolCode.toLowerCase(),
        product: productName,
        partnerId,
        location: "vanphat",
      }),
    };
    expect(refusals.noProduct).toEqual({
      status: 400,
      error: "invalid_print_tool_product",
    });
    expect(refusals.noCustomer).toEqual({
      status: 400,
      error: "invalid_print_tool_customer",
    });
    expect(refusals.duplicateCode).toEqual({
      status: 400,
      error: "duplicate_print_tool_code",
    });

    await moved.click();
    await page.getByTestId("edit-print-tool").click();
    await expect(page.getByTestId("save-print-tool")).toBeVisible();
    await page
      .locator('[data-testid="edit-print-tool"] [name="code"]')
      .fill("Z9999999");
    await page.getByTestId("save-print-tool").click();
    const codeLog = page.getByTestId("change-log-row").first();
    await expect(codeLog).toContainText("Mã trục");
    await expect(codeLog).toContainText("Z9999999");
    await expect(
      page.locator(
        '[data-testid="print-tool-row"][data-print-tool-code="Z9999999"]',
      ),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".drawer-panel")).toHaveCount(0);

    const stock = await page.evaluate(async (id) => {
      const response = await fetch("/api/catalog/print-tools/stock", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          document: "receipt",
          printToolId: id,
          location: "kien_tam",
        }),
      });
      return {
        status: response.status,
        body: (await response.json()) as { error?: string },
      };
    }, toolId);
    expect(stock.status).toBe(400);
    expect(stock.body.error).toBe("print_tool_not_stock");

    const carried = {
      id: `carried-${Date.now()}`,
      code: `C${Date.now().toString().slice(-7)}`,
      product: "Túi mì gói",
      location: "kien_tam",
    };
    await insertCarriedRow(request, carried);
    await page.reload();
    await page.getByTestId("catalog-tab-print-tool").click();
    const carriedRow = page.locator(
      `[data-testid="print-tool-row"][data-print-tool-code="${carried.code}"]`,
    );
    await expect(carriedRow).toBeVisible();
    await expect(carriedRow.getByTestId("print-tool-customer")).toHaveText("");

    const sales = await browser.newContext();
    const salesPage = await sales.newPage();
    await establishSession(salesPage, SALES_PHONE);
    const refused = await salesPage.evaluate(async () => {
      const response = await fetch("/api/catalog/print-tools", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          product: "Túi thử",
          partnerId: "missing",
          location: "vanphat",
        }),
      });
      return {
        status: response.status,
        body: (await response.json()) as { error?: string },
      };
    });
    expect(refused.status).toBe(403);
    expect(refused.body.error).toBe("no_permission");

    console.log(
      `refusals no_product ${refusals.noProduct.status} ${refusals.noProduct.error}, ` +
        `no_customer ${refusals.noCustomer.status} ${refusals.noCustomer.error}, ` +
        `duplicate ${refusals.duplicateCode.status} ${refusals.duplicateCode.error}`,
    );
    console.log(
      `print tool ${toolCode}: product ${productName}, location vanphat -> trang_tin, ` +
        `stock ${stock.status} ${stock.body.error}, sales ${refused.status} ${refused.body.error}`,
    );

    await sales.close();
    await director.close();
  },
);
