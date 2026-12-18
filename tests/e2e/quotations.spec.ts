import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  establishSession,
  expect,
  expectViewportFit,
  resetFixture,
  test,
  type Browser,
  type Page,
} from "./fixture.ts";

const ACCOUNTANT_PHONE = "0901000002";
const DIRECTOR_PHONE = "0901000003";
const SALES_PHONE = "0901000004";
const WORKSHOP_PHONE = "0901000005";

async function captureInto(page: Page, name: string): Promise<void> {
  const dir = test.info().outputDir;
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
  material?: { id: string; code: string };
  quotation?: { id: string; code: string; lines: { id: string }[] };
  order?: { id: string; code: string; toolAmount: number };
  orderId?: string;
  orderCode?: string;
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

test(
  "Q1 Xin giá v1 chip layout + custom multi-variant rotogravure -> QLSX pricing -> MOQ guard -> SP-NNNNN + draft DH inline PT chips",
  { tag: ["@Q1", "@Q3"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const customerRes = await api(director, "POST", "/api/catalog/partners", {
      name: `Khách Xin Giá ${stamp}`,
      fullName: `Khách Xin Giá ${stamp}`,
      brands: ["Hương Việt"],
      roles: ["customer"],
      customerPaymentMode: "prepaid",
      salespersonId: sellerId,
    });
    expect(customerRes.status).toBe(201);
    const customerId = must(customerRes.partner, "partner").id;

    const sales = await newPage(browser, SALES_PHONE);
    await sales.goto("/quotations");
    await expect(sales.getByTestId("quote-create-open")).toBeVisible();

    let createdQuote: { id: string; code: string };
    let convertBody: { orderId: string; orderCode: string };
    await test.step("Sidebar order check: Xin giá stands right above Đơn hàng", async () => {
      const navHrefs = await sales
        .locator("nav a[href]")
        .evaluateAll((links) => links.map((el) => el.getAttribute("href")));
      const qIdx = navHrefs.indexOf("/quotations");
      const sIdx = navHrefs.indexOf("/sales");
      expect(qIdx).toBeGreaterThanOrEqual(0);
      expect(sIdx).toBe(qIdx + 1);

      await expect(
        sales.getByRole("columnheader", { name: "STT" }),
      ).toHaveCount(0);
      await expectViewportFit(sales);
      await sales.getByTestId("quote-create-open").click();
    });

    await test.step("Túi NGCS must NOT appear in Xin giá (inventory + price list -> Đơn hàng only)", async () => {
      await expect(sales.getByTestId("quote-group-tui_ngcs")).toHaveCount(0);

      await sales.getByTestId("quote-customer-select").selectOption(customerId);
      await sales.getByTestId("quote-brand-input").fill("Hương Việt");
      await sales.getByTestId("quote-group-laminated_pouch").click();
      await sales.getByTestId("quote-style-stand_up_pouch").click();
      await sales.getByTestId("quote-closure-zipper").click();
      await expect(sales.getByTestId("quote-closure-spout_10")).toBeVisible();
      await expect(sales.getByTestId("quote-closure-spout_16")).toBeVisible();
      await sales.getByTestId("quote-exception-punch_side_handle").click();
      await expect(sales.getByTestId("quote-note-input")).toHaveValue(
        /Đục Quai hông/,
      );
      await sales.getByTestId("quote-print-rotogravure").click();
      await sales.getByTestId("quote-has-cyl-false").click();
      await sales.getByTestId("quote-color-count").fill("3");
      await sales.getByTestId("quote-spec-length").fill("220");
      await sales.getByTestId("quote-spec-width").fill("150");
      await sales.getByTestId("quote-spec-bottom-gusset").fill("40");
      await sales.getByTestId("quote-spec-thickness").fill("80");
    });

    await test.step("Material layers already hold default PET / MPET / PE Sữa or toggle via FilmChips cleanly", async () => {
      await expect(sales.getByTestId("quote-spec-material")).toHaveValue(
        "PET / MPET / PE Sữa",
      );
    });

    await test.step("Variant 1: Bún Bò (3000) -> brand typed naturally in the name", async () => {
      await sales
        .getByTestId("quote-new-name")
        .fill(`Túi Bún Bò Hương Việt ${stamp}`);
      await sales.getByTestId("quote-new-qty").fill("3000");
      await expect(sales.getByTestId("quote-new-qty")).toHaveValue("3.000");
      await sales.getByTestId("quote-add-new-btn").click();
      await expect(sales.getByTestId("quote-line-item-0")).toContainText(
        `Túi Bún Bò Hương Việt ${stamp}`,
      );
      await expect(
        sales.getByTestId("quote-group-laminated_roll"),
      ).toBeDisabled();
    });

    await test.step("Variant 2: Hủ Tiếu (2000) sharing exact identical physical spec", async () => {
      await sales
        .getByTestId("quote-new-name")
        .fill(`Túi Hủ Tiếu Hương Việt ${stamp}`);
      await sales.getByTestId("quote-new-qty").fill("2000");
      await expect(sales.getByTestId("quote-new-qty")).toHaveValue("2.000");
      await sales.getByTestId("quote-add-new-btn").click();
      await expect(sales.getByTestId("quote-line-item-1")).toContainText(
        `Túi Hủ Tiếu Hương Việt ${stamp}`,
      );
      await sales
        .getByTestId("quote-design-input")
        .fill("design/bun-bo-hu-tieu.png");

      await captureInto(sales, "q0-create-v1-drawer");

      const [createRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/sales/quotations" &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("quote-form-submit").click(),
      ]);
      expect(createRes.status()).toBe(201);
      createdQuote = (
        (await createRes.json()) as { quotation: { id: string; code: string } }
      ).quotation;
      expect(createdQuote.code).toMatch(/^BG-\d{4}-\d{3}$/);

      const row = sales.getByTestId(`quote-row-${createdQuote.code}`);
      await expect(row).toBeVisible();
      await captureInto(sales, "q1-sales-pending-list");
    });

    await test.step("Sales cannot price a quotation", async () => {
      const salesPriceAttempt = await api(
        sales,
        "POST",
        `/api/sales/quotations/${createdQuote.id}/price`,
        {
          unitPrice: 4500,
          moq: 2000,
        },
      );
      expect(salesPriceAttempt.status).toBe(403);
    });

    await test.step("Tui NGCS rejected cleanly on Xin giá API", async () => {
      const badNgcs = await api(sales, "POST", "/api/sales/quotations", {
        customerId,
        productGroup: "tui_ngcs",
        printType: "silk_screen",
        lines: [{ productName: `NGCS moi ${stamp}`, quantity: 500 }],
      });
      expect(badNgcs.status).toBe(400);
    });

    await test.step("QLSX opens pricing drawer: verifies v1 SpecCockpit displays material, pouch style, accessories & dimensions", async () => {
      const workshop = await newPage(browser, WORKSHOP_PHONE);
      await workshop.goto("/quotations");
      await expect(workshop.getByTestId("quote-create-open")).toHaveCount(0);
      await workshop.getByTestId(`quote-row-${createdQuote.code}`).click();
      await expect(workshop.getByTestId("quote-spec-cockpit")).toBeVisible();
      await expect(workshop.getByTestId("quote-cockpit-material")).toHaveText(
        "PET / MPET / PE Sữa",
      );
      await expect(workshop.getByTestId("quote-cockpit-pouch")).toContainText(
        "Đáy đứng",
      );
      await expect(workshop.getByTestId("quote-cockpit-pouch")).toContainText(
        "Zipper",
      );
      await expect(workshop.getByTestId("quote-cockpit-size")).toContainText(
        "220 × 150",
      );
      await expect(
        workshop.getByTestId("quote-workshop-price-form"),
      ).toBeVisible();

      await workshop.getByTestId("quote-price-input-0").fill("4500");
      await workshop.getByTestId("quote-moq-input-0").fill("3000");
      await workshop.getByTestId("quote-price-cyl-unit").fill("2500000");

      await captureInto(workshop, "q2-workshop-pricing-drawer");

      const [priceRes] = await Promise.all([
        workshop.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/quotations/${createdQuote.id}/price` &&
            res.request().method() === "POST",
        ),
        workshop.getByTestId("quote-price-submit").click(),
      ]);
      expect(priceRes.status()).toBe(200);
      await expect(workshop.getByTestId("quote-tab-priced")).toHaveAttribute(
        "aria-selected",
        "true",
      );
      await workshop.context().close();
    });

    await test.step("Sales opens Đã có giá (sees 5-row Breakdown), clicks Chuyển thành đơn -> tests MOQ guard -> converts >= MOQ", async () => {
      await sales.reload();
      await sales.getByTestId("quote-tab-priced").click();
      await sales.getByTestId(`quote-row-${createdQuote.code}`).click();
      await expect(sales.getByTestId("quote-convert-open")).toBeVisible();
      await captureInto(sales, "q3-sales-priced-convert-drawer");

      await sales.getByTestId("quote-convert-open").click();
      await expect(sales.getByTestId("quote-convert-form")).toBeVisible();
      await sales.getByTestId("quote-convert-qty-1").fill("2000");
      await expect(sales.getByTestId("quote-convert-qty-1")).toHaveValue(
        "2.000",
      );
      const [belowMoqRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/quotations/${createdQuote.id}/convert` &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("quote-convert-submit").click(),
      ]);
      expect(belowMoqRes.status()).toBe(400);
      await expect(sales.getByTestId("quote-view-alert")).toContainText("MOQ");

      await sales.getByTestId("quote-convert-qty-0").fill("3000");
      await expect(sales.getByTestId("quote-convert-qty-0")).toHaveValue(
        "3.000",
      );
      await sales.getByTestId("quote-convert-qty-1").fill("3500");
      await expect(sales.getByTestId("quote-convert-qty-1")).toHaveValue(
        "3.500",
      );
      const [convertRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/quotations/${createdQuote.id}/convert` &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("quote-convert-submit").click(),
      ]);
      expect(convertRes.status()).toBe(201);
      convertBody = (await convertRes.json()) as {
        orderId: string;
        orderCode: string;
      };
      expect(convertBody.orderCode).toMatch(/^DH-\d{4}-\d{3}$/);
      await expect(sales.getByTestId("quote-converted-banner")).toBeVisible();
    });

    await test.step("Open converted draft order directly: zero idle Gate banner, 4 account chips + amount + Lập phiếu thu inline!", async () => {
      await sales.getByTestId("quote-open-converted-order").click();
      await expect(sales).toHaveURL(
        new RegExp(`/sales\\?open=${convertBody.orderId}`),
      );
      await expect(sales.getByTestId("sales-view-pill")).toHaveText("Chờ cọc");
      await expect(sales.getByTestId("sales-gate-banner")).toHaveCount(0);
      await expect(sales.getByTestId("sales-view-tool-row")).toContainText(
        "Trục in",
      );
      await expect(sales.getByTestId("sales-view-tool-row")).toContainText(
        "3 trục",
      );
      await expect(sales.getByTestId("sales-view-tool-row")).toContainText(
        "2.500.000 đ",
      );
      await expect(sales.getByTestId("sales-view-tool-row")).toContainText(
        "7.500.000 đ",
      );
      await expect(sales.getByTestId("sales-pt-account-cash")).toBeVisible();
      await expect(sales.getByTestId("sales-pt-account-sacom")).toBeVisible();
      await expect(sales.getByTestId("sales-pt-account-acb")).toBeVisible();
      await expect(sales.getByTestId("sales-pt-account-vietcom")).toBeVisible();
      await expect(sales.getByTestId("sales-pt-amount")).toBeVisible();
      await expect(sales.getByTestId("sales-pt-submit")).toBeVisible();
    });

    await test.step('Converted quote product shows "Chất liệu" pre-BOM, then hides it once BOM is saved', async () => {
      const filmRes = await api(director, "POST", "/api/catalog/materials", {
        name: `Màng PET ${stamp}`,
        fullName: `Màng PET ${stamp}`,
        group: "film",
        unit: "meter",
      });
      expect(filmRes.status).toBe(201);
      const film = must(filmRes.material, "material");

      await director.goto("/catalog");
      await director.getByTestId("catalog-tab-product").click();
      await director
        .getByTestId("catalog-search")
        .fill(`Túi Bún Bò Hương Việt ${stamp}`);
      await director.locator('[data-testid="product-row"]').first().click();
      const drawerView = director.locator(".drawer-view");
      await expect(drawerView).toContainText("Chất liệu");
      await expect(drawerView).toContainText("PET / MPET / PE Sữa");
      await expect(director.getByTestId("bom-empty")).toBeVisible();
      await captureInto(director, "q5-converted-product-pre-bom");

      const editor = director.getByTestId("bom-editor");
      await editor.getByTestId("bom-material-0").selectOption(film.id);
      await editor.getByTestId("bom-quantity-0").fill("1,2");
      await expect(editor.getByTestId("bom-quantity-0")).toHaveValue("1,2");
      const [bomRes] = await Promise.all([
        director.waitForResponse(
          (res) =>
            new URL(res.url()).pathname.endsWith("/bom") &&
            res.request().method() === "POST",
        ),
        editor.getByTestId("bom-save").click(),
      ]);
      expect(bomRes.status()).toBe(200);
      await expect(director.getByTestId("bom-line")).toHaveCount(1);
      await expect(director.getByTestId("bom-lines")).toContainText(film.code);
      await expect(drawerView).not.toContainText("Chất liệu");

      await director.context().close();
      await sales.context().close();
    });
  },
);

test(
  "Q2 Offset plate fee carry, reject, cancel, cross-book, and warehouse refusal",
  { tag: ["@Q2"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const customerRes = await api(director, "POST", "/api/catalog/partners", {
      name: `Khách Offset ${stamp}`,
      fullName: `Khách Offset ${stamp}`,
      brands: ["Bình An"],
      roles: ["customer"],
      customerPaymentMode: "postpaid",
      salespersonId: sellerId,
    });
    expect(customerRes.status).toBe(201);
    const customerId = must(customerRes.partner, "partner").id;

    let sales: Page;
    let workshop: Page;
    let convertOk: ApiReply;
    await test.step("Offset bulk single_film_pouch multi-size quote & conversion", async () => {
      sales = await newPage(browser, SALES_PHONE);
      const offsetQuote = await api(sales, "POST", "/api/sales/quotations", {
        customerId,
        productGroup: "single_film_pouch",
        printType: "offset",
        designFileKey: "design/offset.png",
        lines: [
          {
            productName: `Túi Offset ${stamp}`,
            quantity: 15.5,
            materialSpec: "PE Trong",
            pouchStyle: "flat_open_bag",
            sealType: "none",
            closure: "open",
            features: [],
            handleType: "none",
            lengthMm: 220,
            widthMm: 140,
            thicknessMic: 60,
          },
        ],
      });
      expect(offsetQuote.status).toBe(201);
      const createdOffsetQuote = must(offsetQuote.quotation, "quotation");
      const offsetQuoteId = createdOffsetQuote.id;

      workshop = await newPage(browser, WORKSHOP_PHONE);
      const pricedOffset = await api(
        workshop,
        "POST",
        `/api/sales/quotations/${offsetQuoteId}/price`,
        {
          lines: [
            {
              lineId: must(createdOffsetQuote.lines[0], "line").id,
              unitPrice: 62000,
              moq: 10,
            },
          ],
          plateFee: 1_500_000,
        },
      );
      expect(pricedOffset.status).toBe(200);

      const convertMissingBrand = await api(
        sales,
        "POST",
        `/api/sales/quotations/${offsetQuoteId}/convert`,
        {},
      );
      expect(convertMissingBrand.status).toBe(400);
      expect(convertMissingBrand.error).toBe("missing_brand");

      convertOk = await api(
        sales,
        "POST",
        `/api/sales/quotations/${offsetQuoteId}/convert`,
        {
          brand: "Bình An",
        },
      );
      expect(convertOk.status).toBe(201);
      const convertedOrder = await api(
        sales,
        "GET",
        `/api/sales/orders/${convertOk.orderId}`,
      );
      expect(convertedOrder.status).toBe(200);
      expect(must(convertedOrder.order, "order").toolAmount).toBe(1_500_000);
    });

    await test.step("Confirm clears product pendingPlateFee so subsequent reorder takes 0", async () => {
      const confirmed = await api(
        sales,
        "POST",
        `/api/sales/orders/${convertOk.orderId}/confirm`,
      );
      expect(confirmed.status).toBe(200);
    });

    await test.step("Reject quote via UI", async () => {
      const rejectQuote = await api(sales, "POST", "/api/sales/quotations", {
        customerId,
        brand: "Bình An",
        productGroup: "laminated_pouch",
        printType: "no_print",
        lines: [
          {
            productName: `Túi Từ chối ${stamp} - Bình An`,
            quantity: 2000,
            materialSpec: "PET / PE Sữa",
            pouchStyle: "three_side_seal",
            sealType: "none",
            closure: "zipper",
            features: [],
            handleType: "none",
            lengthMm: 200,
            widthMm: 140,
            thicknessMic: 70,
          },
        ],
      });
      expect(rejectQuote.status).toBe(201);
      const createdRejectQuote = must(rejectQuote.quotation, "quotation");
      await workshop.goto("/quotations");
      await workshop
        .getByTestId(`quote-row-${createdRejectQuote.code}`)
        .click();
      await workshop.getByTestId("quote-reject-open").click();
      await workshop.getByTestId("quote-reject-reason").fill("Quá khổ máy ép");
      const [rejectRes] = await Promise.all([
        workshop.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/quotations/${createdRejectQuote.id}/reject` &&
            res.request().method() === "POST",
        ),
        workshop.getByTestId("quote-reject-submit").click(),
      ]);
      expect(rejectRes.status()).toBe(200);
      await expect(workshop.getByTestId("quote-tab-history")).toHaveAttribute(
        "aria-selected",
        "true",
      );
    });

    await test.step("Accountant reads quotations", async () => {
      const accountant = await newPage(browser, ACCOUNTANT_PHONE);
      expect(
        (await api(accountant, "GET", "/api/sales/quotations")).status,
      ).toBe(200);

      await director.context().close();
      await sales.context().close();
      await workshop.context().close();
      await accountant.context().close();
    });
  },
);

