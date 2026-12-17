import { existsSync, mkdirSync, writeFileSync } from "node:fs";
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
const SALES_PHONE = "0901000004";
const OFFLINE_TEXT = "Mất kết nối. Cần có mạng để lưu.";

const DESIGN_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9AAAABJRU5ErkJggg==",
  "base64",
);

async function captureEvidence(page: Page, name: string): Promise<void> {
  const dir = test.info().outputDir;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await page.screenshot({
    path: path.join(dir, `${name}.png`),
    fullPage: false,
  });
  const aria = await page.locator("body").ariaSnapshot();
  writeFileSync(
    path.join(dir, `${name}.json`),
    JSON.stringify({ name, url: page.url(), aria }, null, 2),
  );
}

type ApiReply = {
  status: number;
  error?: string;
  employees?: { id: string; phone: string }[];
  partner?: { id: string };
  material?: { id: string };
  product?: { id: string };
  order?: { id: string; code: string };
  [key: string]: unknown;
};

function must<T>(value: T | undefined, label = "value"): T {
  if (value === undefined) throw new Error(`missing ${label}`);
  return value;
}

function api(
  page: Page,
  method: string,
  url: string,
  body?: unknown,
): Promise<ApiReply> {
  return page.evaluate(
    async ({ method: requestMethod, url: requestUrl, body: requestBody }) => {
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
    { method, url, body },
  );
}

async function newPage(browser: Browser, phone: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await establishSession(page, phone);
  return page;
}

async function salesIdOf(page: Page, phone: string): Promise<string> {
  const answer = await api(page, "GET", "/api/access/employees");
  expect(answer.status).toBe(200);
  const row = (answer.employees as { id: string; phone: string }[]).find(
    (entry) => entry.phone === phone,
  );
  expect(row).toBeTruthy();
  return row!.id;
}

async function seedPricedNgcs(
  director: Page,
  stamp: number,
  colour: string,
  name: string,
  price = "9400",
): Promise<string> {
  const mat = await api(director, "POST", "/api/catalog/materials", {
    name: `Màng gốc ${stamp} ${colour}`,
    fullName: `Màng gốc ${stamp} ${colour}`,
    group: "film",
  });
  expect(mat.status).toBe(201);
  const product = await api(director, "POST", "/api/catalog/products", {
    name: `${name} ${stamp}`,
    fullName: `${name} ${stamp}`,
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
    colour,
    sellingPrice: price,
  });
  expect(product.status).toBe(201);
  const productId = must(product.product, "product").id;
  const bom = await api(
    director,
    "POST",
    `/api/catalog/products/${productId}/bom`,
    {
      lines: [{ materialId: must(mat.material, "material").id, quantity: "1" }],
    },
  );
  expect(bom.status).toBe(200);
  return productId;
}

async function seedCustomer(
  director: Page,
  stamp: number,
  salespersonId: string,
  mode: "prepaid" | "postpaid" = "postpaid",
  label = "Offline",
): Promise<string> {
  const partner = await api(director, "POST", "/api/catalog/partners", {
    name: `${label} ${stamp}`,
    fullName: `${label} ${stamp}`,
    brands: [label],
    roles: ["customer"],
    customerPaymentMode: mode,
    salespersonId,
  });
  expect(partner.status).toBe(201);
  return must(partner.partner, "partner").id;
}

test(
  "offline graceful degradation: refused confirm keeps the drawer open with no committed pill",
  { tag: ["@OFFLINE"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await assertNonEmptyState(request, DIRECTOR_PHONE);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const ngcsId = await seedPricedNgcs(
      director,
      stamp,
      "red",
      "Túi NGCS đỏ offline",
    );
    const customerId = await seedCustomer(
      director,
      stamp,
      sellerId,
      "postpaid",
      "Offline",
    );
    await director.context().close();

    const sales = await newPage(browser, SALES_PHONE);
    let order: { id: string; code: string };
    await test.step("Sales creates a postpaid draft via UI (lands Sẵn sàng chốt)", async () => {
      await sales.goto("/sales?tab=pending");
      await sales.getByTestId("sales-create-open").click();
      await sales.getByTestId("sales-customer-select").selectOption(customerId);
      await sales.getByTestId("sales-group-tui_ngcs").click();
      await sales.getByTestId("sales-brand-input").fill("Offline");
      await sales.getByTestId("sales-product-picker").selectOption(ngcsId);
      await sales.getByTestId("sales-add-qty").fill("1000");
      await sales.getByTestId("sales-add-line").click();
      const [uploadRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/sales/uploads/design-file" &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("sales-design-upload").setInputFiles({
          name: "offline-proof.png",
          mimeType: "image/png",
          buffer: DESIGN_PNG,
        }),
      ]);
      expect(uploadRes.status()).toBe(201);
      await expect(sales.getByTestId("sales-design-preview")).toBeVisible();

      const [createRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/sales/orders" &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("sales-create-save").click(),
      ]);
      expect(createRes.status()).toBe(201);
      order = (
        (await createRes.json()) as { order: { id: string; code: string } }
      ).order;
      expect(order.code).toMatch(/^DH-\d{4}-\d{3}$/);
      await expect(sales.getByTestId("sales-view-pill")).toHaveText(
        "Sẵn sàng chốt",
      );
    });

    await test.step("A forged design file is refused and the drawer stays open with no commit", async () => {
      await expect(sales.getByTestId("sales-design-frame")).not.toContainText(
        "design-file-",
      );
      const chooserPromise = sales.waitForEvent("filechooser");
      await sales.getByTestId("sales-design-replace").click();
      const chooser = await chooserPromise;
      const forged = Buffer.from("this is not an image, only text", "utf8");
      await chooser.setFiles({
        name: "forged.png",
        mimeType: "image/png",
        buffer: forged,
      });
      await expect(sales.getByRole("alert")).toContainText(
        "File thiết kế không hợp lệ",
      );
      await expect(sales.getByTestId("sales-design-preview")).toBeVisible();
      await expect(sales.getByTestId("sales-view-pill")).toHaveText(
        "Sẵn sàng chốt",
      );
      await captureEvidence(sales, "offline-forged-refused");
    });

    await test.step("Offline confirm is refused with the documented text and no committed pill", async () => {
      await captureEvidence(sales, "offline-before-mutation");
      await sales.context().setOffline(true);
      await sales.getByTestId("sales-confirm").click();
      await expect(sales.getByTestId("sales-alert")).toContainText(
        OFFLINE_TEXT,
      );
      await expect(sales.getByTestId("sales-view-pill")).toHaveText(
        "Sẵn sàng chốt",
      );
      await expect(sales.getByTestId("sales-view-pill")).not.toHaveText(
        "Đã chốt",
      );
      await captureEvidence(sales, "offline-after-refused");
      await sales.context().setOffline(false);
    });

    await test.step("Reload re-reads storage and shows the unchanged draft", async () => {
      await sales.goto("/sales?tab=pending");
      await sales.reload();
      const row = sales.getByTestId(`sales-row-${order.code}`);
      await expect(row).toContainText(`Offline ${stamp}`);
      await expect(row).toContainText("Sẵn sàng chốt");
      await expect(row).not.toContainText("Đã chốt");
      await captureEvidence(sales, "offline-reload-unchanged");
    });

    await test.step("A fresh drawer load re-reads the unchanged draft", async () => {
      const fresh = await newPage(browser, SALES_PHONE);
      await fresh.goto(`/sales?open=${order.id}`);
      await expect(fresh.getByTestId("sales-view-pill")).toHaveText(
        "Sẵn sàng chốt",
      );
      await expect(fresh.getByTestId("sales-view-pill")).not.toHaveText(
        "Đã chốt",
      );
      await captureEvidence(fresh, "offline-drawer-reread");
      await fresh.context().close();
      await sales.context().close();
    });
  },
);
