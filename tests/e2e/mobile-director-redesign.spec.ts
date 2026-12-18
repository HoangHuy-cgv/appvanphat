import { Buffer } from "node:buffer";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";

import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Browser,
  type Page,
} from "./fixture.ts";

const DIRECTOR = "0901000003";
const ACCOUNTANT = "0901000002";
const SALES = "0901000004";

type Reply = Record<string, unknown> & { status: number; error?: string };

async function api(
  page: Page,
  method: string,
  url: string,
  data?: unknown,
): Promise<Reply> {
  const response = await page.request.fetch(url, {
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

async function newPage(
  browser: Browser,
  phone: string,
  options?: { viewport: { width: number; height: number }; isMobile: boolean },
): Promise<Page> {
  const context = await browser.newContext(options ?? {});
  const page = await context.newPage();
  await establishSession(page, phone);
  return page;
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.MOBILE_SCREENSHOT_DIR ?? test.info().outputDir;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

async function expectNoOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow, `${label}: horizontal overflow`).toBeLessThanOrEqual(1);
}

async function expectDrawerFit(page: Page, label: string): Promise<void> {
  const fit = await page.locator(".drawer-panel").evaluate((panel) => ({
    scrollWidth: panel.scrollWidth,
    clientWidth: panel.clientWidth,
  }));
  expect(
    fit.scrollWidth,
    `${label}: drawer horizontal overflow`,
  ).toBeLessThanOrEqual(fit.clientWidth + 1);
}

async function supplierWithFilm(
  page: Page,
  stamp: number,
  metres: number,
): Promise<{ filmId: string }> {
  const supplier = await api(page, "POST", "/api/catalog/partners", {
    name: `NCC màng ${stamp}`,
    fullName: `NCC màng ${stamp}`,
    roles: ["supplier"],
    supplierKind: "material",
    supplierPaymentMode: "credit",
  });
  expect(supplier.status).toBe(201);
  const supplierId = must(
    supplier.partner as { id: string } | undefined,
    "supplier",
  ).id;
  const film = await api(page, "POST", "/api/catalog/materials", {
    name: `Màng PET ${stamp}`,
    fullName: `Màng PET ${stamp}`,
    group: "film",
    unit: "meter",
  });
  expect(film.status).toBe(201);
  const filmId = must(film.material as { id: string } | undefined, "film").id;
  const purchase = await api(page, "POST", "/api/purchase/orders", {
    origin: "stock",
    supplierId,
    lines: [
      {
        kind: "plain_film",
        materialId: filmId,
        quantity: metres,
        unitPrice: 50_000,
      },
    ],
  });
  expect(purchase.status).toBe(201);
  const purchaseId = must(
    purchase.order as { id: string } | undefined,
    "purchase",
  ).id;
  const purchaseDetail = await api(
    page,
    "GET",
    `/api/purchase/orders/${purchaseId}`,
  );
  expect(purchaseDetail.status).toBe(200);
  const purchaseLineId = must(
    (purchaseDetail.order as { lines: { id: string }[] }).lines[0]?.id,
    "purchase line",
  );
  const receipt = await api(
    page,
    "POST",
    `/api/purchase/orders/${purchaseId}/receipts`,
    { lines: [{ lineId: purchaseLineId, quantity: metres }] },
  );
  expect(receipt.status).toBe(201);
  return { filmId };
}

test(
  "mobile director-first redesign: overview, Duyệt chi, production floor, read-only lock, and desktop regression",
  { tag: ["@MOBILE"] },
  async ({ browser, request }) => {
    test.setTimeout(420_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR);
    const employees = await api(director, "GET", "/api/access/employees");
    const sellerId = must(
      (employees.employees as { id: string; phone: string }[]).find(
        (entry) => entry.phone === SALES,
      ),
    ).id;

    const designBase64 = await director.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 220;
      const ctx = canvas.getContext("2d");
      if (ctx === null) return "";
      ctx.fillStyle = "#f4ead5";
      ctx.fillRect(0, 0, 320, 220);
      ctx.fillStyle = "#1f6f43";
      ctx.fillRect(24, 24, 272, 172);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 30px sans-serif";
      ctx.fillText("BAO BI", 98, 102);
      ctx.fillText("VAN PHAT", 78, 146);
      return canvas.toDataURL("image/png").split(",")[1] ?? "";
    });
    const pngBuffer = Buffer.from(designBase64, "base64");
    const designResponse = await director.request.post(
      "/api/sales/uploads/design-file",
      {
        headers: { "content-type": "image/png" },
        data: pngBuffer,
      },
    );
    expect(designResponse.status()).toBe(201);
    const designKey = must(
      ((await designResponse.json()) as { key: string }).key,
    );

    const { filmId } = await supplierWithFilm(director, stamp, 6000);
    const scrapMaterial = await api(
      director,
      "POST",
      "/api/catalog/materials",
      {
        name: `Màng ghép phế ${stamp}`,
        fullName: `Màng ghép phế ${stamp}`,
        group: "scrap",
        kind: "laminated_film",
        unit: "kg",
      },
    );
    expect(scrapMaterial.status).toBe(201);

    const productionCustomer = await api(
      director,
      "POST",
      "/api/catalog/partners",
      {
        name: `Khách SX ${stamp}`,
        fullName: `Khách SX ${stamp}`,
        roles: ["customer"],
        customerPaymentMode: "credit",
        salespersonId: sellerId,
      },
    );
    expect(productionCustomer.status).toBe(201);
    const productionCustomerId = must(
      productionCustomer.partner as { id: string } | undefined,
      "production customer",
    ).id;

    const productionProductName = `Túi vòi ${stamp}`;
    const productionProduct = await api(
      director,
      "POST",
      "/api/catalog/products",
      {
        name: productionProductName,
        fullName: productionProductName,
        productGroup: "laminated_pouch",
        printType: "rotogravure",
        pouchStyle: "stand_up_pouch",
        sealType: "none",
        closure: "spout",
        features: [],
        handleType: "none",
        lengthMm: "240",
        widthMm: "160",
        thicknessMic: "80",
        bottomGussetMm: "40",
        cutPitchMm: "100",
        sellingPrice: "5000",
        customerId: productionCustomerId,
      },
    );
    expect(productionProduct.status).toBe(201);
    const productionProductId = must(
      productionProduct.product as { id: string } | undefined,
      "production product",
    ).id;
    const bom = await api(
      director,
      "POST",
      `/api/catalog/products/${productionProductId}/bom`,
      { lines: [{ materialId: filmId, quantity: "1.2" }] },
    );
    expect(bom.status).toBe(200);

    const productionOrderReply = await api(
      director,
      "POST",
      "/api/sales/orders",
      {
        customerId: productionCustomerId,
        orderType: "new_print",
        designFileKey: designKey,
        note: "Giao gấp trong tuần",
        lines: [
          {
            productId: productionProductId,
            quantity: 1000,
            unitPrice: 5000,
          },
        ],
      },
    );
    expect(productionOrderReply.status).toBe(201);
    const productionOrder = productionOrderReply.order as {
      id: string;
      code: string;
      lines: { id: string }[];
    };
    expect(
      (
        await api(
          director,
          "POST",
          `/api/sales/orders/${productionOrder.id}/confirm`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await api(
          director,
          "POST",
          `/api/sales/orders/${productionOrder.id}/route`,
          { route: "in_house" },
        )
      ).status,
    ).toBe(200);
    const productionOrderDetail = await api(
      director,
      "GET",
      `/api/sales/orders/${productionOrder.id}`,
    );
    expect(productionOrderDetail.status).toBe(200);
    const productionLineId = must(
      (productionOrderDetail.order as { lines: { id: string }[] }).lines[0]?.id,
      "production line",
    );
    const workOrderReply = await api(
      director,
      "POST",
      "/api/production/orders",
      { origin: "sales", salesOrderLineId: productionLineId },
    );
    expect(workOrderReply.status).toBe(201);
    const workOrder = workOrderReply.order as { id: string; code: string };
    expect(
      (
        await api(
          director,
          "POST",
          `/api/production/orders/${workOrder.id}/approve`,
        )
      ).status,
    ).toBe(200);
    for (const track of ["printedFilm", "plainFilmSlitting", "bottomFilm"]) {
      expect(
        (
          await api(
            director,
            "PATCH",
            `/api/production/orders/${workOrder.id}/material-prep/${track}`,
            { status: "ready" },
          )
        ).status,
      ).toBe(200);
    }
    expect(
      (
        await api(
          director,
          "POST",
          `/api/production/orders/${workOrder.id}/stages/laminate/report`,
          {
            quantity: 100,
            complete: true,
            scrapKind: "laminated_film",
            scrapQuantity: 0,
          },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await api(
          director,
          "POST",
          `/api/production/orders/${workOrder.id}/claim`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await api(
          director,
          "POST",
          `/api/production/orders/${workOrder.id}/pause`,
          { reason: "Chờ màng mới" },
        )
      ).status,
    ).toBe(200);

    const collectCustomer = await api(
      director,
      "POST",
      "/api/catalog/partners",
      {
        name: `Khách thu ${stamp}`,
        fullName: `Khách thu ${stamp}`,
        brands: [`Khách thu ${stamp}`],
        roles: ["customer"],
        customerPaymentMode: "credit",
        salespersonId: sellerId,
      },
    );
    expect(collectCustomer.status).toBe(201);
    const collectCustomerId = must(
      collectCustomer.partner as { id: string } | undefined,
      "collect customer",
    ).id;

    const collectProduct = await api(
      director,
      "POST",
      "/api/catalog/products",
      {
        name: `Túi màng đơn ${stamp}`,
        fullName: `Túi màng đơn ${stamp}`,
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
    expect(collectProduct.status).toBe(201);
    const collectProductId = must(
      collectProduct.product as { id: string } | undefined,
      "collect product",
    ).id;
    expect(
      (
        await api(director, "POST", "/api/inventory/adjust", {
          itemId: collectProductId,
          warehouse: "van_phat",
          actualQuantity: 1000,
          note: "Seed mobile e2e",
        })
      ).status,
    ).toBe(201);
    const collectOrderReply = await api(director, "POST", "/api/sales/orders", {
      customerId: collectCustomerId,
      brand: `Khách thu ${stamp}`,
      note: "Giao đầy đủ một lần",
      lines: [{ productId: collectProductId, quantity: 600, unitPrice: 10000 }],
    });
    expect(collectOrderReply.status).toBe(201);
    const collectOrder = collectOrderReply.order as {
      id: string;
      code: string;
      lines: { id: string }[];
    };
    expect(
      (
        await api(
          director,
          "POST",
          `/api/sales/orders/${collectOrder.id}/confirm`,
        )
      ).status,
    ).toBe(200);
    const collectLineId = must(collectOrder.lines[0], "collect line").id;
    const photoUpload = await director.request.post(
      "/api/inventory/uploads/delivery-photo",
      {
        headers: { "content-type": "image/png" },
        data: pngBuffer,
      },
    );
    expect(photoUpload.status()).toBe(201);
    const photoKey = must(((await photoUpload.json()) as { key: string }).key);
    const deliveryReply = await api(
      director,
      "POST",
      "/api/inventory/deliveries",
      {
        salesOrderId: collectOrder.id,
        lines: [{ lineId: collectLineId, quantity: 600 }],
        photoKey,
        confirm: true,
      },
    );
    expect(deliveryReply.status).toBe(201);

    const accountant = await newPage(browser, ACCOUNTANT);
    const pc1Reply = await api(accountant, "POST", "/api/money/payments", {
      category: "operations",
      account: "cash",
      unit: "van_phat",
      amount: 150000,
      note: "Mua văn phòng phẩm",
    });
    expect(pc1Reply.status).toBe(201);
    const pc1 = must(
      pc1Reply.voucher as
        { id: string; code: string; state: string } | undefined,
      "pc1",
    );
    expect(pc1.state).toBe("unapproved");
    const pc2Reply = await api(accountant, "POST", "/api/money/payments", {
      category: "logistics",
      account: "sacom",
      unit: "van_phat",
      amount: 250000,
      note: "Cước giao hàng",
    });
    expect(pc2Reply.status).toBe(201);
    const pc2 = must(
      pc2Reply.voucher as
        { id: string; code: string; state: string } | undefined,
      "pc2",
    );
    expect(pc2.state).toBe("unapproved");
    await accountant.context().close();

    const salesSetup = await newPage(browser, SALES);
    const draftPt = await api(salesSetup, "POST", "/api/money/vouchers", {
      category: "customer_receipt",
      partnerId: collectCustomerId,
      account: "sacom",
      unit: "van_phat",
      amount: 100000,
      note: "Phiếu thu nháp kiểm tra",
      allocations: [
        {
          referenceType: "sales_order",
          referenceId: collectOrder.id,
          allocatedAmount: 100000,
        },
      ],
    });
    expect(draftPt.status).toBe(201);
    const draftVoucher = draftPt.voucher as { id: string; state: string };
    expect(draftVoucher.state).toBe("draft");
    await salesSetup.context().close();
    await director.context().close();

    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
    });
    const page = await mobileContext.newPage();
    await establishSession(page, DIRECTOR);

    await test.step("Overview: mobile landing, pending PC banner, KPIs, workshop counts, attention, overflow and resize", async () => {
      await expect(page).toHaveURL(/\/overview$/);
      await expect(page.getByTestId("mobile-bottom-nav")).toBeVisible();
      await expect(page.getByTestId("mobile-nav-overview")).toBeVisible();
      await expect(page.getByTestId("mobile-nav-approve")).toContainText(
        "Duyệt chi",
      );
      await expect(page.getByTestId("mobile-nav-approve-count")).toHaveText(
        "2",
      );
      await expect(page.getByTestId("mobile-nav-production")).toBeVisible();
      await expect(page.getByTestId("mobile-nav-more")).toBeVisible();
      await expect(page.getByTestId("overview-pending-banner")).toContainText(
        "2 phiếu chi chờ duyệt · Tổng 400.000 đ",
      );
      await expect(page.getByTestId("overview-kpi-accounts")).toBeVisible();
      await expect(page.getByTestId("overview-kpi-receivable")).toContainText(
        "11.880.000",
      );
      await expect(page.getByTestId("overview-kpi-payable")).toBeVisible();
      await expect(page.getByTestId("overview-kpi-cashbook")).toBeVisible();
      await expect(page.getByTestId("overview-orders-card")).toContainText(
        "Đang thực hiện",
      );
      await expect(page.getByTestId("overview-orders-card")).toContainText(
        "Chờ chốt",
      );
      await expect(page.getByTestId("overview-orders-card")).toContainText(
        "Chờ thu tiền",
      );
      await expect(page.getByTestId("overview-production-card")).toContainText(
        "Đang chạy",
      );
      await expect(page.getByTestId("overview-production-card")).toContainText(
        "Ưu tiên",
      );
      await expect(page.getByTestId("overview-production-card")).toContainText(
        "Tạm dừng",
      );
      const pausedAttention = page.getByTestId("overview-attention-paused");
      await expect(pausedAttention).toContainText(workOrder.code);
      await expect(pausedAttention).toContainText(productionProductName);
      await expect(pausedAttention).toContainText("Chờ màng mới");
      const collectAttention = page.getByTestId("overview-attention-collect");
      await expect(collectAttention).toContainText(collectOrder.code);
      await expect(collectAttention).toContainText(`Khách thu ${stamp}`);
      await expect(collectAttention).toContainText("6.480.000");
      await expectNoOverflow(page, "overview 390");
      const navSingleLine390 = await page.evaluate(() =>
        Array.from(document.querySelectorAll(".mobile-bottom-nav__link")).map(
          (link) => {
            const label = link.querySelector("span");
            return label ? label.getClientRects().length : 0;
          },
        ),
      );
      expect(navSingleLine390).toEqual([1, 1, 1, 1]);
      await shot(page, "after-mobile-overview-390.png");
      await expect(page.getByTestId("mobile-nav-approve-count")).toHaveCSS(
        "font-size",
        "13px",
      );

      await page.setViewportSize({ width: 360, height: 800 });
      await expectNoOverflow(page, "overview 360");
      const navSingleLine360 = await page.evaluate(() =>
        Array.from(document.querySelectorAll(".mobile-bottom-nav__link")).map(
          (link) => {
            const label = link.querySelector("span");
            return label ? label.getClientRects().length : 0;
          },
        ),
      );
      expect(navSingleLine360).toEqual([1, 1, 1, 1]);
      await page.setViewportSize({ width: 1280, height: 800 });
      await expect(page.getByTestId("mobile-bottom-nav")).toHaveCount(0);
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(page.getByTestId("mobile-bottom-nav")).toBeVisible();
      await expectNoOverflow(page, "overview resized back 390");
    });

    await test.step("Overview attention link opens paused production filter, then returns", async () => {
      await page.getByTestId("overview-attention-paused").click();
      await expect(page).toHaveURL(/\/production\?filter=paused$/);
      await expect(
        page.getByTestId("production-mobile-filter-paused"),
      ).toHaveAttribute("aria-selected", "true");
      await expect(
        page.getByTestId(`production-card-${workOrder.id}`),
      ).toContainText("Chờ màng mới");
      await page.getByTestId("mobile-nav-overview").click();
      await expect(page).toHaveURL(/\/overview$/);
    });

    await test.step("Duyệt chi: list excludes draft/PT, detail shows verified fields + creator, approve then reject with mandatory reason", async () => {
      await page.getByTestId("mobile-nav-approve").click();
      await expect(page).toHaveURL(/\/money\/approve$/);
      await expect(page.getByTestId("approve-summary")).toContainText(
        "2 phiếu chi chờ duyệt",
      );
      await expect(page.getByTestId("approve-summary")).toContainText(
        "400.000 đ",
      );
      await expect(page.locator('input[type="checkbox"]')).toHaveCount(0);
      await expect(page.getByTestId(`approve-card-${pc1.id}`)).toContainText(
        pc1.code,
      );
      await expect(page.getByTestId(`approve-card-${pc1.id}`)).toContainText(
        "150.000 đ",
      );
      await expect(
        page
          .getByTestId(`approve-card-${pc1.id}`)
          .locator(".mobile-approve-card__note"),
      ).toHaveCount(0);
      await expect(page.getByTestId(`approve-card-${pc2.id}`)).toContainText(
        "250.000 đ",
      );
      await expect(
        page
          .getByTestId(`approve-card-${pc2.id}`)
          .locator(".mobile-approve-card__note"),
      ).toHaveCount(0);
      await expect(page.getByText("Phiếu thu nháp kiểm tra")).toHaveCount(0);
      await expect(page.getByTestId("approve-empty")).toHaveCount(0);
      const queue = await api(page, "GET", "/api/money/approval-queue");
      expect(queue.count).toBe(2);
      const queueVouchers = queue.vouchers as {
        id: string;
        kind: string;
        state: string;
      }[];
      expect(queueVouchers.every((v) => v.kind === "pay")).toBe(true);
      expect(queueVouchers.every((v) => v.state === "unapproved")).toBe(true);
      expect(queueVouchers.some((v) => v.id === draftVoucher.id)).toBe(false);
      await page.setViewportSize({ width: 360, height: 800 });
      await expectNoOverflow(page, "approve list 360");
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(page, "after-mobile-approve-list-390.png");

      await page.getByTestId(`approve-card-${pc1.id}`).click();
      await expect(page.getByTestId("approve-detail")).toBeVisible();
      const detail = page.getByTestId("approve-detail");
      await expect(detail).toContainText(pc1.code);
      await expect(detail).toContainText("Số tiền");
      await expect(detail).toContainText("150.000 đ");
      await expect(detail).toContainText("Đối tượng");
      await expect(detail).toContainText("Mua văn phòng phẩm");
      await expect(detail).toContainText("Phân loại");
      await expect(detail).toContainText("Chi phí xưởng");
      await expect(detail).toContainText("Tài khoản");
      await expect(detail).toContainText("Tiền mặt");
      await expect(detail).toContainText("Ngày");
      await expect(detail).toContainText("Đơn vị");
      await expect(detail).toContainText("Vạn Phát");
      await expect(detail).toContainText("Ghi chú");
      await expect(detail).toContainText("Người tạo");
      await expect(detail).toContainText("Lan");
      await expectNoOverflow(page, "approve detail 390");
      await page.setViewportSize({ width: 360, height: 800 });
      await expectNoOverflow(page, "approve detail 360");
      await page.setViewportSize({ width: 390, height: 844 });
      await shot(page, "after-mobile-approve-detail-390.png");

      const [approveResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
              `/api/money/vouchers/${pc1.id}/approve` &&
            response.request().method() === "POST",
        ),
        page.getByTestId("approve-confirm").click(),
      ]);
      expect(approveResponse.status()).toBe(200);
      await expect(page.getByTestId("approve-detail")).toHaveCount(0);
      await expect(page.getByTestId("approve-summary")).toContainText(
        "1 phiếu chi chờ duyệt",
      );
      await expect(page.getByTestId("mobile-nav-approve-count")).toHaveText(
        "1",
      );
      const approvedVoucher = await api(
        page,
        "GET",
        `/api/money/vouchers/${pc1.id}`,
      );
      expect((approvedVoucher.voucher as { state: string }).state).toBe(
        "posted",
      );

      await page.getByTestId(`approve-card-${pc2.id}`).click();
      await page.getByTestId("approve-reject-open").click();
      await expect(page.getByTestId("approve-reject-confirm")).toBeDisabled();
      await page.getByTestId("approve-reject-reason").fill("Sai chứng từ gốc");
      await expect(page.getByTestId("approve-reject-confirm")).toBeEnabled();
      const [cancelResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname ===
              `/api/money/vouchers/${pc2.id}/cancel` &&
            response.request().method() === "POST",
        ),
        page.getByTestId("approve-reject-confirm").click(),
      ]);
      expect(cancelResponse.status()).toBe(200);
      await expect(page.getByTestId("approve-empty")).toContainText(
        "Không còn phiếu chi chờ duyệt",
      );
      await expect(page.getByTestId("mobile-nav-approve-count")).toHaveCount(0);
      const cancelledVoucher = await api(
        page,
        "GET",
        `/api/money/vouchers/${pc2.id}`,
      );
      expect((cancelledVoucher.voucher as { state: string }).state).toBe(
        "cancel",
      );
      await page.setViewportSize({ width: 360, height: 800 });
      await expectNoOverflow(page, "approve empty 360");
      await page.setViewportSize({ width: 390, height: 844 });
    });

    await test.step("Production floor: filters, 3 stage tabs, floor-only actions, report save/complete, pause/resume", async () => {
      await page.getByTestId("mobile-nav-production").click();
      await expect(page).toHaveURL(/\/production$/);
      await expect(page.getByTestId("production-mobile-filters")).toBeVisible();
      await expect(
        page.getByTestId("production-mobile-filter-all"),
      ).toBeVisible();
      await expect(
        page.getByTestId("production-mobile-filter-priority"),
      ).toContainText("Ưu tiên");
      await expect(
        page.getByTestId("production-mobile-filter-paused"),
      ).toContainText("Tạm dừng");
      await expect(page.getByTestId("production-stage-tabs")).toBeVisible();
      await expect(page.getByTestId("production-stage-tab-draft")).toHaveCount(
        0,
      );
      await expect(
        page.getByTestId("production-stage-tab-laminate"),
      ).toContainText("Ghép màng");
      await expect(page.getByTestId("production-stage-tab-cut")).toContainText(
        "Cắt túi",
      );
      await expect(
        page.getByTestId("production-stage-tab-accessories"),
      ).toContainText("Phụ kiện");
      const stageTabGaps390 = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            ".production-mobile-stage-tabs .production-stage-tab",
          ),
        ).map((tab) => {
          const label = tab
            .querySelector(".production-stage-tab__label")
            ?.getBoundingClientRect();
          const count = tab
            .querySelector(".production-stage-tab__count")
            ?.getBoundingClientRect();
          return label && count ? count.left - label.right : -1;
        }),
      );
      expect(stageTabGaps390.every((gap) => gap >= 2)).toBe(true);
      await expect(page.getByTestId("production-create-open")).toHaveCount(0);
      await expect(page.getByTestId("production-search")).toHaveCount(0);
      await expect(
        page.getByTestId("production-filter-settlement"),
      ).toHaveCount(0);
      await expect(
        page.getByTestId("production-mobile-admin-note"),
      ).toContainText("Thao tác quản lý làm trên máy tính");
      await expect(
        page.locator("[data-testid^='production-card-approve-']"),
      ).toHaveCount(0);
      await expect(
        page.locator("[data-testid^='production-card-locked-']"),
      ).toHaveCount(0);
      await expect(
        page.getByRole("button", {
          name: /Tạo lệnh|Phát|Đóng lệnh|Hủy lệnh|Sửa báo cáo|Đánh dấu ưu tiên|Bỏ ưu tiên/,
        }),
      ).toHaveCount(0);

      await page.getByTestId("production-stage-tab-cut").click();
      const card = page.getByTestId(`production-card-${workOrder.id}`);
      await expect(card).toBeVisible();
      await expect(card).toContainText(workOrder.code);
      await expect(card).toContainText("Tạm dừng");
      await expect(card).toContainText("Chờ màng mới");
      await expect(card).toContainText("0 / 1.000 túi");
      await expect(
        page.getByTestId(`production-card-claim-${workOrder.id}`),
      ).toContainText("Tiếp tục");

      const [claimResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${workOrder.id}/claim`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId(`production-card-claim-${workOrder.id}`).click(),
      ]);
      expect(claimResponse.status()).toBe(200);
      await expect(
        page.getByTestId(`production-card-report-${workOrder.id}`),
      ).toContainText("Báo sản lượng");
      await expect(
        page.getByTestId(`production-card-pause-${workOrder.id}`),
      ).toContainText("Tạm dừng");
      await expectNoOverflow(page, "production floor 390");
      await shot(page, "after-mobile-production-floor-390.png");

      await page.getByTestId(`production-card-report-${workOrder.id}`).click();
      await expect(page.getByTestId("production-report-modal")).toBeVisible();
      const modal = page.getByTestId("production-report-modal");
      await expect(modal).toContainText("Số cuối ngày");
      await expect(modal).toContainText("Phế liệu (kg)");
      await expect(modal).toContainText("Loại phế liệu");
      await expect(page.getByTestId("production-report-qty")).toHaveValue(
        "1.000",
      );
      await page.getByTestId("production-report-qty").fill("40");
      await page.getByTestId("production-report-scrap").fill("1.5");
      await page
        .getByTestId("production-report-scrap-kind")
        .selectOption("mono_film");
      const [saveResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(
                `/api/production/orders/${workOrder.id}/stages/cut/report`,
              ) && response.request().method() === "POST",
        ),
        page.getByTestId("production-report-save").click(),
      ]);
      expect(saveResponse.status()).toBe(200);
      await expect(page.getByTestId("production-report-modal")).toHaveCount(0);
      await expect(
        page.getByTestId(`production-card-output-${workOrder.id}`),
      ).toContainText("40 / 1.000 túi");

      await page.getByTestId(`production-card-pause-${workOrder.id}`).click();
      await expect(page.getByTestId("production-pause-modal")).toBeVisible();
      await expect(page.getByTestId("production-pause-confirm")).toBeDisabled();
      await page.getByTestId("production-pause-reason").fill("Thiếu màng in");
      await expect(page.getByTestId("production-pause-confirm")).toBeEnabled();
      const [pauseResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${workOrder.id}/pause`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId("production-pause-confirm").click(),
      ]);
      expect(pauseResponse.status()).toBe(200);
      await expect(page.getByTestId("production-pause-modal")).toHaveCount(0);
      await expect(card).toContainText("Thiếu màng in");
      await expect(
        page.getByTestId(`production-card-claim-${workOrder.id}`),
      ).toContainText("Tiếp tục");

      const [resumeResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(`/api/production/orders/${workOrder.id}/claim`) &&
            response.request().method() === "POST",
        ),
        page.getByTestId(`production-card-claim-${workOrder.id}`).click(),
      ]);
      expect(resumeResponse.status()).toBe(200);
      await expect(
        page.getByTestId(`production-card-report-${workOrder.id}`),
      ).toBeVisible();

      await page.getByTestId(`production-card-report-${workOrder.id}`).click();
      await expect(page.getByTestId("production-report-qty")).toHaveValue(
        "960",
      );
      await page.getByTestId("production-report-qty").fill("60");
      await page.getByTestId("production-report-scrap").fill("1");
      const [completeResponse] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(
                `/api/production/orders/${workOrder.id}/stages/cut/report`,
              ) && response.request().method() === "POST",
        ),
        page.getByTestId("production-report-complete").click(),
      ]);
      expect(completeResponse.status()).toBe(200);
      await expect(page.getByTestId("production-report-modal")).toHaveCount(0);
      await expect(
        page
          .getByTestId("production-column-cut")
          .getByTestId(`production-card-${workOrder.id}`),
      ).toHaveCount(0);
      await page.getByTestId("production-stage-tab-accessories").click();
      await expect(
        page.getByTestId(`production-card-${workOrder.id}`),
      ).toBeVisible();
      await expect(
        page.getByTestId(`production-card-claim-${workOrder.id}`),
      ).toContainText("Nhận việc");

      await page.setViewportSize({ width: 360, height: 800 });
      await expectNoOverflow(page, "production floor 360");
      const stageTabGaps360 = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            ".production-mobile-stage-tabs .production-stage-tab",
          ),
        ).map((tab) => {
          const label = tab
            .querySelector(".production-stage-tab__label")
            ?.getBoundingClientRect();
          const count = tab
            .querySelector(".production-stage-tab__count")
            ?.getBoundingClientRect();
          return label && count ? count.left - label.right : -1;
        }),
      );
      expect(stageTabGaps360.every((gap) => gap >= 2)).toBe(true);
      await page.setViewportSize({ width: 390, height: 844 });
    });

    await test.step("Xem thêm directory and read-only Order detail with note + design below payment", async () => {
      await page.getByTestId("mobile-nav-more").click();
      await expect(page).toHaveURL(/\/more$/);
      await expect(page.getByTestId("mobile-more-page")).toContainText(
        "Chỉ xem trên điện thoại",
      );
      for (const screen of [
        "sales",
        "money",
        "quotations",
        "purchase",
        "inventory",
        "delivery",
        "blowing",
        "catalog",
      ]) {
        await expect(
          page.getByTestId(`mobile-more-link-${screen}`),
        ).toBeVisible();
      }
      await expect(page.getByTestId("mobile-more-link-production")).toHaveCount(
        0,
      );
      await expect(
        page.getByTestId("mobile-more-sublink-blowing-documents"),
      ).toContainText("→");
      await expect(
        page.getByTestId("mobile-more-sublink-blowing-inventory"),
      ).toContainText("→");
      await expectNoOverflow(page, "more 390");
      await page.setViewportSize({ width: 360, height: 800 });
      await expectNoOverflow(page, "more 360");
      await page.setViewportSize({ width: 390, height: 844 });
      const salesLink = page.getByTestId("mobile-more-link-sales");
      const blowingLink = page.getByTestId("mobile-more-link-blowing");
      const nestedLink = page.getByTestId(
        "mobile-more-sublink-blowing-documents",
      );
      await expect(salesLink).toHaveCSS("border-radius", "0px");
      await expect(salesLink).toHaveCSS("min-height", "48px");
      await expect(blowingLink.locator("..")).toHaveCSS(
        "border-top-width",
        "1px",
      );
      expect((await nestedLink.boundingBox())?.x).toBeGreaterThan(
        (await blowingLink.boundingBox())?.x ?? Number.POSITIVE_INFINITY,
      );
      await shot(page, "after-mobile-more-390.png");

      await page.getByTestId("mobile-more-link-sales").click();
      await expect(page).toHaveURL(/\/sales$/);
      await expect(page.getByTestId("sales-create-open")).toHaveCount(0);
      await expect(page.getByTestId("export-sales-csv")).toHaveCount(0);
      await expect(page.getByTestId("sales-tab-collect")).toBeVisible();
      await page.getByTestId("sales-tab-active").click();
      await expect(
        page.getByTestId(`sales-row-${productionOrder.code}`),
      ).toBeVisible();
      await page.getByTestId(`sales-row-${productionOrder.code}`).click();
      await expect(page.getByTestId("mobile-order-detail")).toBeVisible();
      await expect(page.locator(".drawer-panel")).toContainText(
        `Khách SX ${stamp}`,
      );
      await expect(page.getByTestId("sales-view-pill")).toBeVisible();
      await expect(page.getByTestId("mobile-order-meta")).toContainText("Hồng");
      await expect(page.getByTestId("sales-view-lines")).toContainText(
        productionProductName,
      );
      const mobileOrderLine = page.getByTestId(
        `mobile-sales-line-${must(productionOrder.lines[0], "order line").id}`,
      );
      await expect(mobileOrderLine).toContainText("Số lượng");
      await expect(mobileOrderLine).toContainText("1.000 túi");
      await expect(mobileOrderLine).toContainText("Đơn giá");
      await expect(mobileOrderLine).toContainText("5.000 đ");
      await expect(mobileOrderLine).toContainText("Thành tiền");
      await expect(mobileOrderLine).toContainText("5.000.000 đ");
      await expect(page.getByTestId("sales-money-total")).toContainText(
        "5.400.000",
      );
      await expect(page.getByTestId("sales-money-paid")).toBeVisible();
      await expect(page.getByTestId("sales-money-receivable")).toBeVisible();
      const design = page.getByTestId("mobile-order-design");
      await expect(design).toBeVisible();
      await expect(page.getByTestId("sales-design-preview")).toBeVisible();
      const note = page.getByTestId("sales-order-note");
      await expect(note).toContainText("Giao gấp trong tuần");
      const geometry = await page.evaluate(() => {
        const pay = document
          .querySelector('[data-testid="mobile-order-pay"]')
          ?.getBoundingClientRect();
        const designBox = document
          .querySelector('[data-testid="mobile-order-design"]')
          ?.getBoundingClientRect();
        const noteBox = document
          .querySelector('[data-testid="sales-order-note"]')
          ?.getBoundingClientRect();
        return {
          payBottom: pay?.bottom ?? 0,
          designTop: designBox?.top ?? 0,
          noteTop: noteBox?.top ?? 0,
        };
      });
      expect(geometry.designTop).toBeGreaterThanOrEqual(geometry.payBottom);
      expect(geometry.noteTop).toBeGreaterThanOrEqual(geometry.payBottom);
      for (const testId of [
        "sales-edit-start",
        "sales-confirm",
        "sales-cancel-draft",
        "sales-cancel-start",
        "sales-collect-toggle",
        "sales-print-contract",
        "sales-print-payment-request",
        "drawer-print-preview",
        "sales-design-upload",
        "sales-design-replace",
        "sales-design-clear",
      ]) {
        await expect(page.getByTestId(testId)).toHaveCount(0);
      }
      await expectNoOverflow(page, "order detail 390");
      await expectDrawerFit(page, "order detail 390");
      await shot(page, "after-mobile-order-detail-390.png");
      await page.setViewportSize({ width: 360, height: 800 });
      await expectNoOverflow(page, "order detail 360");
      await expectDrawerFit(page, "order detail 360");
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator(".drawer-header__close").click();
      await expect(page.getByTestId("mobile-order-detail")).toHaveCount(0);

      const collectRow = page.getByTestId(`sales-row-${collectOrder.code}`);
      await page.getByTestId("sales-tab-collect").click();
      await expect(collectRow).toBeVisible();
      await collectRow.click();
      await expect(page.getByTestId("mobile-order-detail")).toBeVisible();
      await expect(page.getByTestId("sales-order-note")).toContainText(
        "Giao đầy đủ một lần",
      );
      await expect(page.getByTestId("sales-money-receivable")).toContainText(
        "6.480.000",
      );
      await page.locator(".drawer-header__close").click();
    });

    await test.step("Read-only lock on Quotations, Purchase, Inventory, Delivery, Catalog, Money, Blowing at 390/360", async () => {
      await page.goto("/quotations");
      await expect(page.getByTestId("quote-create-open")).toHaveCount(0);
      await expect(page.getByTestId("quote-search")).toBeVisible();
      await expectNoOverflow(page, "quotations 390");

      await page.goto("/purchase");
      await expect(page.getByTestId("purchase-tab-order")).toBeVisible();
      await expect(page.getByTestId("silk-create-job-btn")).toHaveCount(0);
      await expect(page.getByTestId("stock-create-po-btn")).toHaveCount(0);
      await expect(page.getByTestId("export-order-purchase-csv")).toHaveCount(
        0,
      );
      await expectNoOverflow(page, "purchase 390");

      await page.goto("/inventory");
      await expect(page.getByTestId("inventory-page")).toBeVisible();
      await expect(page.getByTestId("inventory-scrap-open")).toHaveCount(0);
      await expect(page.getByTestId("export-inventory-csv")).toHaveCount(0);
      await expectNoOverflow(page, "inventory 390");
      await page.getByTestId("inventory-view-scrap").click();
      await expect(page.getByTestId("inventory-scrap-open")).toHaveCount(0);
      await expect(page.getByTestId("export-scrap-csv")).toHaveCount(0);
      await expectNoOverflow(page, "inventory scrap 390");

      await page.goto("/delivery");
      await expect(page.getByTestId("delivery-tab-candidates")).toBeVisible();
      await expect(
        page.getByTestId("export-delivery-candidates-csv"),
      ).toHaveCount(0);
      await expect(page.locator("[data-testid^='delivery-open-']")).toHaveCount(
        0,
      );
      await expectNoOverflow(page, "delivery 390");

      await page.goto("/catalog");
      await expect(page.getByTestId("catalog-tab-partner")).toBeVisible();
      await expect(page.getByTestId("open-create-partner")).toHaveCount(0);
      await expectNoOverflow(page, "catalog 390");

      await page.goto("/money");
      await expect(page.getByTestId("money-open-compose")).toHaveCount(0);
      await expect(page.getByTestId("export-ledger-csv")).toHaveCount(0);
      await expect(
        page.locator("[data-testid^='partner-statement-print-']"),
      ).toHaveCount(0);
      await expectNoOverflow(page, "money 390");
      const ledgerRow = page.getByTestId("money-ledger-row").first();
      if ((await ledgerRow.count()) > 0) {
        await ledgerRow.click();
        await expect(page.locator(".drawer-panel")).toBeVisible();
        await expect(page.getByTestId("money-approve-voucher")).toHaveCount(0);
        await expect(page.getByTestId("money-edit-voucher")).toHaveCount(0);
        await expect(page.locator(".drawer-footer")).toHaveCount(0);
        await page.locator(".drawer-header__close").click();
      }

      await page.goto("/blowing");
      await expect(page.getByTestId("blowing-open-compose")).toHaveCount(0);
      await expect(page.getByTestId("blowing-open-close")).toHaveCount(0);
      await expect(page.getByTestId("export-blowing-csv")).toHaveCount(0);
      await expectNoOverflow(page, "blowing 390");
      await page.goto("/blowing-documents");
      await expect(page.getByTestId("blowing-open-compose-doc")).toHaveCount(0);
      await expect(
        page.getByTestId("export-blowing-documents-csv"),
      ).toHaveCount(0);
      await expectNoOverflow(page, "blowing documents 390");

      await page.setViewportSize({ width: 360, height: 800 });
      for (const route of [
        "/sales",
        "/quotations",
        "/purchase",
        "/inventory",
        "/delivery",
        "/catalog",
        "/money",
        "/blowing",
        "/blowing-documents",
        "/more",
      ]) {
        await page.goto(route);
        await expectNoOverflow(page, `${route} 360`);
      }
      await page.setViewportSize({ width: 390, height: 844 });
    });

    await mobileContext.close();

    await test.step("RBAC on mobile: sales has no approve/money/production, accountant has no approve", async () => {
      const salesContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
      });
      const salesPage = await salesContext.newPage();
      await establishSession(salesPage, SALES);
      await expect(salesPage).toHaveURL(/\/overview$/);
      await expect(salesPage.getByTestId("mobile-nav-overview")).toBeVisible();
      await expect(salesPage.getByTestId("mobile-nav-approve")).toHaveCount(0);
      await expect(salesPage.getByTestId("mobile-nav-production")).toHaveCount(
        0,
      );
      await expect(salesPage.getByTestId("mobile-nav-more")).toBeVisible();
      await expect(salesPage.getByTestId("overview-money")).toHaveCount(0);
      await expect(salesPage.getByTestId("overview-orders-card")).toBeVisible();
      await expect(
        salesPage.getByTestId("overview-production-card"),
      ).toHaveCount(0);
      await expectNoOverflow(salesPage, "sales overview 390");
      await salesContext.close();

      const accountantContext = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
      });
      const accountantPage = await accountantContext.newPage();
      await establishSession(accountantPage, ACCOUNTANT);
      await expect(accountantPage).toHaveURL(/\/overview$/);
      await expect(
        accountantPage.getByTestId("mobile-nav-approve"),
      ).toHaveCount(0);
      await expect(
        accountantPage.getByTestId("mobile-nav-production"),
      ).toBeVisible();
      await expect(accountantPage.getByTestId("overview-money")).toBeVisible();
      await expect(
        accountantPage.getByTestId("overview-pending-banner"),
      ).toHaveCount(0);
      await expectNoOverflow(accountantPage, "accountant overview 390");
      await accountantContext.close();
    });

    await test.step("Desktop 1280x800 sanity: landing, CRUD controls, 4-column board, detail drawer unchanged", async () => {
      const desktopContext = await browser.newContext({
        viewport: { width: 1280, height: 800 },
      });
      const desktop = await desktopContext.newPage();
      let desktopApprovalQueueRequests = 0;
      desktop.on("request", (req) => {
        if (new URL(req.url()).pathname === "/api/money/approval-queue") {
          desktopApprovalQueueRequests += 1;
        }
      });
      await establishSession(desktop, DIRECTOR);
      await expect(desktop).toHaveURL(/\/sales$/);
      expect(desktopApprovalQueueRequests).toBe(0);
      await expect(desktop.getByTestId("mobile-bottom-nav")).toHaveCount(0);
      await expect(desktop.getByTestId("sales-create-open")).toBeVisible();
      await expect(desktop.getByTestId("export-sales-csv")).toBeVisible();
      await shot(desktop, "after-desktop-sales-1280.png");

      await desktop.getByTestId("sales-tab-active").click();
      await desktop.getByTestId(`sales-row-${productionOrder.code}`).click();
      await expect(desktop.locator(".drawer-panel")).toBeVisible();
      await expect(desktop.getByTestId("sales-view-lines")).toBeVisible();
      await expect(desktop.getByTestId("mobile-order-detail")).toHaveCount(0);
      await expect(desktop.getByTestId("drawer-print-preview")).toBeVisible();
      await desktop.locator(".drawer-header__close").click();

      await desktop.goto("/production");
      await expect(desktop.getByTestId("production-board")).toBeVisible();
      await expect(desktop.getByTestId("production-create-open")).toBeVisible();
      await expect(
        desktop.getByTestId("production-filter-settlement"),
      ).toBeVisible();
      await expect(
        desktop.getByTestId("production-mobile-filters"),
      ).toHaveCount(0);
      for (const column of ["draft", "laminate", "cut", "accessories"]) {
        await expect(
          desktop.getByTestId(`production-column-${column}`),
        ).toBeVisible();
      }
      await shot(desktop, "after-desktop-production-1280.png");

      await desktop.goto("/money");
      await expect(desktop.getByTestId("money-open-compose")).toBeVisible();
      await expect(desktop.getByTestId("export-ledger-csv")).toBeVisible();
      await expect(desktop.locator(".money-kpi")).toHaveCount(4);

      await desktop.goto("/catalog");
      await expect(desktop.getByTestId("open-create-partner")).toBeVisible();
      await desktop.goto("/quotations");
      await expect(desktop.getByTestId("quote-create-open")).toBeVisible();
      expect(desktopApprovalQueueRequests).toBe(0);
      const [resizeQueueResponse] = await Promise.all([
        desktop.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/money/approval-queue",
        ),
        desktop.setViewportSize({ width: 390, height: 844 }),
      ]);
      expect(resizeQueueResponse.status()).toBe(200);
      expect(desktopApprovalQueueRequests).toBe(1);
      await desktopContext.close();
    });
  },
);