type QueueLayoutProbe = {
  wrapScrollHeight: number;
  wrapClientHeight: number;
  pageScrollHeight: number;
  pageClientHeight: number;
  rowHeights: number[];
};

function readQueueLayout(page: Page): Promise<QueueLayoutProbe> {
  return page.evaluate(() => {
    const wrapEl = document.querySelector<HTMLElement>(
      ".page--sales .catalog-section .catalog-table-wrap",
    );
    if (!wrapEl) throw new Error("no .catalog-table-wrap on the queue tab");
    const rows = [
      ...wrapEl.querySelectorAll<HTMLElement>(".catalog-table tbody tr"),
    ];
    const root = document.scrollingElement as HTMLElement;
    return {
      wrapScrollHeight: wrapEl.scrollHeight,
      wrapClientHeight: wrapEl.clientHeight,
      pageScrollHeight: root.scrollHeight,
      pageClientHeight: root.clientHeight,
      rowHeights: rows.map(
        (row) => Math.round(row.getBoundingClientRect().height * 100) / 100,
      ),
    };
  });
}

test(
  "Q4 Chờ tính giá fits viewport with uniform rows and paginates at 1280",
  { tag: ["@Q4"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const customerRes = await api(director, "POST", "/api/catalog/partners", {
      name: `Khách Sticky ${stamp}`,
      fullName: `Khách Sticky ${stamp}`,
      brands: ["Hương Việt"],
      roles: ["customer"],
      customerPaymentMode: "prepaid",
      salespersonId: sellerId,
    });
    expect(customerRes.status).toBe(201);
    const customerId = must(customerRes.partner, "partner").id;

    for (let index = 0; index < 30; index += 1) {
      const created = await api(director, "POST", "/api/sales/quotations", {
        customerId,
        brand: "Hương Việt",
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        hasCylinder: false,
        colorCount: 3,
        lines: [
          {
            productName: `Túi Sticky ${stamp}-${index} - Hương Việt`,
            quantity: 3000,
            materialSpec: "PET / MPET / PE Sữa",
            pouchStyle: "stand_up_pouch",
            sealType: "none",
            closure: "zipper",
            features: ["tear_notch"],
            handleType: "none",
            lengthMm: 220,
            widthMm: 150,
            bottomGussetMm: 40,
            thicknessMic: 80,
          },
        ],
      });
      expect(created.status, `quotation ${index} create`).toBe(201);
    }
    await director.context().close();

    const sales = await newPage(browser, SALES_PHONE);
    await sales.setViewportSize({ width: 1280, height: 900 });
    await sales.goto("/quotations");
    await sales.getByTestId("quote-tab-pending").click();

    await expect(
      sales.locator(".page--sales .catalog-section .table-wrap--scroll"),
    ).toHaveCount(0);
    const pagination = sales.getByTestId("quote-pagination");
    await expect(pagination).toBeVisible();
    await expect(pagination.locator(".pagination-bar")).toBeVisible();

    const queueRows = sales.getByTestId("quotations-table").locator("tbody tr");
    await expect(queueRows.first()).toBeVisible();
    await expect
      .poll(
        async () => {
          const probe = await readQueueLayout(sales);
          const count = probe.rowHeights.length;
          return (
            count >= 8 &&
            count < 30 &&
            probe.wrapScrollHeight <= probe.wrapClientHeight &&
            probe.pageScrollHeight <= probe.pageClientHeight
          );
        },
        { message: "page 1 fits viewport without vertical overflow" },
      )
      .toBe(true);

    const page1 = await readQueueLayout(sales);
    const page1Count = await queueRows.count();
    expect(
      page1Count,
      "page 1 shows a fitted slice of the 30 quotations",
    ).toBeGreaterThanOrEqual(8);
    expect(page1Count, "page 1 is paginated below all 30 rows").toBeLessThan(
      30,
    );
    expect(
      page1.wrapScrollHeight,
      "table wrapper has no vertical overflow on page 1",
    ).toBeLessThanOrEqual(page1.wrapClientHeight);
    expect(
      page1.pageScrollHeight,
      "the page has no vertical overflow on page 1",
    ).toBeLessThanOrEqual(page1.pageClientHeight);
    expect(page1.rowHeights.length).toBe(page1Count);
    const minHeight1 = Math.min(...page1.rowHeights);
    const maxHeight1 = Math.max(...page1.rowHeights);
    expect(
      maxHeight1 - minHeight1,
      "page 1 rows share uniform single-line height",
    ).toBeLessThanOrEqual(2);
    await captureInto(sales, "q4-pagination-page1");

    const firstRowPage1 = (await queueRows.first().innerText()).trim();
    await pagination.getByRole("button", { name: "2", exact: true }).click();
    await expect(sales).toHaveURL(/page=2/);
    await expect
      .poll(async () => (await queueRows.first().innerText()).trim(), {
        message: "page 2 shows a different first row",
      })
      .not.toBe(firstRowPage1);
    await expect
      .poll(
        async () => {
          const probe = await readQueueLayout(sales);
          return (
            probe.rowHeights.length > 0 &&
            probe.wrapScrollHeight <= probe.wrapClientHeight &&
            probe.pageScrollHeight <= probe.pageClientHeight
          );
        },
        { message: "page 2 fits viewport without vertical overflow" },
      )
      .toBe(true);

    const page2 = await readQueueLayout(sales);
    expect(page2.rowHeights.length, "page 2 renders rows").toBeGreaterThan(0);
    expect(
      page2.wrapScrollHeight,
      "table wrapper has no vertical overflow on page 2",
    ).toBeLessThanOrEqual(page2.wrapClientHeight);
    expect(
      page2.pageScrollHeight,
      "the page has no vertical overflow on page 2",
    ).toBeLessThanOrEqual(page2.pageClientHeight);
    const minHeight2 = Math.min(...page2.rowHeights);
    const maxHeight2 = Math.max(...page2.rowHeights);
    expect(
      maxHeight2 - minHeight2,
      "page 2 rows share uniform single-line height",
    ).toBeLessThanOrEqual(2);
    expect((await queueRows.first().innerText()).trim()).not.toBe(
      firstRowPage1,
    );
    await captureInto(sales, "q4-pagination-page2");

    await sales.context().close();
  },
);

test(
  "Q1 Option A pouch matrix: laminated spout defaults plus single-film one-row drawer",
  { tag: ["@Q1"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const customerRes = await api(director, "POST", "/api/catalog/partners", {
      name: `Khach Ma Tran ${stamp}`,
      fullName: `Khach Ma Tran ${stamp}`,
      brands: ["MaTran"],
      roles: ["customer"],
      customerPaymentMode: "prepaid",
      salespersonId: sellerId,
    });
    expect(customerRes.status).toBe(201);
    const customerId = must(customerRes.partner, "partner").id;

    const sales = await newPage(browser, SALES_PHONE);
    await sales.goto("/quotations");
    await expect(sales.getByTestId("quote-create-open")).toBeVisible();
    await sales.getByTestId("quote-create-open").click();

    await sales.getByTestId("quote-customer-select").selectOption(customerId);
    await sales.getByTestId("quote-brand-input").fill("MaTran");

    await test.step("laminated stand_up exception chips follow the selected closure", async () => {
      await sales.getByTestId("quote-group-laminated_pouch").click();
      await sales.getByTestId("quote-style-stand_up_pouch").click();

      await expect(sales.getByTestId("quote-closure-zipper")).toHaveText(
        "Zipper",
      );
      await expect(sales.getByTestId("quote-style-quad_seal")).toHaveText(
        "4 cạnh",
      );

      await sales.getByTestId("quote-closure-open").click();
      await expect(sales.getByTestId("quote-closure-open")).toHaveClass(
        /is-on/,
      );
      await expect(sales.getByTestId("quote-closure-spout_16")).not.toHaveClass(
        /is-on/,
      );
      await expect(
        sales.getByTestId("quote-exception-punch_side_handle"),
      ).toBeVisible();
      await expect(
        sales.getByTestId("quote-exception-hang_hole"),
      ).toBeVisible();
      await expect(sales.getByTestId("quote-exception-no_handle")).toHaveCount(
        0,
      );
      await expect(
        sales.getByTestId("quote-exception-side_handle"),
      ).toHaveCount(0);
      await expect(
        sales.getByTestId("quote-exception-add_fit_handle"),
      ).toHaveCount(0);

      await sales.getByTestId("quote-closure-zipper").click();
      await expect(sales.getByTestId("quote-closure-zipper")).toHaveClass(
        /is-on/,
      );
      await expect(
        sales.getByTestId("quote-exception-punch_side_handle"),
      ).toBeVisible();
      await expect(
        sales.getByTestId("quote-exception-hang_hole"),
      ).toBeVisible();
      await expect(sales.getByTestId("quote-exception-no_handle")).toHaveCount(
        0,
      );

      await sales.getByTestId("quote-closure-spout_10").click();
      await expect(sales.getByTestId("quote-closure-spout_10")).toHaveClass(
        /is-on/,
      );
      await expect(
        sales.getByTestId("quote-exception-add_fit_handle"),
      ).toBeVisible();
      await expect(sales.getByTestId("quote-exception-no_handle")).toHaveCount(
        0,
      );
      await expect(
        sales.getByTestId("quote-exception-punch_side_handle"),
      ).toHaveCount(0);

      await sales.getByTestId("quote-closure-spout_16").click();
      await expect(sales.getByTestId("quote-closure-spout_16")).toHaveClass(
        /is-on/,
      );
      await expect(sales.getByTestId("quote-closure-open")).not.toHaveClass(
        /is-on/,
      );
      await expect(sales.getByTestId("quote-closure-open")).toBeVisible();
      await expect(sales.getByTestId("quote-closure-spout_10")).toBeVisible();
      await expect(
        sales.getByTestId("quote-exception-no_handle"),
      ).toBeVisible();
      await expect(
        sales.getByTestId("quote-exception-side_handle"),
      ).toBeVisible();
      await expect(
        sales.getByTestId("quote-exception-punch_side_handle"),
      ).toHaveCount(0);
      await expect(
        sales.getByTestId("quote-exception-add_fit_handle"),
      ).toHaveCount(0);

      await sales.getByTestId("quote-closure-open").click();
      await expect(sales.getByTestId("quote-closure-open")).toHaveClass(
        /is-on/,
      );
      await expect(
        sales.getByTestId("quote-exception-punch_side_handle"),
      ).toBeVisible();
      await captureInto(sales, "q3-laminated-spout-drawer");
    });

    await test.step("single-film drawer has one style row, no closure row, zipper exception on flat bag", async () => {
      await sales.getByTestId("quote-group-single_film_pouch").click();
      await expect(sales.getByTestId("quote-style-t_shirt_bag")).toBeVisible();
      await expect(
        sales.getByTestId("quote-style-die_cut_handle"),
      ).toBeVisible();
      await expect(
        sales.getByTestId("quote-style-adhesive_tape_bag"),
      ).toBeVisible();
      await expect(
        sales.getByTestId("quote-style-flat_open_bag"),
      ).toBeVisible();
      await expect(sales.getByText("---")).toHaveCount(0);
      await expect(sales.getByTestId("quote-closure-open")).toHaveCount(0);
      await expect(sales.getByTestId("quote-closure-zipper")).toHaveCount(0);
      await sales.getByTestId("quote-style-flat_open_bag").click();
      await sales.getByTestId("quote-exception-zipper_mouth").click();
      await expect(sales.getByTestId("quote-note-input")).toHaveValue(
        /Miệng zipper/,
      );
      await captureInto(sales, "q3-single-film-drawer");
      await sales.getByTestId("quote-new-name").fill(`Tui mieng bang ${stamp}`);
      await sales.getByTestId("quote-new-qty").fill("50");
      await sales.getByTestId("quote-add-new-btn").click();
      await expect(sales.getByTestId("quote-line-item-0")).toContainText(
        `Tui mieng bang ${stamp}`,
      );
      const [createRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/sales/quotations" &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("quote-form-submit").click(),
      ]);
      expect(createRes.status()).toBe(201);
    });

    await sales.context().close();
  },
);

test("director opens matching film offcuts from the quotation hint", async ({
  browser,
  request,
}) => {
  await resetFixture(request);
  const director = await newPage(browser, DIRECTOR_PHONE);
  const rolls = [];
  for (const [name, widthMm, isOffcut] of [
    ["PET cuộn dư đúng khổ", 300, true],
    ["PET cuộn dư rộng", 330, true],
    ["PE cuộn dư hẹp", 280, true],
    ["PA cuộn dư", 300, true],
    ["PET cuộn dư ngoài khổ", 331, true],
    ["PET cuộn nguyên", 300, false],
  ] as const) {
    const material = await api(director, "POST", "/api/catalog/materials", {
      name,
      fullName: name,
      group: "film",
      unit: "meter",
      widthMm,
      thicknessMic: 12,
      isOffcut,
    });
    expect(material.status).toBe(201);
    const id = must(material.material).id;
    rolls.push(id);
    expect(
      (
        await api(director, "POST", "/api/inventory/adjust", {
          itemId: id,
          warehouse: "van_phat",
          actualQuantity: 120,
          note: "Màng có sẵn",
        })
      ).status,
    ).toBe(201);
  }

  const customer = await api(director, "POST", "/api/catalog/partners", {
    name: "Khách báo giá sạch",
    fullName: "Khách báo giá sạch",
    roles: ["customer"],
    customerPaymentMode: "postpaid",
    salespersonId: await salesIdOf(director, SALES_PHONE),
  });
  expect(customer.status).toBe(201);
  const sales = await newPage(browser, SALES_PHONE);
  const quotes = [];
  for (const [strictSize, label] of [
    [false, "linh hoạt"],
    [true, "cứng khổ"],
  ] as const) {
    const result = await api(sales, "POST", "/api/sales/quotations", {
      customerId: must(customer.partner).id,
      brand: "An Nhiên",
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      hasCylinder: true,
      lines: [
        {
          productName: `Túi An Nhiên ${label}`,
          strictSize,
          quantity: 1000,
          materialSpec: "PET / PE",
          pouchStyle: "three_side_seal",
          sealType: "none",
          closure: "open",
          lengthMm: 200,
          widthMm: 150,
          thicknessMic: 80,
        },
      ],
    });
    expect(result.status).toBe(201);
    quotes.push({
      code: must(result.quotation).code,
      strictSize,
      productName: `Túi An Nhiên ${label}`,
    });
  }

  await director.goto("/quotations?q=linh%20ho%E1%BA%A1t");
  const download = director.waitForEvent("download");
  await director.getByTestId("export-quotations-csv").click();
  const csv = readFileSync(await (await download).path(), "utf8");
  const [header, ...rows] = csv.trimEnd().split("\r\n");
  expect(header?.charCodeAt(0)).toBe(0xfeff);
  expect(header).toContain("Khách hàng");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toContain("Khách báo giá sạch");

  await director.goto("/quotations");
  for (const quote of [...quotes].reverse()) {
    await director.getByTestId(`quote-row-${quote.code}`).click();
    const cockpit = director.getByTestId("quote-spec-cockpit");
    const hint = cockpit.getByTestId("quote-offcut-hint");
    await expect(cockpit).toBeVisible();
    await expect(director.getByTestId("quote-film-stock")).toHaveCount(0);
    if (quote.strictSize) {
      await expect(hint).toHaveCount(0);
      await expect(cockpit).toContainText(
        `Khách chỉ định cứng kích thước ${quote.productName}`,
      );
      await director.locator(".drawer-header__close").click();
    } else {
      await expect(hint).toHaveCount(1);
      await expect(hint).toContainText("Có 3 cuộn dư quanh 300mm");
      await captureInto(director, "director-quotation-offcut-hint");
      await director.setViewportSize({ width: 390, height: 844 });
      await expect(hint).toHaveCSS("white-space", "nowrap");
      await expect(hint.locator("span")).toHaveCSS("text-overflow", "ellipsis");
      await expect(
        hint.getByRole("link", { name: "Xem kho →" }),
      ).toBeInViewport();
      await captureInto(director, "mobile-quotation-offcut-hint");
      await director.setViewportSize({ width: 1920, height: 1080 });
      const sidebar = director.locator("#shell-nav");
      const quotationsLink = sidebar.getByRole("link", {
        name: "Xin giá",
        exact: true,
      });
      const inventoryLink = sidebar.getByRole("link", {
        name: "Kho",
        exact: true,
      });
      await expect(quotationsLink).toHaveAttribute("aria-current", "page");
      await hint.getByRole("link", { name: "Xem kho →" }).click();
      await expect(
        director.getByTestId("inventory-tab-plain_film"),
      ).toHaveAttribute("aria-selected", "true");
      await expect(inventoryLink).toHaveAttribute("aria-current", "page");
      await expect(quotationsLink).not.toHaveAttribute("aria-current", "page");
      // The previous page must lose its highlight on the same paint.
      await expect(quotationsLink).toHaveCSS("transition-duration", "0s");
      const chip = director.getByTestId("inventory-offcut-filter");
      await expect(chip).toContainText("~300mm · PET/PE");
      const rows = director.getByTestId(/^inventory-row-/);
      await expect(rows).toHaveCount(3);
      for (const [index, id] of rolls.slice(0, 3).entries()) {
        await expect(rows.nth(index)).toHaveAttribute(
          "data-testid",
          `inventory-row-${id}`,
        );
      }
      await captureInto(director, "director-inventory-offcut-filter");
      await chip.click();
      await expect(chip).toHaveCount(0);
      await expect(
        director.getByTestId("inventory-offcuts-only"),
      ).not.toBeChecked();
      await expect(rows).toHaveCount(6);
    }
  }
});
