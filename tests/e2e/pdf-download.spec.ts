import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
  const context = await browser.newContext({ acceptDownloads: true });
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

function artifactDir(): string {
  const dir =
    process.env.ARTIFACT_DIR ??
    path.join(process.cwd(), ".audit", "pdf-download");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

async function downloadPdfViaPreview(
  page: Page,
  dir: string,
  expectedTitle: string,
  expectedName: RegExp,
  capturePreviewPath?: string,
  triggerTestId = "drawer-print-preview",
): Promise<{ file: string; bytes: number }> {
  await page.getByTestId(triggerTestId).click();
  const modal = page.getByTestId("pdf-preview-modal");
  await expect(modal).toBeVisible();
  await expect(modal.getByTestId("pdf-preview-page").first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(modal.locator(".pdf-preview-toolbar__title")).toContainText(
    expectedTitle,
  );
  if (capturePreviewPath) {
    await modal.screenshot({ path: capturePreviewPath });
  }

  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60_000 }),
    modal.getByTestId("pdf-preview-download").click(),
  ]);
  const suggested = download.suggestedFilename();
  expect(suggested).toMatch(expectedName);
  const file = path.join(dir, suggested);
  await download.saveAs(file);
  const raw = readFileSync(file);
  expect(raw.subarray(0, 8).toString("latin1")).toBe("%PDF-1.7");
  expect(raw.length).toBeGreaterThan(2048);

  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  await expect(page.locator(".drawer-panel")).toBeVisible();
  return { file, bytes: raw.length };
}

