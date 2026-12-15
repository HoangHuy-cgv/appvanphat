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
const SALES_PHONE = "0901000004";

type ApiReply = {
  status: number;
  error?: string;
  employees?: { id: string; phone: string }[];
  partner?: { id: string };
  order?: { id: string; code: string };
  [key: string]: unknown;
};

function must<T>(value: T | undefined, label = "value"): T {
  if (value === undefined) throw new Error(`missing ${label}`);
  return value;
}

async function newPage(browser: Browser, phone: string): Promise<Page> {
  const context = await browser.newContext({ acceptDownloads: true });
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
  "proof: polished order PDF layout with per-product image appendix",
  { tag: ["@P1"] },
  async ({ browser, request }) => {
    test.setTimeout(300_000);
    await resetFixture(request);
    await assertNonEmptyState(request, DIRECTOR_PHONE);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const badResponses: string[] = [];
    director.on("pageerror", (error) => pageErrors.push(String(error)));
    director.on("console", (message) => {
      if (message.type() === "error") consoleErrors.push(message.text());
    });
    director.on("response", (response) => {
      if (response.status() >= 400)
        badResponses.push(`${response.status()} ${response.url()}`);
    });

    const sellerRow = await api(director, "GET", "/api/access/employees");
    expect(sellerRow.status).toBe(200);
    const sellerId = must(
      (sellerRow.employees as { id: string; phone: string }[]).find(
        (entry) => entry.phone === SALES_PHONE,
      ),
      "seller",
    ).id;

    const customer = await api(director, "POST", "/api/catalog/partners", {
      name: `In An Polish ${stamp}`,
      fullName: `In An Polish ${stamp}`,
      brands: [`In An Polish ${stamp}`],
      roles: ["customer"],
      customerPaymentMode: "postpaid",
      salespersonId: sellerId,
      taxCode: "0312345678",
      contactPhone: "0901234567",
      shippingAddress: `123 Xa Lo Ha Noi ${stamp}, TP.HCM`,
    });
    expect(customer.status).toBe(201);
    const customerId = must(customer.partner, "partner").id;

    const mat = await api(director, "POST", "/api/catalog/materials", {
      name: `Mang ghep polish ${stamp}`,
      fullName: `Mang ghep polish ${stamp}`,
      group: "film",
      unit: "kg",
    });
    expect(mat.status).toBe(201);
    const product = await api(director, "POST", "/api/catalog/products", {
      name: `Tui Mang Ghep Polish ${stamp}`,
      fullName: `Tui Mang Ghep Polish ${stamp}`,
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
    const bom = await api(
      director,
      "POST",
      `/api/catalog/products/${prodId}/bom`,
      {
        lines: [{ materialId: matId, quantity: "1", unit: "kg" }],
      },
    );
    expect(bom.status).toBe(200);

    const created = await api(director, "POST", "/api/sales/orders", {
      customerId,
      orderType: "new_print",
      cylinderQuantity: 2,
      cylinderUnitPrice: 2_000_000,
      lines: [
        {
          productId: prodId,
          quantity: 1000,
          unitPrice: 5000,
          designFileKey: "design/mau.png",
        },
        {
          productId: prodId,
          quantity: 500,
          unitPrice: 5000,
          designFileKey: "design/offset.png",
        },
      ],
    });
    expect(created.status).toBe(201);
    const orderId = must(created.order, "order").id;
    const confirmed = await api(
      director,
      "POST",
      `/api/sales/orders/${orderId}/confirm`,
    );
    expect(confirmed.status).toBe(200);
    const routed = await api(
      director,
      "POST",
      `/api/sales/orders/${orderId}/route`,
      {
        route: "in_house",
      },
    );
    expect(routed.status).toBe(200);

    await director.goto(`/sales?open=${orderId}`);
    await expect(director.getByTestId("drawer-print-preview")).toBeVisible();
    await director.getByTestId("drawer-print-preview").click();
    const modal = director.getByTestId("pdf-preview-modal");
    await expect(modal).toBeVisible();
    const pages = modal.getByTestId("pdf-preview-page");
    await expect(pages.first()).toBeVisible({ timeout: 60_000 });
    await expect(pages).toHaveCount(3, { timeout: 60_000 });

    const modalHtml = await modal.innerHTML();
    expect(modalHtml.match(/<image/g)?.length).toBeGreaterThanOrEqual(6);
    const p2Text = await pages.nth(1).innerText();
    expect(p2Text).toContain("PHỤ LỤC: HÌNH ẢNH SẢN PHẨM");
    const titleBox = await pages.nth(1).evaluate((root: Element) => {
      const overlays = Array.from(root.querySelectorAll(".tsel"));
      for (const overlay of overlays) {
        if (!(overlay.textContent ?? "").includes("PHỤ LỤC")) continue;
        let node: Element | null = overlay;
        let glyphGroup: Element | null = null;
        while (node !== null && node !== root) {
          if (
            node.tagName.toLowerCase() === "g" &&
            node.classList.contains("typst-text")
          ) {
            glyphGroup = node;
            break;
          }
          node = node.parentElement;
        }
        if (glyphGroup === null) continue;
        const glyphs = glyphGroup.getBoundingClientRect();
        const frame = root.querySelector("svg")?.getBoundingClientRect();
        if (!frame) return null;
        return {
          x: glyphs.x,
          y: glyphs.y,
          width: glyphs.width,
          height: glyphs.height,
          frameX: frame.x,
          frameY: frame.y,
          frameWidth: frame.width,
          frameHeight: frame.height,
        };
      }
      return null;
    });
    expect(titleBox).not.toBeNull();
    expect(titleBox!.width).toBeGreaterThan(0);
    expect(titleBox!.height).toBeGreaterThan(0);
    expect(titleBox!.x).toBeGreaterThanOrEqual(titleBox!.frameX);
    expect(titleBox!.y).toBeGreaterThanOrEqual(titleBox!.frameY);
    expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(
      titleBox!.frameX + titleBox!.frameWidth,
    );
    expect(titleBox!.y + titleBox!.height).toBeLessThanOrEqual(
      titleBox!.frameY + titleBox!.frameHeight,
    );

    const dir = process.env.ARTIFACT_DIR;
    if (dir) {
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      await pages
        .nth(0)
        .screenshot({ path: path.join(dir, "order-polished-p1.png") });
      await pages
        .nth(1)
        .screenshot({ path: path.join(dir, "order-polished-appendix-p2.png") });
      const download = modal.getByTestId("pdf-preview-download");
      const downloadPromise = director.waitForEvent("download");
      await download.click();
      const file = await downloadPromise;
      await file.saveAs(path.join(dir, "order-polished.pdf"));
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(badResponses).toEqual([]);
  },
);
