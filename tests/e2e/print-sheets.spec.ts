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
const WORKSHOP_PHONE = "0901000005";
const ACCOUNTANT_PHONE = "0901000002";
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

type ApiReply = {
  status: number;
  error?: string;
  employees?: { id: string; phone: string }[];
  partner?: { id: string };
  quotation?: { id: string; code: string; lines: { id: string }[] };
  order?: { id: string; code: string; lines?: { id: string }[] };
  printJob?: { id: string; code: string };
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

async function snapArtifact(page: Page, name: string): Promise<void> {
  const dir = process.env.ARTIFACT_DIR;
  if (!dir) return;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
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

async function openAndVerifyPreview(
  page: Page,
  expectedTitle: string,
  expectedFilePattern: RegExp,
  artifactName?: string,
  expectedPageClass?: string,
  triggerTestId = "drawer-print-preview",
): Promise<void> {
  await page.getByTestId(triggerTestId).click();
  await verifyOpenPreview(
    page,
    expectedTitle,
    expectedFilePattern,
    artifactName,
    expectedPageClass,
  );
}

async function verifyOpenPreview(
  page: Page,
  expectedTitle: string,
  expectedFilePattern: RegExp,
  artifactName?: string,
  expectedPageClass?: string,
): Promise<void> {
  const modal = page.getByTestId("pdf-preview-modal");
  await expect(modal).toBeVisible();
  const firstPage = modal.getByTestId("pdf-preview-page").first();
  await expect(firstPage).toBeVisible({ timeout: 60_000 });
  if (expectedPageClass) {
    await expect(firstPage).toHaveClass(new RegExp(expectedPageClass));
  }
  await expect(modal.locator(".pdf-preview-toolbar__title")).toContainText(
    expectedTitle,
  );
  await expect(modal.locator(".pdf-preview-toolbar__meta")).toHaveText(
    expectedFilePattern,
  );

  const pageCount = await modal.getByTestId("pdf-preview-page").count();
  expect(pageCount).toBeGreaterThanOrEqual(1);
  const svgBox = await firstPage.locator("svg").first().boundingBox();
  expect(svgBox).not.toBeNull();
  expect(svgBox!.width).toBeGreaterThan(0);
  expect(svgBox!.height).toBeGreaterThan(0);

  if (artifactName) {
    const dir = process.env.ARTIFACT_DIR;
    if (dir) {
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      await firstPage.screenshot({
        path: path.join(dir, `${artifactName}.png`),
      });
    }
  }
}

async function closePreviewWithEscape(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pdf-preview-modal")).toBeHidden();
  await expect(page.locator(".drawer-panel")).toBeVisible();
}

test(
  "P1 print sheets: single-button Typst preview drives all 8 sheets and isolated print iframe",
  { tag: ["@P1"] },
  async ({ browser, request }) => {
    test.setTimeout(600_000);
    await resetFixture(request);
    await assertNonEmptyState(request, DIRECTOR_PHONE);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);

    const customer = await api(director, "POST", "/api/catalog/partners", {
      name: `In An ${stamp}`,
      fullName: `In An ${stamp}`,
      brands: [`In An ${stamp}`],
      roles: ["customer"],
      customerPaymentMode: "postpaid",
      salespersonId: sellerId,
      taxCode: "0312345678",
      contactPhone: "0901234567",
      shippingAddress: `123 Xa Lo Ha Noi ${stamp}, TP.HCM`,
    });
    expect(customer.status).toBe(201);
    const customerId = must(customer.partner, "partner").id;

    const supplierRes = await api(director, "POST", "/api/catalog/partners", {
      name: "TRANG TÍN",
      fullName: "TRANG TÍN",
      roles: ["supplier"],
      supplierKind: "printed_film",
      supplierPaymentMode: "credit",
    });
    if (supplierRes.status === 409) {
      const listed = await api(director, "GET", "/api/catalog/partners");
      expect(listed.status).toBe(200);
    } else {
      expect(supplierRes.status).toBe(201);
    }

    let createdSilkSupplierId: string | null = null;
    try {
      const silkSupplierRes = await api(
        director,
        "POST",
        "/api/catalog/partners",
        {
          name: `In Thanh Tung ${stamp}`,
          fullName: `In Thanh Tung ${stamp}`,
          roles: ["supplier"],
          supplierKind: "silk",
          supplierPaymentMode: "credit",
        },
      );
      if (silkSupplierRes.status === 201) {
        createdSilkSupplierId = must(silkSupplierRes.partner, "partner").id;
      } else {
        expect(silkSupplierRes.status).toBe(409);
      }

      const mat = await api(director, "POST", "/api/catalog/materials", {
        name: `Mang ghep in ${stamp}`,
        fullName: `Mang ghep in ${stamp}`,
        group: "film",
        unit: "kg",
      });
      expect(mat.status).toBe(201);
      const product = await api(director, "POST", "/api/catalog/products", {
        name: `Tui Mang Ghep In ${stamp}`,
        fullName: `Tui Mang Ghep In ${stamp}`,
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
        {
          lines: [{ materialId: matId, quantity: "1", unit: "kg" }],
        },
      );
      expect(bom.status).toBe(200);

      const created = await api(director, "POST", "/api/sales/orders", {
        customerId,
        orderType: "new_print",
        designFileKey: "design/mau.png",
        cylinderQuantity: 2,
        cylinderUnitPrice: 2_000_000,
        lines: [{ productId: prodId, quantity: 1000, unitPrice: 5000 }],
      });
      expect(created.status).toBe(201);
      const orderId = must(created.order, "order").id;
      const orderCode = must(created.order, "order").code;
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

      await test.step("Order drawer shows direct print icon plus footer contract and payment request buttons", async () => {
        await director.goto(`/sales?open=${orderId}`);
        await expect(
          director.getByTestId("drawer-print-preview"),
        ).toBeVisible();
        await expect(director.getByTestId("sales-print-contract")).toHaveText(
          "Xuất hợp đồng",
        );
        await expect(
          director.getByTestId("sales-print-payment-request"),
        ).toHaveText("Thông báo công nợ");
        await expect(director.getByTestId("sales-view-lines")).toContainText(
          "Mang Ghep In",
        );
        await snapArtifact(director, "print-drawer-mau-in-picker");
      });

      const sheets = [
        {
          triggerTestId: "drawer-print-preview",
          title: "ĐƠN ĐẶT HÀNG",
          slug: "don-dat-hang",
          file: "print-don-dat-hang",
          pageClass: "pdf-preview-page--a4-portrait",
        },
        {
          triggerTestId: "sales-print-contract",
          title: "HỢP ĐỒNG MUA BÁN",
          slug: "hop-dong-mua-ban",
          file: "print-hop-dong",
          pageClass: "pdf-preview-page--a4-portrait",
        },
        {
          triggerTestId: "sales-print-payment-request",
          title: "THÔNG BÁO THANH TOÁN",
          slug: "thong-bao-thanh-toan",
          file: "print-thong-bao-thanh-toan",
          pageClass: "pdf-preview-page--a4-portrait",
        },
      ] as const;

      await test.step("each order print action opens Typst SVG preview and Escape keeps drawer open", async () => {
        for (const { triggerTestId, title, slug, file, pageClass } of sheets) {
          await openAndVerifyPreview(
            director,
            title,
            new RegExp(`^${orderCode}-${slug}\\.pdf · \\d+ trang$`),
            file,
            pageClass,
            triggerTestId,
          );
          await closePreviewWithEscape(director);
        }
      });

      await test.step("print action inside preview modal mounts isolated SVG iframe without navigation", async () => {
        await openAndVerifyPreview(
          director,
          "ĐƠN ĐẶT HÀNG",
          new RegExp(`^${orderCode}-don-dat-hang\\.pdf · \\d+ trang$`),
        );

        const urlBefore = director.url();
        await director.evaluate(() => {
          const tracker = window as unknown as {
            __printIframes?: number;
            __printIframeSvgCount?: number;
          };
          tracker.__printIframes = 0;
          tracker.__printIframeSvgCount = 0;
          const orig = Node.prototype.appendChild;
          Node.prototype.appendChild = function <T extends Node>(
            this: Node,
            node: T,
          ): T {
            const result = orig.call(this, node) as T;
            if ((node as unknown as Element).tagName === "IFRAME") {
              const iframe = node as unknown as HTMLIFrameElement;
              tracker.__printIframes = (tracker.__printIframes ?? 0) + 1;
              const stubIframePrint = () => {
                if (iframe.contentWindow) {
                  iframe.contentWindow.print = () => {};
                }
              };
              stubIframePrint();
              iframe.addEventListener("load", () => {
                stubIframePrint();
                tracker.__printIframeSvgCount =
                  iframe.contentDocument?.querySelectorAll(
                    ".typst-print-page > svg",
                  ).length ?? 0;
              });
            }
            return result;
          };
        });

        await director.getByTestId("pdf-preview-print").click();
        await expect
          .poll(
            () =>
              director.evaluate(
                () =>
                  (window as unknown as { __printIframes?: number })
                    .__printIframes ?? 0,
              ),
            { timeout: 10_000 },
          )
          .toBeGreaterThan(0);
        await expect
          .poll(
            () =>
              director.evaluate(() => {
                const iframe = document.body.querySelector(
                  'iframe[aria-hidden="true"]',
                ) as HTMLIFrameElement | null;
                return (
                  iframe?.contentDocument?.querySelectorAll(
                    ".typst-print-page > svg",
                  ).length ?? 0
                );
              }),
            { timeout: 10_000 },
          )
          .toBeGreaterThan(0);

        expect(director.url()).toBe(urlBefore);
        await director.evaluate(() => {
          const iframe = document.body.querySelector(
            'iframe[aria-hidden="true"]',
          ) as HTMLIFrameElement | null;
          iframe?.contentWindow?.dispatchEvent(new Event("afterprint"));
        });
        await director.getByTestId("pdf-preview-modal").focus();
        await closePreviewWithEscape(director);
      });

      await test.step("quotation sheet previews through Typst modal", async () => {
        const sales = await newPage(browser, SALES_PHONE);
        const quote = await api(sales, "POST", "/api/sales/quotations", {
          customerId,
          brand: `In An ${stamp}`,
          productGroup: "laminated_pouch",
          printType: "rotogravure",
          hasCylinder: false,
          colorCount: 3,
          lines: [
            {
              productName: `Tui In Bao Gia ${stamp} - In An ${stamp}`,
              quantity: 2000,
              materialSpec: "PET / MPET / PE Sữa",
              pouchStyle: "stand_up_pouch",
              sealType: "none",
              closure: "spout",
              features: [],
              handleType: "none",
              lengthMm: 220,
              widthMm: 150,
              thicknessMic: 80,
              bottomGussetMm: 40,
            },
          ],
        });
        expect(quote.status).toBe(201);
        const quoteId = must(quote.quotation, "quotation").id;
        const lineId = must(
          must(quote.quotation, "quotation").lines[0],
          "line",
        ).id;

        const workshop = await newPage(browser, WORKSHOP_PHONE);
        const priced = await api(
          workshop,
          "POST",
          `/api/sales/quotations/${quoteId}/price`,
          {
            lines: [{ lineId, unitPrice: 13500, moq: 2000 }],
            cylinderQuantity: 3,
            cylinderUnitPrice: 2_000_000,
          },
        );
        expect(priced.status).toBe(200);

        await sales.goto("/quotations?tab=priced");
        const code = must(quote.quotation, "quotation").code;
        await sales.getByTestId(`quote-row-${code}`).click();
        await openAndVerifyPreview(
          sales,
          "BẢNG BÁO GIÁ",
          new RegExp(`^${code}-bao-gia\\.pdf · \\d+ trang$`),
          "print-bao-gia",
          "pdf-preview-page--a4-portrait",
        );
        await closePreviewWithEscape(sales);
        await sales.context().close();
        await workshop.context().close();
      });

      let poId = "";
      await test.step("purchase order sheet previews through Typst modal", async () => {
        await director.goto("/purchase");
        await expect(
          director.getByTestId("order-purchase-table"),
        ).toBeVisible();
        const needRow = director.getByTestId(`need-row-${orderId}`);
        await expect(needRow).toBeVisible();
        await needRow.getByTestId("need-create-po-btn").click();
        await expect(director.locator(".drawer-panel")).toBeVisible();
        const chips = director.locator('[data-testid^="po-supplier-chip-"]');
        await expect(chips.first()).toBeVisible();
        await chips.first().click();
        const [createdPo] = await Promise.all([
          director.waitForResponse(
            (res) =>
              new URL(res.url()).pathname === "/api/purchase/orders" &&
              res.request().method() === "POST",
          ),
          director.getByTestId("po-create-submit-btn").click(),
        ]);
        expect(createdPo.status()).toBe(201);
        const createdPoBody = (await createdPo.json()) as {
          order?: { id: string; code: string };
        };
        poId = must(createdPoBody.order, "purchase order").id;
        await expect(
          director.getByTestId("order-purchase-table"),
        ).toBeVisible();
        const poRow = director.locator('tr[data-testid^="po-row-"]').first();
        await expect(poRow).toBeVisible();
        await poRow.click();
        await expect(director.locator(".drawer-panel")).toBeVisible();
        await openAndVerifyPreview(
          director,
          "ĐƠN MUA HÀNG",
          /^PO-.+-don-mua-hang\.pdf · \d+ trang$/,
          "print-don-mua-hang",
          "pdf-preview-page--a4-portrait",
        );
        await closePreviewWithEscape(director);
      });

      await test.step("posted receipt prints the PN sheet through Typst modal", async () => {
        await director.goto("/purchase");
        await expect(
          director.locator(`tr[data-testid="po-row-${poId}"]`),
        ).toBeVisible();
        await director.locator(`tr[data-testid="po-row-${poId}"]`).click();
        await expect(director.locator(".drawer-panel")).toBeVisible();
        await director.getByTestId("po-receive-open-btn").click();
        await expect(
          director.getByTestId("inline-receive-panel"),
        ).toBeVisible();
        const receiveInput = director
          .locator('input[data-testid^="receive-qty-input-"]')
          .first();
        await receiveInput.fill("1.000");
        const [receiptCreated] = await Promise.all([
          director.waitForResponse(
            (res) =>
              new URL(res.url()).pathname ===
                `/api/purchase/orders/${poId}/receipts` &&
              res.request().method() === "POST",
          ),
          director.getByTestId("receive-submit-btn").click(),
        ]);
        expect(receiptCreated.status()).toBe(201);

        const poDetail = await api(
          director,
          "GET",
          `/api/purchase/orders/${poId}`,
        );
        expect(poDetail.status).toBe(200);
        const receipts =
          (
            poDetail as {
              order?: {
                receipts?: { id: string; isReturn: boolean; state: string }[];
              };
            }
          ).order?.receipts ?? [];
        const done = receipts.find(
          (entry) => !entry.isReturn && entry.state === "receipt_done",
        );
        expect(done).toBeTruthy();

        await director.goto("/purchase");
        await expect(
          director.locator(`tr[data-testid="po-row-${poId}"]`),
        ).toBeVisible();
        await director.locator(`tr[data-testid="po-row-${poId}"]`).click();
        await expect(director.locator(".drawer-panel")).toBeVisible();
        await expect(
          director.getByTestId(`po-receipt-print-${must(done, "receipt").id}`),
        ).toBeVisible();
        await director
          .getByTestId(`po-receipt-print-${must(done, "receipt").id}`)
          .click();
        const receiptCode = must(
          (
            poDetail as {
              order?: { receipts?: { id: string; code: string }[] };
            }
          ).order?.receipts?.find(
            (entry) => entry.id === must(done, "receipt").id,
          ),
          "receipt code",
        ).code;
        await verifyOpenPreview(
          director,
          "PHIẾU NHẬP KHO",
          new RegExp(`^${receiptCode}-phieu-nhap-kho\\.pdf · \\d+ trang$`),
          "print-phieu-nhap-kho",
          "pdf-preview-page--a5-landscape",
        );
        const pnDir = process.env.ARTIFACT_DIR;
        if (pnDir) {
          const pnDownload = director.waitForEvent("download");
          await director.getByTestId("pdf-preview-download").click();
          await (
            await pnDownload
          ).saveAs(path.join(pnDir, `${receiptCode}-phieu-nhap-kho.pdf`));
        }
        await closePreviewWithEscape(director);
      });

      await test.step("silk job A5 landscape dispatch slip previews through Typst modal", async () => {
        const pouchRes = await api(director, "POST", "/api/catalog/products", {
          name: `Tui Lua In ${stamp}`,
          fullName: `Tui Lua In ${stamp}`,
          materialSpec: `PE Sữa 70mic ${stamp}`,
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
          sizeClass: "medium",
          colour: "yellow",
          silkPrintPrice: 900,
          sellingPrice: "9400",
        });
        expect(pouchRes.status).toBe(201);
        const pouchId = (pouchRes as { product?: { id: string } }).product?.id;
        expect(pouchId).toBeTruthy();

        const pouchBom = await api(
          director,
          "POST",
          `/api/catalog/products/${pouchId}/bom`,
          {
            lines: [{ materialId: matId, quantity: "1", unit: "kg" }],
          },
        );
        expect(pouchBom.status).toBe(200);

        const stockRes = await api(director, "POST", "/api/inventory/adjust", {
          itemId: pouchId,
          warehouse: "van_phat",
          actualQuantity: 60,
          note: `Seed ${stamp}`,
        });
        expect(stockRes.status).toBe(201);

        const silkOrderRes = await api(director, "POST", "/api/sales/orders", {
          customerId,
          brand: `Lua ${stamp}`,
          orderType: "new_print",
          designFileKey: `design/silk-${stamp}.png`,
          lines: [{ productId: pouchId, quantity: 60, unitPrice: 9400 }],
        });
        expect(silkOrderRes.status).toBe(201);
        const silkOrderId = must(silkOrderRes.order, "order").id;
        expect(
          (
            await api(
              director,
              "POST",
              `/api/sales/orders/${silkOrderId}/confirm`,
            )
          ).status,
        ).toBe(200);
        const silkOrderDetail = await api(
          director,
          "GET",
          `/api/sales/orders/${silkOrderId}`,
        );
        expect(silkOrderDetail.status).toBe(200);
        const silkOrderLineId = must(
          must(silkOrderDetail.order, "order").lines?.[0],
          "line",
        ).id;

        const jobRes = await api(director, "POST", "/api/purchase/print-jobs", {
          lines: [{ salesOrderLineId: silkOrderLineId, quantity: 60 }],
        });
        expect(jobRes.status).toBe(201);
        const printJob = must(jobRes.printJob, "printJob");

        await director.goto("/purchase");
        await director.getByTestId("purchase-tab-silk").click();
        await director
          .locator(`tr[data-testid="silk-job-row-${printJob.id}"]`)
          .click();
        await expect(
          director.getByTestId("silk-job-view-status"),
        ).toBeVisible();

        await openAndVerifyPreview(
          director,
          "PHIẾU GIAO HÀNG GIA CÔNG",
          new RegExp(
            `^${printJob.code}-phieu-giao-hang-gia-cong\\.pdf · \\d+ trang$`,
          ),
          "print-phieu-giao-hang-gia-cong",
          "pdf-preview-page--a5-landscape",
        );
        await closePreviewWithEscape(director);
      });

      await test.step("PX delivery note prints the Phieu xuat kho sheet through Typst modal", async () => {
        const readyRes = await api(director, "POST", "/api/catalog/products", {
          name: `Tui San Giao Ngay ${stamp}`,
          fullName: `Tui San Giao Ngay ${stamp}`,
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
        });
        expect(readyRes.status).toBe(201);
        const readyId = (readyRes as { product?: { id: string } }).product?.id;
        expect(readyId).toBeTruthy();
        expect(
          (
            await api(director, "POST", "/api/inventory/adjust", {
              itemId: readyId,
              warehouse: "van_phat",
              actualQuantity: 1000,
              note: `Seed ${stamp}`,
            })
          ).status,
        ).toBe(201);

        const creditRes = await api(director, "POST", "/api/catalog/partners", {
          name: `Cong no ${stamp}`,
          fullName: `Cong no ${stamp}`,
          brands: [`Cong no ${stamp}`],
          roles: ["customer"],
          customerPaymentMode: "credit",
          salespersonId: sellerId,
        });
        expect(creditRes.status).toBe(201);
        const creditId = must(creditRes.partner, "partner").id;

        const pxOrderRes = await api(director, "POST", "/api/sales/orders", {
          customerId: creditId,
          brand: `Cong no ${stamp}`,
          lines: [{ productId: readyId, quantity: 600, unitPrice: 10000 }],
        });
        expect(pxOrderRes.status).toBe(201);
        const pxOrder = must(pxOrderRes.order, "order");
        expect(
          (
            await api(
              director,
              "POST",
              `/api/sales/orders/${pxOrder.id}/confirm`,
            )
          ).status,
        ).toBe(200);

        const accountant = await newPage(browser, ACCOUNTANT_PHONE);
        await accountant.goto("/delivery");
        const candidate = accountant.getByTestId(
          `delivery-candidate-${pxOrder.id}`,
        );
        await expect(candidate).toBeVisible();
        await candidate.click();
        await expect(
          accountant.getByTestId("delivery-draft-drawer"),
        ).toBeVisible();
        await accountant.getByTestId("delivery-photo-input").setInputFiles({
          name: "slip.png",
          mimeType: "image/png",
          buffer: PNG_1X1,
        });
        const [confirmedCreated] = await Promise.all([
          accountant.waitForResponse(
            (res) =>
              new URL(res.url()).pathname === "/api/inventory/deliveries" &&
              res.request().method() === "POST",
          ),
          accountant.getByTestId("delivery-confirm").click(),
        ]);
        expect(confirmedCreated.status()).toBe(201);
        const createdBody = (await confirmedCreated.json()) as {
          delivery: { id: string; code: string; state: string };
        };
        const noteId = must(createdBody.delivery, "delivery").id;
        const noteCode = must(createdBody.delivery, "delivery").code;
        expect(must(createdBody.delivery, "delivery").state).toBe(
          "delivery_done",
        );

        await accountant.getByTestId("delivery-tab-notes").click();
        const noteRow = accountant.getByTestId(`delivery-note-${noteId}`);
        await expect(noteRow).toBeVisible();
        await accountant.getByTestId(`delivery-note-print-${noteId}`).click();
        await verifyOpenPreview(
          accountant,
          "PHIẾU XUẤT KHO",
          new RegExp(`^${noteCode}-phieu-xuat-kho\\.pdf · \\d+ trang$`),
          "print-px-phieu-xuat-kho",
          "pdf-preview-page--a5-landscape",
        );
        const pxDir = process.env.ARTIFACT_DIR;
        if (pxDir) {
          const pxDownload = accountant.waitForEvent("download");
          await accountant.getByTestId("pdf-preview-download").click();
          await (
            await pxDownload
          ).saveAs(path.join(pxDir, `${noteCode}-phieu-xuat-kho.pdf`));
        }
        await accountant.keyboard.press("Escape");
        await expect(accountant.getByTestId("pdf-preview-modal")).toBeHidden();
        await expect(noteRow).toBeVisible();
        await accountant.context().close();
      });
    } finally {
      if (createdSilkSupplierId) {
        await api(
          director,
          "POST",
          `/api/catalog/partners/${createdSilkSupplierId}/deactivate`,
        );
      }
      await director.context().close();
    }
  },
);
