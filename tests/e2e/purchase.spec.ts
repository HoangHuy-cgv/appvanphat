import { readFileSync } from "node:fs";
import path from "node:path";

import { PDFDocument } from "pdf-lib";

import {
  buildTypstDocument,
  escapeTypst,
} from "../../src/modules/platform/public.ts";
import {
  printJobPdfSpec,
  type PrintJobView,
} from "../../src/modules/purchase/public.ts";
import {
  establishSession,
  expect,
  expectViewportFit,
  resetFixture,
  test,
} from "./fixture.ts";
import type { Page } from "./fixture.ts";

const SALES = "0901000004";
const ACCOUNTANT = "0901000002";
const DIRECTOR = "0901000003";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

async function ensureCatalogSupplier(
  page: Page,
  name: string,
  kind = "material",
): Promise<string> {
  const created = await page.request.post("/api/catalog/partners", {
    data: {
      name,
      fullName: name,
      roles: ["supplier"],
      supplierKind: kind,
      supplierPaymentMode: "credit",
    },
  });
  if (created.status() === 201) {
    const { partner } = (await created.json()) as { partner: { id: string } };
    return partner.id;
  }
  expect(created.status()).toBe(409);
  const listed = await page.request.get("/api/catalog/partners");
  expect(listed.status()).toBe(200);
  const { partners } = (await listed.json()) as {
    partners: Array<{ id: string; name: string }>;
  };
  const found = partners.find((entry) => entry.name === name);
  expect(found).toBeDefined();
  return (found as { id: string }).id;
}

test.use({ viewport: { width: 1920, height: 1080 } });

