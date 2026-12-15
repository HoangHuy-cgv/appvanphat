import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  establishSession,
  expect,
  resetFixture,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
} from "./fixture.ts";

const ACCOUNTANT_PHONE = "0901000002";
const DIRECTOR_PHONE = "0901000003";
const SALES_PHONE = "0901000004";

async function signedSlip(
  browser: Browser,
  input: { customer: string; orderCode: string; quantity: string },
): Promise<Buffer> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setContent(
    '<body style="margin:0;background:#fff;color:#111;font-family:Arial,sans-serif">' +
      '<div style="width:640px;height:420px;box-sizing:border-box;padding:32px">' +
      '<h1 style="margin:0;font-size:24px">PHIẾU GIAO HÀNG</h1>' +
      `<p style="margin:4px 0 28px;font-size:14px;color:#444">Bao Bì Vạn Phát · ${input.orderCode}</p>` +
      '<table style="width:100%;border-collapse:collapse;font-size:14px">' +
      `<tr><td style="padding:6px 0;color:#666">Khách hàng</td><td style="padding:6px 0">${input.customer}</td></tr>` +
      '<tr><td style="padding:6px 0;color:#666">Sản phẩm</td><td style="padding:6px 0">Túi màng đơn</td></tr>' +
      `<tr><td style="padding:6px 0;color:#666">Số lượng</td><td style="padding:6px 0">${input.quantity}</td></tr>` +
      "</table>" +
      '<div style="display:flex;justify-content:space-between;margin-top:56px;font-size:13px">' +
      '<div>Người giao<svg width="150" height="48" viewBox="0 0 150 48"><path d="M6 32c16-18 24-18 32-4s18 14 30 0 22-14 34-2 18 8 42-10" fill="none" stroke="#1a3a6b" stroke-width="2"/></svg></div>' +
      '<div>Người nhận<svg width="150" height="48" viewBox="0 0 150 48"><path d="M8 34c20-20 28-6 40 0s20 6 30-6 22-10 34 2 20 6 28-4" fill="none" stroke="#1a3a6b" stroke-width="2"/></svg></div>' +
      "</div></div></body>",
  );
  const image = await page.screenshot({
    type: "png",
    clip: { x: 0, y: 0, width: 640, height: 420 },
  });
  await context.close();
  return image;
}

type Reply = Record<string, unknown> & { status: number; error?: string };

type OrderView = {
  id: string;
  code: string;
  lines: { id: string }[];
};

async function api(
  request: APIRequestContext,
  method: string,
  url: string,
  data?: unknown,
): Promise<Reply> {
  const response = await request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
  });
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status(), ...body };
}

function must<T>(value: T | null | undefined, label = "value"): T {
  if (value === null || value === undefined)
    throw new Error(`missing ${label}`);
  return value;
}

async function newPage(browser: Browser, phone: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await establishSession(page, phone);
  return page;
}

async function captureEvidence(page: Page, name: string): Promise<void> {
  const dir = test.info().outputDir;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
  const aria = await page.locator("body").ariaSnapshot();
  writeFileSync(
    path.join(dir, `${name}.json`),
    JSON.stringify({ name, url: page.url(), aria }, null, 2),
  );
}