test(
  "P1 pdf download: Typst preview downloads vector PDF for all eight sheets",
  { tag: ["@P1"] },
  async ({ browser, request }) => {
    test.setTimeout(300_000);
    await resetFixture(request);
    await assertNonEmptyState(request, DIRECTOR_PHONE);
    const stamp = Date.now();
    const dir = artifactDir();
    const manifest: string[] = [];

    const director = await newPage(browser, DIRECTOR_PHONE);
    const failures: string[] = [];
    director.on("pageerror", (error) =>
      failures.push(`pageerror: ${String(error)}`),
    );
    director.on("console", (message) => {
      if (message.type() === "error")
        failures.push(`console: ${message.text()}`);
    });

    const sellerId = await api(director, "GET", "/api/access/employees").then(
      (answer) => {
        expect(answer.status).toBe(200);
        const row = (answer.employees as { id: string; phone: string }[]).find(
          (entry) => entry.phone === SALES_PHONE,
        );
        expect(row).toBeTruthy();
        return row!.id;
      },
    );

    const customer = await api(director, "POST", "/api/catalog/partners", {
      name: `In Pdf ${stamp}`,
      fullName: `In Pdf ${stamp}`,
      brands: [`In Pdf ${stamp}`],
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
        name: `Mang ghep pdf ${stamp}`,
        fullName: `Mang ghep pdf ${stamp}`,
        group: "film",
        unit: "kg",
      });
      expect(mat.status).toBe(201);
      const product = await api(director, "POST", "/api/catalog/products", {
        name: `Tui Mang Ghep Pdf ${stamp}`,
        fullName: `Tui Mang Ghep Pdf ${stamp}`,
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
      expect(
        await api(director, "POST", `/api/sales/orders/${orderId}/confirm`),
      ).toMatchObject({
        status: 200,
      });
      expect(
        await api(director, "POST", `/api/sales/orders/${orderId}/route`, {
          route: "in_house",
        }),
      ).toMatchObject({ status: 200 });

      await test.step("three sales sheets download as real PDFs through preview modal", async () => {
        await director.goto(`/sales?open=${orderId}`);
        await expect(
          director.getByTestId("drawer-print-preview"),
        ).toBeVisible();
        await expect(
          director.getByTestId("sales-print-contract"),
        ).toBeVisible();
        await expect(
          director.getByTestId("sales-print-payment-request"),
        ).toBeVisible();
        await director
          .locator(".drawer-panel")
          .screenshot({ path: path.join(dir, "pdf-drawer-xuat-in.png") });
        const pickerCases = [
          {
            doc: "order",
            triggerTestId: "drawer-print-preview",
            title: "ĐƠN ĐẶT HÀNG",
            pattern: /-don-dat-hang\.pdf$/,
            capture: path.join(dir, "pdf-preview-modal-order.png"),
          },
          {
            doc: "contract",
            triggerTestId: "sales-print-contract",
            title: "HỢP ĐỒNG MUA BÁN",
            pattern: /-hop-dong-mua-ban\.pdf$/,
          },
          {
            doc: "payment_request",
            triggerTestId: "sales-print-payment-request",
            title: "THÔNG BÁO THANH TOÁN",
            pattern: /-thong-bao-thanh-toan\.pdf$/,
          },
        ] as const;
        for (const item of pickerCases) {
          const full = new RegExp(`^${orderCode}${item.pattern.source}`);
          const saved = await downloadPdfViaPreview(
            director,
            dir,
            item.title,
            full,
            "capture" in item ? item.capture : undefined,
            item.triggerTestId,
          );
          manifest.push(
            `${item.doc}: ${path.basename(saved.file)} (${saved.bytes} bytes)`,
          );
        }
      });

      await test.step("priced quotation downloads the Bao gia PDF through preview modal", async () => {
        const sales = await newPage(browser, SALES_PHONE);
        const quote = await api(sales, "POST", "/api/sales/quotations", {
          customerId,
          brand: `In Pdf ${stamp}`,
          productGroup: "laminated_pouch",
          printType: "rotogravure",
          hasCylinder: false,
          colorCount: 3,
          lines: [
            {
              productName: `Tui In Pdf ${stamp} - In Pdf ${stamp}`,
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
        const quoteCode = must(quote.quotation, "quotation").code;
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
        await sales.getByTestId(`quote-row-${quoteCode}`).click();
        const saved = await downloadPdfViaPreview(
          sales,
          dir,
          "BẢNG BÁO GIÁ",
          new RegExp(`^${quoteCode}-bao-gia\\.pdf$`),
        );
        manifest.push(
          `quotation: ${path.basename(saved.file)} (${saved.bytes} bytes)`,
        );
        await sales.context().close();
        await workshop.context().close();
      });

      await test.step("purchase order downloads the Don mua hang PDF through preview modal", async () => {
        await director.goto("/purchase");
        await expect(
          director.getByTestId("order-purchase-table"),
        ).toBeVisible();
        await expect(director.getByTestId(`need-row-${orderId}`)).toBeVisible();
        await director
          .getByTestId(`need-row-${orderId}`)
          .getByTestId("need-create-po-btn")
          .click();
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
        await expect(
          director.getByTestId("order-purchase-table"),
        ).toBeVisible();
        const poRow = director.locator('tr[data-testid^="po-row-"]').first();
        await expect(poRow).toBeVisible();
        await poRow.click();
        await expect(director.locator(".drawer-panel")).toBeVisible();
        const saved = await downloadPdfViaPreview(
          director,
          dir,
          "ĐƠN MUA HÀNG",
          /^PO-.+-don-mua-hang\.pdf$/,
        );
        manifest.push(
          `purchase: ${path.basename(saved.file)} (${saved.bytes} bytes)`,
        );
      });

      await test.step("silk job downloads the A5 landscape Phieu giao hang gia cong PDF", async () => {
        const pouchRes = await api(director, "POST", "/api/catalog/products", {
          name: `Tui Lua Pdf ${stamp}`,
          fullName: `Tui Lua Pdf ${stamp}`,
          materialSpec: `PE Sữa 75mic ${stamp}`,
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
          brand: `Lua Pdf ${stamp}`,
          orderType: "new_print",
          designFileKey: `design/silk-pdf-${stamp}.png`,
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

        const saved = await downloadPdfViaPreview(
          director,
          dir,
          "PHIẾU GIAO HÀNG GIA CÔNG",
          /^IN-.+-phieu-giao-hang-gia-cong\.pdf$/,
        );
        manifest.push(
          `silk_job: ${path.basename(saved.file)} (${saved.bytes} bytes)`,
        );
      });

      await test.step("no page or console errors during any download", async () => {
        expect(failures).toEqual([]);
      });

      const summary = manifest
        .map((line) => {
          const hash = createHash("sha256")
            .update(line)
            .digest("hex")
            .slice(0, 8);
          return `${line} [${hash}]`;
        })
        .join("\n");
      writeFileSync(
        path.join(dir, "pdf-download-manifest.txt"),
        `${summary}\n`,
      );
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