test(
  "purchase hub: director and accountant access, 3 tabs, PO lifecycle, silk screen, and stock purchases",
  { tag: ["@P1", "@P3", "@P4", "@P5", "@P6"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);

    await establishSession(page, SALES);
    await page.goto("/purchase");
    await expect(page.getByTestId("screen-refusal")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(
      "Unexpected Application Error",
    );

    await establishSession(page, DIRECTOR);
    await page.goto("/purchase");
    await expect(page).toHaveURL("/purchase");
    await expect(page.getByTestId("purchase-tab-order")).toBeVisible();
    await expect(page.getByTestId("purchase-tab-silk")).toBeVisible();
    await expect(page.getByTestId("purchase-tab-stock")).toBeVisible();

    await expectViewportFit(page);

    const stamp = Date.now();

    const customerRes = await page.request.post("/api/catalog/partners", {
      data: {
        name: `KH ${stamp}`,
        fullName: `KH ${stamp}`,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerRes.status()).toBe(201);
    const { partner: customer } = (await customerRes.json()) as {
      partner: { id: string };
    };

    const supplier = {
      id: await ensureCatalogSupplier(page, "TRANG TÍN", "printed_film"),
    };

    const stockSupplierId = await ensureCatalogSupplier(page, "SUNGDO");

    const silkSupplierRes = await page.request.post("/api/catalog/partners", {
      data: {
        name: `In Thanh Tung ${stamp}`,
        fullName: `In Thanh Tung ${stamp}`,
        roles: ["supplier"],
        supplierKind: "silk",
        supplierPaymentMode: "credit",
      },
    });
    expect(silkSupplierRes.status()).toBe(201);

    const materialRes = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Mang ${stamp}`,
        fullName: `Mang ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(materialRes.status()).toBe(201);
    const { material } = (await materialRes.json()) as {
      material: { id: string };
    };

    const productRes = await page.request.post("/api/catalog/products", {
      data: {
        name: `Tui don ${stamp}`,
        fullName: `Tui don ${stamp}`,
        productGroup: "single_film_pouch",
        printType: "silk_screen",
        pouchStyle: "flat_open_bag",
        sealType: "back_center",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: "240",
        widthMm: "160",
        thicknessMic: "60",
        sellingPrice: "45000",
      },
    });
    expect(productRes.status()).toBe(201);
    const { product } = (await productRes.json()) as {
      product: { id: string };
    };

    await page.request.post(`/api/catalog/products/${product.id}/bom`, {
      data: {
        lines: [{ materialId: material.id, quantity: "1", unit: "kg" }],
      },
    });

    const orderRes = await page.request.post("/api/sales/orders", {
      data: {
        customerId: customer.id,
        brand: `Hieu ${stamp}`,
        orderType: "new_print",
        designFileKey: "design/test-silk.png",
        lines: [
          {
            productId: product.id,
            productName: `Tui don ${stamp}`,
            quantity: "500",
            unitPrice: "45000",
          },
        ],
      },
    });
    expect(orderRes.status()).toBe(201);
    const { order: salesOrder } = (await orderRes.json()) as {
      order: { id: string };
    };

    const confirmRes = await page.request.post(
      `/api/sales/orders/${salesOrder.id}/confirm`,
    );
    expect(confirmRes.status()).toBe(200);

    await page.goto("/purchase");
    await expect(page.getByTestId("order-purchase-table")).toBeVisible();

    const needRow = page.getByTestId(`need-row-${salesOrder.id}`);
    await expect(needRow).toBeVisible();
    await expect(needRow).toContainText(`KH ${stamp}`);
    await page.screenshot({
      path: path.join(test.info().outputDir, "purchase_app_order_tab_1920.png"),
      fullPage: true,
    });

    await needRow.getByTestId("need-create-po-btn").click();

    await expect(page.locator(".drawer-panel")).toBeVisible();
    const supplierChip = page.getByTestId(`po-supplier-chip-${supplier.id}`);
    await expect(supplierChip).toBeVisible();
    await page.screenshot({
      path: path.join(
        test.info().outputDir,
        "purchase_drawer_create_po_1920.png",
      ),
      fullPage: true,
      animations: "disabled",
    });
    await supplierChip.click();

    await page.getByTestId("po-create-submit-btn").click();

    await expect(page.getByTestId("order-purchase-table")).toBeVisible();
    const poRow = page.locator(`tr[data-testid^="po-row-"]`).first();
    await expect(poRow).toBeVisible();
    await expect(poRow).toContainText("TRANG TÍN");

    await poRow.click();

    await expect(page.locator(".drawer-panel")).toBeVisible();
    const printBtn = page.locator(".sales-print");
    await expect(printBtn).toBeVisible();
    await expect(page.getByTestId("po-view-status")).toBeVisible();

    const poId =
      (await poRow.getAttribute("data-testid"))?.replace(/^po-row-/, "") ?? "";
    expect(poId).not.toBe("");
    const poRes = await page.request.get(`/api/purchase/orders/${poId}`);
    expect(poRes.status()).toBe(200);
    const { order: po } = (await poRes.json()) as {
      order: {
        subtotal: number;
        vat: number;
        amount: number;
        lines: Array<{
          quantity: number;
          unitPrice: number;
          lineAmount: number;
        }>;
      };
    };

    expect(po.lines).toHaveLength(1);
    const firstLine = po.lines[0];
    if (firstLine === undefined)
      throw new Error("the purchase order must have one line");
    expect(firstLine.quantity).toBe(500);
    expect(firstLine.unitPrice).toBe(50_000);
    expect(firstLine.lineAmount).toBe(25_000_000);
    expect(po.subtotal).toBe(25_000_000);
    expect(po.vat).toBe(2_000_000);
    expect(po.amount).toBe(27_000_000);
    expect(po.subtotal).toBe(
      po.lines.reduce((sum, line) => sum + line.lineAmount, 0),
    );
    expect(po.vat).toBe(po.amount - po.subtotal);
    expect(po.amount).toBe(po.subtotal + po.vat);

    const money = (value: number) =>
      `${new Intl.NumberFormat("vi-VN").format(value)} đ`;
    await expect(page.getByTestId("po-subtotal")).toHaveText(
      money(po.subtotal),
    );
    await expect(page.getByTestId("po-vat")).toHaveText(money(po.vat));
    await expect(page.getByTestId("po-amount")).toHaveText(money(po.amount));

    await page.screenshot({
      path: path.join(
        test.info().outputDir,
        "purchase_drawer_view_po_1920.png",
      ),
      fullPage: true,
      animations: "disabled",
    });

    const noReason = await page.request.patch(`/api/purchase/orders/${poId}`, {
      data: { lines: [] },
    });
    expect(noReason.status()).toBe(400);
    expect(((await noReason.json()) as { error?: string }).error).toBe(
      "missing_reason",
    );

    await page.getByTestId("po-receive-open-btn").click();
    await expect(page.getByTestId("inline-receive-panel")).toBeVisible();
    await expect(page.getByTestId("receive-submit-btn")).toBeVisible();
    await page.screenshot({
      path: path.join(
        test.info().outputDir,
        "purchase_drawer_receive_1920.png",
      ),
      fullPage: true,
      animations: "disabled",
    });

    const receiveInput = page
      .locator('input[data-testid^="receive-qty-input-"]')
      .first();
    await receiveInput.fill("400");
    await page.getByTestId("receive-submit-btn").click();

    await expect(page.getByTestId("po-view-status")).toContainText(
      "Nhận một phần",
    );

    const cancelBlocked = await page.request.post(
      `/api/purchase/orders/${poId}/cancel`,
      {
        data: { reason: "Thu huy sau khi nhan hang" },
      },
    );
    expect(cancelBlocked.status()).toBe(400);
    expect(((await cancelBlocked.json()) as { error?: string }).error).toBe(
      "po_has_posted_receipts",
    );

    await page.getByTestId("po-return-open-btn").click();
    await expect(page.locator(".drawer-panel")).toContainText("Phiếu trả hàng");
    await expect(page.getByTestId("return-submit-btn")).toBeVisible();

    await page.getByTestId("return-reason-wrong-spec").click();

    await test.step("a return draft saves without a photo and posting it is refused", async () => {
      const qty = page
        .locator('input[data-testid^="return-qty-input-"]')
        .first();
      await qty.fill("10");
      const [drafted] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname.endsWith("/return") &&
            response.request().method() === "POST",
        ),
        page.getByTestId("return-draft-btn").click(),
      ]);
      expect(drafted.status()).toBe(201);
      const draftedBody = (await drafted.json()) as {
        order: {
          receipts: {
            id: string;
            isReturn: boolean;
            state: string;
            proofPhotoKey: string | null;
          }[];
        };
      };
      const draft = draftedBody.order.receipts.find(
        (entry) => entry.isReturn && entry.state === "receipt_draft",
      );
      expect(draft?.proofPhotoKey).toBeNull();
      const blocked = await page.request.post(
        `/api/purchase/receipts/${draft?.id ?? ""}/post`,
      );
      expect(blocked.status()).toBe(400);
      expect(((await blocked.json()) as { error?: string }).error).toBe(
        "missing_proof_photo",
      );
      const cancelled = await page.request.post(
        `/api/purchase/receipts/${draft?.id ?? ""}/cancel`,
      );
      expect(cancelled.status()).toBe(200);
      await page.getByTestId("po-return-open-btn").click();
      await expect(page.getByTestId("return-submit-btn")).toBeVisible();
      await page.getByTestId("return-reason-wrong-spec").click();
    });

    await test.step("photo_upload_failed: a failed upload keeps the drawer on its error and stores no photo", async () => {
      const upload = "**/api/purchase/uploads/return-photo";
      await page.route(upload, (route) =>
        route.fulfill({
          status: 400,
          contentType: "application/json",
          body: "{}",
        }),
      );
      await page.getByTestId("return-photo-file-input").setInputFiles({
        name: "proof.png",
        mimeType: "image/png",
        buffer: TINY_PNG,
      });
      await expect(page.locator(".drawer-panel").getByRole("alert")).toHaveText(
        "Tải ảnh thất bại",
      );
      await expect(page.getByTestId("return-photo-preview")).toHaveCount(0);
      await page.unroute(upload);
    });

    await page.getByTestId("return-photo-file-input").setInputFiles({
      name: "proof.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await expect(page.getByTestId("return-photo-preview")).toBeVisible();
    const preview = page.getByTestId("return-photo-preview");
    await expect(preview).toHaveJSProperty("complete", true);
    await expect
      .poll(() =>
        preview.evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await page.screenshot({
      path: path.join(test.info().outputDir, "purchase_drawer_return_1920.png"),
      fullPage: true,
    });

    const returnInput = page
      .locator('input[data-testid^="return-qty-input-"]')
      .first();
    await returnInput.fill("200");
    await page.getByTestId("return-submit-btn").click();

    await expect(page.locator(".purchase-receipts-list")).toContainText(
      "Phiếu trả hàng",
    );

    await page.getByTestId("po-close-short-btn").click();
    await expect(page.getByTestId("po-view-status")).toContainText(
      "Đã nhận đủ",
    );

    const settled = await page.request.get(`/api/purchase/orders/${poId}`);
    const settledOrder = (
      (await settled.json()) as {
        order: { amount: number; lines: Array<{ unitPrice: number }> };
      }
    ).order;
    expect(settledOrder.lines[0]?.unitPrice).toBe(50_000);
    expect(settledOrder.amount).toBe(10_800_000);

    await page.locator(".drawer-header__close").click();

    await page.getByTestId("purchase-tab-silk").click();
    await expect(page.getByTestId("silk-purchase-table")).toBeVisible();
    await page.screenshot({
      path: path.join(test.info().outputDir, "purchase_app_silk_tab_1920.png"),
      fullPage: true,
    });

    const silkLineRow = page
      .locator(`tr[data-testid^="silk-line-row-"]`)
      .first();
    await expect(silkLineRow).toBeVisible();
    await silkLineRow.locator('input[type="checkbox"]').check();

    const silkCreateBtn = page.getByTestId("silk-create-job-btn");
    await expect(silkCreateBtn).toBeEnabled();
    await silkCreateBtn.click();

    await expect(page.locator(".drawer-panel")).toBeVisible();
    await expect(page.getByTestId("silk-dispatch-submit-btn")).toBeVisible();
    await expect(
      page.locator(".drawer-panel .drawer-header__title"),
    ).toHaveText(`In Thanh Tung ${stamp}`);
    await page.screenshot({
      path: path.join(
        test.info().outputDir,
        "purchase_drawer_silk_dispatch_1920.png",
      ),
      fullPage: true,
      animations: "disabled",
    });
    await page.getByTestId("silk-dispatch-submit-btn").click();

    await expect(page.getByTestId("silk-purchase-table")).toBeVisible();
    const silkJobRow = page.locator(`tr[data-testid^="silk-job-row-"]`).first();
    await expect(silkJobRow).toBeVisible();

    await silkJobRow.click();
    await expect(page.locator(".drawer-panel")).toBeVisible();
    await expect(page.getByTestId("silk-job-view-status")).toBeVisible();
    await page.screenshot({
      path: path.join(
        test.info().outputDir,
        "purchase_drawer_silk_view_1920.png",
      ),
      fullPage: true,
      animations: "disabled",
    });
    await page.locator(".drawer-header__close").click();

    await page.getByTestId("purchase-tab-stock").click();
    await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
    await page.screenshot({
      path: path.join(test.info().outputDir, "purchase_app_stock_tab_1920.png"),
      fullPage: true,
    });

    await page.getByTestId("filter-unit-select").selectOption("van_phat");
    await page.getByTestId("filter-unit-select").selectOption("may_thoi");
    await page.getByTestId("filter-unit-select").selectOption("all");

    await page.getByTestId("stock-create-po-btn").click();
    await expect(page.locator(".drawer-panel")).toBeVisible();
    await expect(page.getByTestId("po-create-submit-btn")).toBeVisible();
    await page.getByTestId(`po-supplier-chip-${stockSupplierId}`).click();
    await page.getByTestId("po-create-submit-btn").click();

    await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
    const stockRow = page
      .locator(`tr[data-testid^="stock-order-row-"]`)
      .first();
    await expect(stockRow).toBeVisible();

    await page.screenshot({
      path: path.join(test.info().outputDir, "purchase_toolbar_single_row.png"),
      fullPage: true,
    });

    await establishSession(page, ACCOUNTANT);
    await page.goto("/purchase");
    await expect(page).toHaveURL("/purchase");
    await expect(page.getByTestId("purchase-tab-order")).toBeVisible();
  },
);

test(
  "grouped thousands and decimal quantities post exact wire values",
  { tag: ["@P2"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const customerRes = await page.request.post("/api/catalog/partners", {
      data: {
        name: `KH Grouped ${stamp}`,
        fullName: `KH Grouped ${stamp}`,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerRes.status()).toBe(201);
    const { partner: customer } = (await customerRes.json()) as {
      partner: { id: string };
    };

    const supplier = {
      id: await ensureCatalogSupplier(page, "TRANG TÍN", "printed_film"),
    };
    const stockSupplierId = await ensureCatalogSupplier(page, "SUNGDO");

    const materialRes = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Mang Grouped ${stamp}`,
        fullName: `Mang Grouped ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(materialRes.status()).toBe(201);
    const { material } = (await materialRes.json()) as {
      material: { id: string };
    };

    const productRes = await page.request.post("/api/catalog/products", {
      data: {
        name: `Tui don Grouped ${stamp}`,
        fullName: `Tui don Grouped ${stamp}`,
        productGroup: "single_film_pouch",
        printType: "silk_screen",
        pouchStyle: "flat_open_bag",
        sealType: "back_center",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: "240",
        widthMm: "160",
        thicknessMic: "60",
        sellingPrice: "45000",
      },
    });
    expect(productRes.status()).toBe(201);
    const { product } = (await productRes.json()) as {
      product: { id: string };
    };

    await page.request.post(`/api/catalog/products/${product.id}/bom`, {
      data: { lines: [{ materialId: material.id, quantity: "1", unit: "kg" }] },
    });

    const orderRes = await page.request.post("/api/sales/orders", {
      data: {
        customerId: customer.id,
        brand: `Hieu Grouped ${stamp}`,
        orderType: "new_print",
        designFileKey: "design/test-grouped.png",
        lines: [
          {
            productId: product.id,
            productName: `Tui don Grouped ${stamp}`,
            quantity: "1500",
            unitPrice: "45000",
          },
        ],
      },
    });
    expect(orderRes.status()).toBe(201);
    const { order: salesOrder } = (await orderRes.json()) as {
      order: { id: string };
    };

    const confirmRes = await page.request.post(
      `/api/sales/orders/${salesOrder.id}/confirm`,
    );
    expect(confirmRes.status()).toBe(200);

    await test.step("grouped receive: typing 1.000 posts wire 1000", async () => {
      await page.goto("/purchase");
      const needRow = page.getByTestId(`need-row-${salesOrder.id}`);
      await expect(needRow).toBeVisible();
      await needRow.getByTestId("need-create-po-btn").click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await page.getByTestId(`po-supplier-chip-${supplier.id}`).click();
      await page.getByTestId("po-create-submit-btn").click();

      await expect(page.getByTestId("order-purchase-table")).toBeVisible();
      const poRow = page.locator(`tr[data-testid^="po-row-"]`).first();
      await expect(poRow).toBeVisible();
      const poId =
        (await poRow.getAttribute("data-testid"))?.replace(/^po-row-/, "") ??
        "";
      expect(poId).not.toBe("");

      await poRow.click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await page.getByTestId("po-receive-open-btn").click();
      await expect(page.getByTestId("inline-receive-panel")).toBeVisible();

      const receiveInput = page
        .locator('input[data-testid^="receive-qty-input-"]')
        .first();
      await receiveInput.fill("1.000");
      await expect(receiveInput).toHaveValue("1.000");

      const [posted] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
              `/api/purchase/orders/${poId}/receipts` &&
            response.request().method() === "POST",
        ),
        page.getByTestId("receive-submit-btn").click(),
      ]);
      expect(posted.status()).toBe(201);
      const postedBody = (await posted.request().postDataJSON()) as {
        lines: Array<{ quantity: number }>;
      };
      expect(postedBody.lines[0]?.quantity).toBe(1000);
      await expect(page.getByTestId("po-view-status")).toContainText(
        "Nhận một phần",
      );

      const reread = await page.request.get(`/api/purchase/orders/${poId}`);
      expect(reread.status()).toBe(200);
      const { order: stored } = (await reread.json()) as {
        order: { lines: Array<{ quantity: number; received: number }> };
      };
      expect(stored.lines.reduce((sum, line) => sum + line.received, 0)).toBe(
        1000,
      );
      await page.locator(".drawer-header__close").click();
    });

    await test.step("decimal stock quantity: typing 1.200,5 posts wire 1200.5", async () => {
      await page.getByTestId("purchase-tab-stock").click();
      await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
      await page.getByTestId("stock-create-po-btn").click();
      await expect(page.locator(".drawer-panel")).toBeVisible();

      await page.getByTestId(`po-supplier-chip-${stockSupplierId}`).click();

      const qtyInput = page.getByTestId("po-line-qty-0");
      await qtyInput.fill("1.200,5");
      await expect(qtyInput).toHaveValue("1.200,5");

      const [created] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/purchase/orders" &&
            response.request().method() === "POST",
        ),
        page.getByTestId("po-create-submit-btn").click(),
      ]);
      expect(created.status()).toBe(201);
      const createdBody = (await created.request().postDataJSON()) as {
        lines: Array<{ quantity: number }>;
      };
      expect(createdBody.lines[0]?.quantity).toBe(1200.5);
    });
  },
);