test(
  "D1-PX delivery note draft, photo, confirm, and refusal",
  { tag: ["@D1"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const employees = await api(
      director.request,
      "GET",
      "/api/access/employees",
    );
    const sellerId = must(
      (employees.employees as { id: string; phone: string }[]).find(
        (entry) => entry.phone === SALES_PHONE,
      ),
    ).id;

    const creditCustomer = await api(
      director.request,
      "POST",
      "/api/catalog/partners",
      {
        name: `Công nợ ${stamp}`,
        fullName: `Công nợ ${stamp}`,
        brands: [`Công nợ ${stamp}`],
        roles: ["customer"],
        customerPaymentMode: "credit",
        salespersonId: sellerId,
      },
    );
    expect(creditCustomer.status).toBe(201);
    const creditCustomerId = must(
      creditCustomer.partner as { id: string } | undefined,
      "credit customer",
    ).id;

    const postpaidCustomer = await api(
      director.request,
      "POST",
      "/api/catalog/partners",
      {
        name: `Trả sau ${stamp}`,
        fullName: `Trả sau ${stamp}`,
        brands: [`Trả sau ${stamp}`],
        roles: ["customer"],
        customerPaymentMode: "postpaid",
        salespersonId: sellerId,
      },
    );
    expect(postpaidCustomer.status).toBe(201);
    const postpaidCustomerId = must(
      postpaidCustomer.partner as { id: string } | undefined,
      "postpaid customer",
    ).id;

    const productName = `Túi màng đơn ${stamp}`;
    const product = await api(
      director.request,
      "POST",
      "/api/catalog/products",
      {
        name: productName,
        fullName: productName,
        productGroup: "single_film_pouch",
        printType: "no_print",
        pouchStyle: "flat_open_bag",
        sealType: "back_center",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: "240",
        widthMm: "160",
        thicknessMic: "60",
        sellingPrice: "10000",
      },
    );
    expect(product.status).toBe(201);
    const productId = must(
      product.product as { id: string } | undefined,
      "product",
    ).id;

    const stock = await api(director.request, "POST", "/api/inventory/adjust", {
      itemId: productId,
      warehouse: "van_phat",
      actualQuantity: 1000,
      note: "Seed for the delivery spec",
    });
    expect(stock.status).toBe(201);

    const creditOrder = await api(
      director.request,
      "POST",
      "/api/sales/orders",
      {
        customerId: creditCustomerId,
        brand: `Công nợ ${stamp}`,
        lines: [{ productId, quantity: 600, unitPrice: 10000 }],
      },
    );
    expect(creditOrder.status).toBe(201);
    const credit = must(
      creditOrder.order as OrderView | undefined,
      "credit order",
    );
    const creditLineId = must(credit.lines[0], "credit line").id;
    expect(
      (
        await api(
          director.request,
          "POST",
          `/api/sales/orders/${credit.id}/confirm`,
        )
      ).status,
    ).toBe(200);

    const unpaidOrder = await api(
      director.request,
      "POST",
      "/api/sales/orders",
      {
        customerId: postpaidCustomerId,
        brand: `Trả sau ${stamp}`,
        lines: [{ productId, quantity: 200, unitPrice: 10000 }],
      },
    );
    expect(unpaidOrder.status).toBe(201);
    const unpaid = must(
      unpaidOrder.order as OrderView | undefined,
      "unpaid order",
    );
    expect(
      (
        await api(
          director.request,
          "POST",
          `/api/sales/orders/${unpaid.id}/confirm`,
        )
      ).status,
    ).toBe(200);

    await director.context().close();

    const slip = await signedSlip(browser, {
      customer: `Công nợ ${stamp}`,
      orderCode: credit.code,
      quantity: "600 kg",
    });
    const unpaidSlip = await signedSlip(browser, {
      customer: `Trả sau ${stamp}`,
      orderCode: unpaid.code,
      quantity: "200 kg",
    });
    const accountant = await newPage(browser, ACCOUNTANT_PHONE);
    await accountant.goto("/delivery");
    await expect(accountant.getByTestId("delivery-page")).toBeVisible();

    const candidate = accountant.getByTestId(`delivery-candidate-${credit.id}`);
    await expect(candidate).toBeVisible();
    await expect(candidate).toContainText(productName);
    await expect(candidate).toContainText("600");
    await expect(candidate).toContainText("Sẵn sàng giao");
    await candidate.click();

    await expect(accountant.getByTestId("delivery-draft-drawer")).toBeVisible();
    await expect(
      accountant.getByTestId(`delivery-line-qty-${creditLineId}`),
    ).toContainText("600");
    await accountant
      .getByTestId("delivery-photo-input")
      .setInputFiles({ name: "slip.png", mimeType: "image/png", buffer: slip });
    await expect(accountant.getByTestId("delivery-photo")).toBeVisible();

    const [createdResponse] = await Promise.all([
      accountant.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/inventory/deliveries" &&
          response.request().method() === "POST",
      ),
      accountant.getByTestId("delivery-confirm").click(),
    ]);
    expect(createdResponse.status()).toBe(201);
    const created = (
      (await createdResponse.json()) as {
        delivery: {
          id: string;
          code: string;
          state: string;
          photoKey: string;
        };
      }
    ).delivery;
    expect(created.code).toMatch(/^PX-\d{4}-\d{3}$/);
    expect(created.state).toBe("delivery_done");
    expect(created.photoKey).toMatch(/^delivery-photo-[0-9a-f-]{36}\.png$/);

    await expect(accountant.getByTestId("delivery-draft-drawer")).toHaveCount(
      0,
    );
    await expect(
      accountant.getByTestId(`delivery-candidate-${credit.id}`),
    ).toHaveCount(0);

    await accountant.getByTestId("delivery-tab-notes").click();
    const noteRow = accountant.getByTestId(`delivery-note-${created.id}`);
    await expect(noteRow).toBeVisible();
    await expect(noteRow).toContainText(created.code);
    await expect(noteRow).toContainText(credit.code);

    await accountant.getByTestId(`delivery-note-photo-${created.id}`).click();
    await expect(
      accountant.getByTestId("delivery-photo-lightbox"),
    ).toBeVisible();
    const lightboxPhoto = accountant
      .getByTestId("delivery-photo-lightbox")
      .locator("img");
    const photoSrc = must(
      await lightboxPhoto.getAttribute("src"),
      "lightbox photo src",
    );
    expect(photoSrc).toBe(
      `/api/inventory/photos/${encodeURIComponent(created.photoKey)}`,
    );
    const photoResponse = await accountant.request.get(photoSrc);
    expect(photoResponse.status()).toBe(200);
    expect(photoResponse.headers()["content-type"]).toContain("image/png");
    await captureEvidence(accountant, "d1-px-delivery-lightbox");
    await accountant.keyboard.press("Escape");
    await expect(accountant.getByTestId("delivery-photo-lightbox")).toHaveCount(
      0,
    );

    await accountant.reload();
    await expect(accountant.getByTestId("delivery-page")).toBeVisible();
    await accountant.getByTestId("delivery-tab-notes").click();
    const reopened = accountant.getByTestId(`delivery-note-${created.id}`);
    await expect(reopened).toBeVisible();
    await expect(reopened).toContainText(created.code);

    await captureEvidence(accountant, "d1-px-delivery-board");
    await accountant.getByTestId("delivery-tab-candidates").click();
    await expect(
      accountant.getByTestId(`delivery-candidate-${credit.id}`),
    ).toHaveCount(0);

    const card = await api(
      accountant.request,
      "GET",
      `/api/inventory/stock-card/${productId}?warehouse=van_phat`,
    );
    expect(card.status).toBe(200);
    const rows = card.rows as {
      move: string;
      quantity: number;
      runningBalance: number;
    }[];
    expect(rows[0]).toMatchObject({
      move: "delivery",
      quantity: -600,
      runningBalance: 400,
    });

    const unpaidLineId = must(unpaid.lines[0], "unpaid line").id;
    const unpaidCandidate = accountant.getByTestId(
      `delivery-candidate-${unpaid.id}`,
    );
    await expect(unpaidCandidate).toBeVisible();
    await expect(unpaidCandidate).toContainText("Chặn giao · Chưa thu đủ");
    await expect(
      accountant.getByTestId(`delivery-open-${unpaid.id}`),
    ).toHaveCount(0);
    await unpaidCandidate.click();
    await expect(accountant.getByTestId("delivery-draft-drawer")).toHaveCount(
      0,
    );

    const unpaidUpload = await accountant.request.post(
      "/api/inventory/uploads/delivery-photo",
      {
        headers: { "content-type": "image/png" },
        data: unpaidSlip,
      },
    );
    expect(unpaidUpload.status()).toBe(201);
    const unpaidPhotoKey = ((await unpaidUpload.json()) as { key: string }).key;
    const refused = await api(
      accountant.request,
      "POST",
      "/api/inventory/deliveries",
      {
        salesOrderId: unpaid.id,
        lines: [{ lineId: unpaidLineId, quantity: 200 }],
        photoKey: unpaidPhotoKey,
        confirm: true,
      },
    );
    expect(refused.status).toBe(400);
    expect(refused.error).toBe("delivery_unpaid");

    await captureEvidence(accountant, "d1-px-delivery-refusal");

    await accountant.context().close();
  },
);