test(
  "PO order-driven create-receive-reload-reread: stored supplier/line/status survive a fresh load",
  { tag: ["@P2"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const customerRes = await page.request.post("/api/catalog/partners", {
      data: {
        name: `KH Reread ${stamp}`,
        fullName: `KH Reread ${stamp}`,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerRes.status()).toBe(201);
    const { partner: customer } = (await customerRes.json()) as {
      partner: { id: string };
    };

    const supplier = {
      id: await ensureCatalogSupplier(page, "TRANG TÍN", "printed_film"),
    };

    const materialRes = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Mang Reread ${stamp}`,
        fullName: `Mang Reread ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(materialRes.status()).toBe(201);
    const { material } = (await materialRes.json()) as {
      material: { id: string };
    };

    const productRes = await page.request.post("/api/catalog/products", {
      data: {
        name: `Tui don Reread ${stamp}`,
        fullName: `Tui don Reread ${stamp}`,
        productGroup: "single_film_pouch",
        printType: "silk_screen",
        pouchStyle: "flat_open_bag",
        sealType: "back_center",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: "240",
        widthMm: "160",
        thicknessMic: "60",
        sellingPrice: "45000",
      },
    });
    expect(productRes.status()).toBe(201);
    const { product } = (await productRes.json()) as {
      product: { id: string };
    };

    await page.request.post(`/api/catalog/products/${product.id}/bom`, {
      data: { lines: [{ materialId: material.id, quantity: "1", unit: "kg" }] },
    });

    const orderRes = await page.request.post("/api/sales/orders", {
      data: {
        customerId: customer.id,
        brand: `Hieu Reread ${stamp}`,
        orderType: "new_print",
        designFileKey: "design/test-reread.png",
        lines: [
          {
            productId: product.id,
            productName: `Tui don Reread ${stamp}`,
            quantity: "500",
            unitPrice: "45000",
          },
        ],
      },
    });
    expect(orderRes.status()).toBe(201);
    const { order: salesOrder } = (await orderRes.json()) as {
      order: { id: string };
    };

    const confirmRes = await page.request.post(
      `/api/sales/orders/${salesOrder.id}/confirm`,
    );
    expect(confirmRes.status()).toBe(200);

    let poId = "";
    await test.step("director creates the PO from the sales need through the UI", async () => {
      await page.goto("/purchase");
      const needRow = page.getByTestId(`need-row-${salesOrder.id}`);
      await expect(needRow).toBeVisible();
      await needRow.getByTestId("need-create-po-btn").click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await page.getByTestId(`po-supplier-chip-${supplier.id}`).click();
      const [created] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/purchase/orders" &&
            response.request().method() === "POST",
        ),
        page.getByTestId("po-create-submit-btn").click(),
      ]);
      expect(created.status()).toBe(201);
      const poRow = page.locator(`tr[data-testid^="po-row-"]`).first();
      await expect(poRow).toBeVisible();
      await expect(poRow).toContainText("TRANG TÍN");
      poId =
        (await poRow.getAttribute("data-testid"))?.replace(/^po-row-/, "") ??
        "";
      expect(poId).not.toBe("");
      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "purchase-reread-created-1920.png",
        ),
        fullPage: false,
      });
    });

    await test.step("director posts a partial receipt through the UI (one-step Nhập kho) -> Nhận một phần", async () => {
      await page.locator(`tr[data-testid="po-row-${poId}"]`).click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await expect(page.getByTestId("po-view-status")).toHaveText("Đã đặt");
      await page.getByTestId("po-receive-open-btn").click();
      await expect(page.getByTestId("inline-receive-panel")).toBeVisible();
      const receiveInput = page
        .locator('input[data-testid^="receive-qty-input-"]')
        .first();
      await receiveInput.fill("400");
      const [posted] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
              `/api/purchase/orders/${poId}/receipts` &&
            response.request().method() === "POST",
        ),
        page.getByTestId("receive-submit-btn").click(),
      ]);
      expect(posted.status()).toBe(201);
      await expect(page.getByTestId("po-view-status")).toHaveText(
        "Nhận một phần",
      );
      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "purchase-reread-received-1920.png",
        ),
        fullPage: false,
      });
    });

    await test.step("reload re-reads the stored PO: row, drawer, and storage agree", async () => {
      await page.reload();
      const poRow = page.locator(`tr[data-testid="po-row-${poId}"]`);
      await expect(poRow).toBeVisible();
      await expect(poRow).toContainText("TRANG TÍN");
      await expect(poRow).toContainText("Nhận một phần");
      await poRow.click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await expect(page.getByTestId("po-view-status")).toHaveText(
        "Nhận một phần",
      );
      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "purchase-reread-reloaded-1920.png",
        ),
        fullPage: false,
      });

      const reread = await page.request.get(`/api/purchase/orders/${poId}`);
      expect(reread.status()).toBe(200);
      const { order: stored } = (await reread.json()) as {
        order: {
          code: string;
          state: string;
          lines: Array<{ quantity: number; received: number }>;
        };
      };
      expect(stored.code).toMatch(/^PO-\d{4}-\d{3}$/);
      expect(stored.state).toBe("partial_receipt");
      expect(stored.lines.reduce((sum, line) => sum + line.quantity, 0)).toBe(
        500,
      );
      expect(stored.lines.reduce((sum, line) => sum + line.received, 0)).toBe(
        400,
      );
    });
  },
);

test(
  "a silk job prices a stocked pouch by size class and its return writes off with an ex-VAT payable",
  { tag: ["@R1", "@R3", "@R4", "@R5", "@R6"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    await establishSession(page, DIRECTOR);
    const silkResponse = await page.request.post("/api/catalog/partners", {
      data: {
        name: `In Thanh Tung ${stamp}`,
        fullName: `In Thanh Tung ${stamp}`,
        roles: ["supplier"],
        supplierKind: "silk",
        supplierPaymentMode: "credit",
      },
    });
    expect(silkResponse.status()).toBe(201);

    const customerResponse = await page.request.post("/api/catalog/partners", {
      data: {
        name: `KH in lua ${stamp}`,
        fullName: `KH in lua ${stamp}`,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerResponse.status()).toBe(201);
    const customerId = (
      (await customerResponse.json()) as { partner: { id: string } }
    ).partner.id;

    const filmResponse = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Mang in lua ${stamp}`,
        fullName: `Mang in lua ${stamp}`,
        group: "film",
        unit: "meter",
      },
    });
    expect(filmResponse.status()).toBe(201);
    const filmMaterialId = (
      (await filmResponse.json()) as { material: { id: string } }
    ).material.id;

    const sizes = [
      { sizeClass: "small", colour: "red", silkPrice: 800 },
      { sizeClass: "medium", colour: "yellow", silkPrice: 900 },
      { sizeClass: "large", colour: "blue", silkPrice: 1000 },
    ] as const;

    const lines: {
      productId: string;
      productName: string;
      salesLineId: string;
    }[] = [];
    for (const size of sizes) {
      const productName = `Tui in lua ${size.sizeClass} ${stamp}`;
      const productResponse = await page.request.post("/api/catalog/products", {
        data: {
          name: productName,
          fullName: productName,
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
          sizeClass: size.sizeClass,
          colour: size.colour,
          silkPrintPrice: size.silkPrice,
          sellingPrice: "9400",
        },
      });
      expect(productResponse.status()).toBe(201);
      const productId = (
        (await productResponse.json()) as { product: { id: string } }
      ).product.id;

      const bom = await page.request.post(
        `/api/catalog/products/${productId}/bom`,
        {
          data: {
            lines: [
              { materialId: filmMaterialId, quantity: "0.05", unit: "meter" },
            ],
          },
        },
      );
      expect(bom.status()).toBe(200);

      const adjust = await page.request.post("/api/inventory/adjust", {
        data: {
          itemId: productId,
          warehouse: "van_phat",
          actualQuantity: 100,
          note: `Seed ${stamp}`,
        },
      });
      expect(adjust.status()).toBe(201);

      const orderResponse = await page.request.post("/api/sales/orders", {
        data: {
          customerId,
          brand: `In lua ${stamp}`,
          orderType: "new_print",
          designFileKey: `design/silk-${size.sizeClass}.png`,
          lines: [{ productId, quantity: 100, unitPrice: 9400 }],
        },
      });
      expect(orderResponse.status()).toBe(201);
      const orderId = (
        (await orderResponse.json()) as { order: { id: string } }
      ).order.id;
      const confirmed = await page.request.post(
        `/api/sales/orders/${orderId}/confirm`,
      );
      expect(confirmed.status()).toBe(200);
      const detail = (await (
        await page.request.get(`/api/sales/orders/${orderId}`)
      ).json()) as {
        order: { lines: { id: string }[] };
      };
      const salesLineId = detail.order.lines[0]?.id ?? "";
      expect(salesLineId).not.toBe("");
      lines.push({ productId, productName, salesLineId });
    }

    const kgName = `Tui mang in ${stamp}`;
    const kgProductResponse = await page.request.post("/api/catalog/products", {
      data: {
        name: kgName,
        fullName: kgName,
        productGroup: "single_film_pouch",
        printType: "silk_screen",
        pouchStyle: "flat_open_bag",
        sealType: "back_center",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: "240",
        widthMm: "160",
        thicknessMic: "60",
        sellingPrice: "60000",
      },
    });
    expect(kgProductResponse.status()).toBe(201);
    const kgProductId = (
      (await kgProductResponse.json()) as { product: { id: string } }
    ).product.id;

    const kgAdjust = await page.request.post("/api/inventory/adjust", {
      data: {
        itemId: kgProductId,
        warehouse: "van_phat",
        actualQuantity: 50,
        note: `Seed ${stamp}`,
      },
    });
    expect(kgAdjust.status()).toBe(201);

    const kgOrderResponse = await page.request.post("/api/sales/orders", {
      data: {
        customerId,
        brand: `In lua ${stamp}`,
        orderType: "new_print",
        designFileKey: `design/silk-kg-${stamp}.png`,
        lines: [{ productId: kgProductId, quantity: 50, unitPrice: 60_000 }],
      },
    });
    expect(kgOrderResponse.status()).toBe(201);
    const kgOrderId = (
      (await kgOrderResponse.json()) as { order: { id: string } }
    ).order.id;
    expect(
      (
        await page.request.post(`/api/sales/orders/${kgOrderId}/confirm`)
      ).status(),
    ).toBe(200);
    const kgDetail = (await (
      await page.request.get(`/api/sales/orders/${kgOrderId}`)
    ).json()) as {
      order: { lines: { id: string }[] };
    };
    const kgSalesLineId = kgDetail.order.lines[0]?.id ?? "";
    expect(kgSalesLineId).not.toBe("");

    await page.goto("/purchase");
    await page.getByTestId("purchase-tab-silk").click();
    await expect(page.getByTestId("silk-purchase-table")).toBeVisible();

    const queueRows = page.locator('tr[data-testid^="silk-line-row-"]');
    for (const line of [
      ...lines.map((entry) => entry.salesLineId),
      kgSalesLineId,
    ]) {
      await expect(
        page.locator(`tr[data-testid="silk-line-row-${line}"]`),
      ).toBeVisible();
    }
    await expect(queueRows.first()).toHaveAttribute(
      "data-testid",
      `silk-line-row-${kgSalesLineId}`,
    );
    await expect(queueRows.first()).toContainText(kgName);
    await expect(
      page.getByTestId("silk-purchase-table").locator("thead th"),
    ).toHaveCount(8);
    await expect(queueRows.first().locator("td")).toHaveCount(8);
    await expect(queueRows.first()).toContainText("50 kg");
    await expect(page.getByTestId("filter-unit-select")).toHaveCount(0);

    for (const line of lines) {
      await page.getByLabel(`Chọn ${line.productName}`).check();
    }
    await page.getByLabel(`Chọn ${kgName}`).check();
    await page.getByTestId("silk-create-job-btn").click();
    await expect(page.locator(".drawer-panel")).toBeVisible();
    await page.getByTestId(`silk-line-price-${kgSalesLineId}`).fill("45000");

    const [dispatched] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/purchase/print-jobs" &&
          response.request().method() === "POST",
      ),
      page.getByTestId("silk-dispatch-submit-btn").click(),
    ]);
    expect(dispatched.status()).toBe(201);
    const job = (
      (await dispatched.json()) as {
        printJob: {
          id: string;
          lines: {
            id: string;
            unit: string;
            unitPrice: number | null;
            sent: number;
          }[];
        };
      }
    ).printJob;

    expect(
      job.lines
        .map((line) => line.unitPrice ?? 0)
        .sort((left, right) => left - right),
    ).toEqual([800, 900, 1000, 45_000]);

    const largeLine = job.lines.find((line) => line.unitPrice === 1000);
    const kgLine = job.lines.find((line) => line.unit === "kg");
    if (largeLine === undefined)
      throw new Error("the large silk line must be on the job");
    if (kgLine === undefined)
      throw new Error("the kilogram silk line must be on the job");

    const overReturn = await page.request.post(
      `/api/purchase/print-jobs/${job.id}/return`,
      {
        data: { lines: [{ lineId: largeLine.id, returned: 100, damaged: 10 }] },
      },
    );
    expect(overReturn.status()).toBe(400);
    expect(((await overReturn.json()) as { error?: string }).error).toBe(
      "invalid_return_qty",
    );

    const zeroReturn = await page.request.post(
      `/api/purchase/print-jobs/${job.id}/return`,
      {
        data: { lines: [{ lineId: largeLine.id, returned: 0, damaged: 0 }] },
      },
    );
    expect(zeroReturn.status()).toBe(400);
    expect(((await zeroReturn.json()) as { error?: string }).error).toBe(
      "invalid_return_qty",
    );

    await page.goto("/purchase");
    await page.getByTestId("purchase-tab-silk").click();
    await page.locator(`tr[data-testid="silk-job-row-${job.id}"]`).click();
    await expect(page.getByTestId("silk-job-view-status")).toBeVisible();
    await page.getByTestId("silk-return-btn").click();
    for (const line of job.lines) {
      await page
        .getByTestId(`silk-return-input-${line.id}`)
        .fill(line.id === largeLine.id ? "90" : "0");
    }
    await page.getByTestId(`silk-damaged-input-${largeLine.id}`).fill("10");

    const [firstReturn] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname ===
            `/api/purchase/print-jobs/${job.id}/return` &&
          response.request().method() === "POST",
      ),
      page.getByTestId("silk-return-confirm-btn").click(),
    ]);
    expect(firstReturn.status()).toBe(200);

    const afterFirst = (await (
      await page.request.get(`/api/purchase/print-jobs/${job.id}`)
    ).json()) as {
      printJob: {
        state: string;
        lines: { id: string; returned: number; damaged: number }[];
      };
    };
    expect(afterFirst.printJob.state).toBe("partial");
    const untouched = afterFirst.printJob.lines.find(
      (line) => line.id === kgLine.id,
    );
    expect([untouched?.returned, untouched?.damaged]).toEqual([0, 0]);

    await page.getByTestId("silk-return-btn").click();
    for (const line of job.lines) {
      const remaining =
        line.id === largeLine.id ? "0" : line.id === kgLine.id ? "40" : "100";
      await page.getByTestId(`silk-return-input-${line.id}`).fill(remaining);
    }
    await page.getByTestId(`silk-damaged-input-${kgLine.id}`).fill("5");

    const [returned] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname ===
            `/api/purchase/print-jobs/${job.id}/return` &&
          response.request().method() === "POST",
      ),
      page.getByTestId("silk-return-confirm-btn").click(),
    ]);
    expect(returned.status()).toBe(200);

    const settled = (await (
      await page.request.get(`/api/purchase/print-jobs/${job.id}`)
    ).json()) as {
      printJob: {
        payable: number;
        lines: { returned: number; damaged: number; unitPrice: number }[];
      };
    };
    expect(settled.printJob.payable).toBe(2_060_000);

    await page.locator(".drawer-header__close").click();
    await page.getByTestId("purchase-tab-silk").click();
    await expect(
      page.locator(`tr[data-testid="silk-job-row-${job.id}"]`),
    ).toContainText("2.060.000");

    const stock = (await (
      await page.request.get("/api/inventory/stock-balance?period=all")
    ).json()) as {
      rows: { id: string; warehouse: string; closingQuantity: number }[];
    };
    const largeProduct = lines[2];
    if (largeProduct === undefined)
      throw new Error("the large product must exist");
    const closingOf = (itemId: string): number | undefined =>
      stock.rows.find(
        (row) => row.id === itemId && row.warehouse === "van_phat",
      )?.closingQuantity;
    expect(closingOf(largeProduct.productId)).toBe(90);
    expect(closingOf(kgProductId)).toBe(45);

    const card = (await (
      await page.request.get(
        `/api/inventory/stock-card/${largeProduct.productId}?warehouse=van_phat`,
      )
    ).json()) as { rows: { move: string; quantity: number }[] };
    expect(
      card.rows
        .filter((row) => row.move === "print_writeoff")
        .map((row) => row.quantity),
    ).toEqual([-10]);

    const kgCard = (await (
      await page.request.get(
        `/api/inventory/stock-card/${kgProductId}?warehouse=van_phat`,
      )
    ).json()) as { rows: { move: string; quantity: number }[] };
    expect(
      kgCard.rows
        .filter((row) => row.move === "print_writeoff")
        .map((row) => row.quantity),
    ).toEqual([-5]);
  },
);

test(
  "a silk job prints one A5 dispatch slip without money on it",
  { tag: ["@R2"] },
  async ({ page, request }, testInfo) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    await establishSession(page, DIRECTOR);

    const silkResponse = await page.request.post("/api/catalog/partners", {
      data: {
        name: `In Thanh Tung ${stamp}`,
        fullName: `In Thanh Tung ${stamp}`,
        roles: ["supplier"],
        supplierKind: "silk",
        supplierPaymentMode: "credit",
      },
    });
    expect(silkResponse.status()).toBe(201);

    const customerResponse = await page.request.post("/api/catalog/partners", {
      data: {
        name: `KH A5 ${stamp}`,
        fullName: `KH A5 ${stamp}`,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerResponse.status()).toBe(201);
    const customerId = (
      (await customerResponse.json()) as { partner: { id: string } }
    ).partner.id;

    const pouchName = `Tui A5 ${stamp}`;
    const pouchSpec = `Màng PET 12mic in 8 màu ${stamp}`;
    const pouchResponse = await page.request.post("/api/catalog/products", {
      data: {
        name: pouchName,
        fullName: pouchName,
        materialSpec: pouchSpec,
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
      },
    });
    expect(pouchResponse.status()).toBe(201);
    const pouchId = (
      (await pouchResponse.json()) as { product: { id: string } }
    ).product.id;

    const materialResponse = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Mang A5 ${stamp}`,
        fullName: `Mang A5 ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(materialResponse.status()).toBe(201);
    const materialId = (
      (await materialResponse.json()) as { material: { id: string } }
    ).material.id;
    const pouchBom = await page.request.post(
      `/api/catalog/products/${pouchId}/bom`,
      {
        data: { lines: [{ materialId, quantity: "1", unit: "kg" }] },
      },
    );
    expect(pouchBom.status()).toBe(200);

    const seedPouch = await page.request.post("/api/inventory/adjust", {
      data: {
        itemId: pouchId,
        warehouse: "van_phat",
        actualQuantity: 60,
        note: `Seed ${stamp}`,
      },
    });
    expect(seedPouch.status()).toBe(201);

    const pouchOrderResponse = await page.request.post("/api/sales/orders", {
      data: {
        customerId,
        brand: `In A5 ${stamp}`,
        orderType: "new_print",
        designFileKey: `design/silk-a5-pouch-${stamp}.png`,
        lines: [{ productId: pouchId, quantity: 60, unitPrice: 9400 }],
      },
    });
    expect(pouchOrderResponse.status()).toBe(201);
    const pouchOrderId = (
      (await pouchOrderResponse.json()) as { order: { id: string } }
    ).order.id;
    expect(
      (
        await page.request.post(`/api/sales/orders/${pouchOrderId}/confirm`)
      ).status(),
    ).toBe(200);
    const pouchDetail = (await (
      await page.request.get(`/api/sales/orders/${pouchOrderId}`)
    ).json()) as { order: { lines: { id: string }[] } };
    const pouchSalesLineId = pouchDetail.order.lines[0]?.id ?? "";
    expect(pouchSalesLineId).not.toBe("");

    const filmName = `Tui mang A5 ${stamp}`;
    const filmResponse = await page.request.post("/api/catalog/products", {
      data: {
        name: filmName,
        fullName: filmName,
        productGroup: "single_film_pouch",
        printType: "silk_screen",
        pouchStyle: "flat_open_bag",
        sealType: "back_center",
        closure: "open",
        features: [],
        handleType: "none",
        lengthMm: "240",
        widthMm: "160",
        thicknessMic: "60",
        sellingPrice: "60000",
      },
    });
    expect(filmResponse.status()).toBe(201);
    const filmProductId = (
      (await filmResponse.json()) as { product: { id: string } }
    ).product.id;

    const seedFilm = await page.request.post("/api/inventory/adjust", {
      data: {
        itemId: filmProductId,
        warehouse: "van_phat",
        actualQuantity: 25,
        note: `Seed ${stamp}`,
      },
    });
    expect(seedFilm.status()).toBe(201);

    const filmOrderResponse = await page.request.post("/api/sales/orders", {
      data: {
        customerId,
        brand: `In A5 ${stamp}`,
        orderType: "new_print",
        designFileKey: `design/silk-a5-film-${stamp}.png`,
        lines: [{ productId: filmProductId, quantity: 25, unitPrice: 60_000 }],
      },
    });
    expect(filmOrderResponse.status()).toBe(201);
    const filmOrderId = (
      (await filmOrderResponse.json()) as { order: { id: string } }
    ).order.id;
    expect(
      (
        await page.request.post(`/api/sales/orders/${filmOrderId}/confirm`)
      ).status(),
    ).toBe(200);
    const filmDetail = (await (
      await page.request.get(`/api/sales/orders/${filmOrderId}`)
    ).json()) as { order: { lines: { id: string }[] } };
    const filmSalesLineId = filmDetail.order.lines[0]?.id ?? "";
    expect(filmSalesLineId).not.toBe("");

    await page.goto("/purchase");
    await page.getByTestId("purchase-tab-silk").click();
    await expect(page.getByTestId("silk-purchase-table")).toBeVisible();
    await page.getByLabel(`Chọn ${pouchName}`).check();
    await page.getByLabel(`Chọn ${filmName}`).check();
    await page.getByTestId("silk-create-job-btn").click();
    await expect(page.locator(".drawer-panel")).toBeVisible();
    await page.getByTestId(`silk-line-price-${filmSalesLineId}`).fill("45000");

    const [dispatched] = await Promise.all([
      page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/purchase/print-jobs" &&
          response.request().method() === "POST",
      ),
      page.getByTestId("silk-dispatch-submit-btn").click(),
    ]);
    expect(dispatched.status()).toBe(201);
    const job = (
      (await dispatched.json()) as {
        printJob: {
          id: string;
          code: string;
          lines: {
            id: string;
            salesOrderCode: string | null;
            unit: "piece" | "kg";
            sent: number;
            unitPrice: number | null;
          }[];
        };
      }
    ).printJob;
    expect(job.lines).toHaveLength(2);

    await page.goto("/purchase");
    await page.getByTestId("purchase-tab-silk").click();
    await page.locator(`tr[data-testid="silk-job-row-${job.id}"]`).click();
    await expect(page.getByTestId("silk-job-view-status")).toBeVisible();
    await expect(
      page.locator(".purchase-drawer-lines-table"),
    ).not.toContainText(pouchSpec);

    await page.getByTestId("drawer-print-preview").click();
    const modal = page.getByTestId("pdf-preview-modal");
    await expect(modal).toBeVisible();
    const previewPage = modal.getByTestId("pdf-preview-page").first();
    await expect(previewPage).toBeVisible({ timeout: 60_000 });
    await expect(previewPage).toHaveClass(/pdf-preview-page--a5-landscape/);
    await expect(modal.locator(".pdf-preview-toolbar__title")).toContainText(
      "PHIẾU GIAO HÀNG GIA CÔNG",
    );
    await expect(modal.locator(".pdf-preview-toolbar__meta")).toContainText(
      job.code,
    );
    const svgBox = await previewPage.locator("svg").first().boundingBox();
    expect(svgBox).not.toBeNull();
    expect(svgBox!.width).toBeGreaterThan(0);
    expect(svgBox!.height).toBeGreaterThan(0);

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      modal.getByTestId("pdf-preview-download").click(),
    ]);
    const suggested = download.suggestedFilename();
    expect(suggested).toMatch(/^IN-.+-phieu-giao-hang-gia-cong\.pdf$/);
    expect(suggested).toBe(`${job.code}-phieu-giao-hang-gia-cong.pdf`);
    const pdfFile = testInfo.outputPath(suggested);
    await download.saveAs(pdfFile);
    const pdfBytes = readFileSync(pdfFile);
    expect(pdfBytes.subarray(0, 8).toString("latin1")).toBe("%PDF-1.7");
    expect(pdfBytes.length).toBeGreaterThan(2048);

    const pdfDoc = await PDFDocument.load(pdfBytes);
    expect(pdfDoc.getPageCount()).toBe(1);
    const firstPage = pdfDoc.getPage(0);
    expect([
      Math.round(firstPage.getWidth()),
      Math.round(firstPage.getHeight()),
    ]).toEqual([595, 420]);

    const jobDetailRes = await page.request.get(
      `/api/purchase/print-jobs/${job.id}`,
    );
    expect(jobDetailRes.status()).toBe(200);
    const jobView = ((await jobDetailRes.json()) as { printJob: PrintJobView })
      .printJob;
    const spec = printJobPdfSpec(jobView);
    const typstSource = buildTypstDocument(spec, null);

    expect(typstSource).toContain(escapeTypst(job.code));
    expect(typstSource).toContain(escapeTypst(pouchSpec));
    const number = new Intl.NumberFormat("vi-VN");
    const money = (value: number) => `${number.format(value)} đ`;
    for (const line of job.lines) {
      if (line.salesOrderCode === null)
        throw new Error("a dispatch line must name its sales order");
      if (line.unitPrice === null)
        throw new Error("a dispatch line must carry its silk price");
      expect(typstSource).toContain(escapeTypst(line.salesOrderCode));
      expect(typstSource).toContain(line.unit === "kg" ? "kg" : "túi");
      expect(typstSource).toContain(escapeTypst(number.format(line.sent)));
      expect(typstSource).not.toContain(money(line.unitPrice));
    }
    expect(typstSource).not.toContain("Còn phải trả");
    expect(typstSource).not.toContain(" đ");

    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    await expect(page.getByTestId("silk-job-view-status")).toBeVisible();
  },
);
