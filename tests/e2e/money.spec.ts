import {
  establishSession,
  expect,
  expectViewportFit,
  resetFixture,
  test,
} from "./fixture.ts";

const WORKSHOP = "0901000005";
const ACCOUNTANT = "0901000002";
const DIRECTOR = "0901000003";
const SALES = "0901000004";

const CASHBOOK_COLUMNS = [
  "Ngày",
  "Đối tượng / Nội dung",
  "Phân loại",
  "Phiếu thu",
  "Phiếu chi",
  "Tài khoản",
  "Trạng thái",
];
const RECEIVABLE_COLUMNS = [
  "Đối tượng / Đơn hàng",
  "Chính sách / Giao hàng",
  "Tổng phát sinh",
  "Đã thu",
  "Còn phải thu",
  "Hóa đơn",
];
const PAYABLE_COLUMNS = [
  "Đối tượng / Đơn mua",
  "Loại NCC / Giao hàng",
  "Tổng phát sinh",
  "Đã trả",
  "Còn phải trả",
  "Hóa đơn",
];
const ACCOUNTS_COLUMNS = [
  "Tài khoản",
  "Số giao dịch",
  "Phiếu thu",
  "Phiếu chi",
  "Số dư",
];
const BLOWING_COLUMNS = [
  "Ngày",
  "Nội dung",
  "Phân loại",
  "Phiếu thu",
  "Phiếu chi",
  "Tài khoản",
  "Trạng thái",
];

test(
  "director opens Tài chính on Sổ quỹ and can read every tab",
  { tag: ["@Y10"] },
  async ({ page, request }) => {
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const customerName = `KH An Nhiên ${stamp}`;
    const customerReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: customerName,
        fullName: customerName,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerReply.status()).toBe(201);
    const { partner: customer } = (await customerReply.json()) as {
      partner: { id: string };
    };

    const matReply = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Màng gốc ${stamp}`,
        fullName: `Màng gốc ${stamp}`,
        group: "film",
      },
    });
    expect(matReply.status()).toBe(201);
    const { material } = (await matReply.json()) as {
      material: { id: string };
    };

    const productReply = await page.request.post("/api/catalog/products", {
      data: {
        name: `Túi NGCS ${stamp}`,
        fullName: `Túi NGCS ${stamp}`,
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
        colour: "red",
        sellingPrice: "9400",
      },
    });
    expect(productReply.status()).toBe(201);
    const { product } = (await productReply.json()) as {
      product: { id: string };
    };

    const bomReply = await page.request.post(
      `/api/catalog/products/${product.id}/bom`,
      {
        data: { lines: [{ materialId: material.id, quantity: "1" }] },
      },
    );
    expect(bomReply.status()).toBe(200);

    const orderReply = await page.request.post("/api/sales/orders", {
      data: {
        customerId: customer.id,
        brand: "An Nhiên",
        orderType: "new_print",
        designFileKey: "design/annhien.png",
        lines: [{ productId: product.id, quantity: 1000 }],
      },
    });
    expect(orderReply.status()).toBe(201);
    const { order } = (await orderReply.json()) as { order: { id: string } };

    const confirmReply = await page.request.post(
      `/api/sales/orders/${order.id}/confirm`,
    );
    expect(confirmReply.status()).toBe(200);

    const receiptReply = await page.request.post("/api/money/vouchers", {
      data: {
        category: "customer_receipt",
        partnerId: customer.id,
        account: "sacom",
        unit: "van_phat",
        amount: 3000000,
        note: "Thu tạm ứng đơn An Nhiên",
        allocations: [
          {
            referenceType: "sales_order",
            referenceId: order.id,
            allocatedAmount: 3000000,
          },
        ],
      },
    });
    expect(receiptReply.status()).toBe(201);

    await page.goto("/money");

    await expect(page.getByRole("tab", { name: "Sổ quỹ" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByTestId("money-total-receivable")).toHaveAttribute(
      "aria-label",
      /Tổng phải thu/,
    );
    await expect(page.getByTestId("money-open-compose")).toHaveText(
      "Lập phiếu",
    );
    await expect(page.getByTestId("money-ledger-table")).toContainText(
      customerName,
    );
    await expect(page.getByTestId("money-ledger-table")).toContainText(
      "3.000.000",
    );

    const printedDate = page
      .getByTestId("money-ledger-row")
      .first()
      .locator(".smart-date");
    await expect(printedDate.locator(".smart-date__screen")).toBeVisible();
    await expect(printedDate.locator(".smart-date__screen")).toHaveText(
      /^\d{2}\/\d{2}$/,
    );
    await expect(printedDate.locator(".smart-date__print")).toBeHidden();
    await expect(printedDate.locator(".smart-date__print")).toHaveText(
      /^\d{2}\/\d{2}\/\d{4}$/,
    );
    await page.emulateMedia({ media: "print" });
    await expect(printedDate.locator(".smart-date__screen")).toBeHidden();
    await expect(printedDate.locator(".smart-date__print")).toBeVisible();
    await page.emulateMedia({ media: "screen" });

    for (const name of CASHBOOK_COLUMNS) {
      await expect(
        page.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
    }

    await expect(page.locator(".money-kpi")).toHaveCount(4);
    const kpis = page.locator(".money-kpi");
    for (let i = 0; i < 4; i++) {
      const kpi = kpis.nth(i);
      await expect(kpi.locator(".money-kpi__label")).toHaveCount(1);
      await expect(kpi.locator(".money-kpi__value")).toHaveCount(1);
    }

    await expectViewportFit(page);
    await page.screenshot({
      path: `${test.info().outputDir}/money-cashbook.png`,
      fullPage: true,
    });

    await page.getByTestId("money-tab-receivable").click();
    for (const name of RECEIVABLE_COLUMNS) {
      await expect(
        page.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
    }

    const partnerRow = page.locator(`tr[data-partner="${customer.id}"]`);
    await expect(partnerRow).toBeVisible();
    await expect(partnerRow).toContainText(customerName);
    await partnerRow.click();

    const childRow = page.locator(`tr[data-detail="true"]`);
    await expect(childRow).toBeVisible();
    await expect(childRow).not.toContainText("DH-");
    await expect(childRow).toContainText("· 0 ngày");

    const invoiceChip = childRow.getByTestId(`order-invoice-${order.id}`);
    await expect(invoiceChip).toBeVisible();
    await expect(invoiceChip).toContainText("Nhập hóa đơn");
    await invoiceChip.click();
    const orderInvoiceInput = childRow.getByTestId(
      `order-invoice-number-${order.id}`,
    );
    await expect(orderInvoiceInput).toBeFocused();
    await childRow.screenshot({
      path: `${test.info().outputDir}/money-invoice-edit-focused.png`,
    });
    await orderInvoiceInput.fill("0001284");
    await orderInvoiceInput.press("Enter");
    await expect(
      childRow.getByTestId(`order-invoice-${order.id}`),
    ).toContainText("0001284");

    await page.reload();
    await page.locator(`tr[data-partner="${customer.id}"]`).click();
    await expect(page.getByTestId(`order-invoice-${order.id}`)).toContainText(
      "0001284",
    );

    await page.screenshot({
      path: `${test.info().outputDir}/money-receivable-expanded.png`,
      fullPage: true,
    });

    await page.getByTestId("money-tab-payable").click();
    for (const name of PAYABLE_COLUMNS) {
      await expect(
        page.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
    }

    const supplierName = `NCC Minh Phát ${stamp}`;
    const supplierReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: supplierName,
        fullName: supplierName,
        roles: ["supplier"],
        supplierKind: "material",
        supplierPaymentMode: "credit",
      },
    });
    expect(supplierReply.status()).toBe(201);
    const { partner: supplier } = (await supplierReply.json()) as {
      partner: { id: string };
    };

    const poMatReply = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Màng PO ${stamp}`,
        fullName: `Màng PO ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(poMatReply.status()).toBe(201);
    const { material: payableMaterial } = (await poMatReply.json()) as {
      material: { id: string };
    };

    const poReply = await page.request.post("/api/purchase/orders", {
      data: {
        origin: "stock",
        supplierId: supplier.id,
        lines: [
          {
            kind: "plain_film",
            materialId: payableMaterial.id,
            quantity: "1000",
            unit: "kg",
            unitPrice: 25000,
          },
        ],
      },
    });
    expect(poReply.status()).toBe(201);
    const { order: purchaseOrder } = (await poReply.json()) as {
      order: { id: string };
    };

    await page.reload();
    await page.getByTestId("money-tab-payable").click();
    const payablePartnerRow = page
      .getByTestId("money-payable-partner")
      .filter({ hasText: supplierName });
    await expect(payablePartnerRow).toBeVisible();
    await payablePartnerRow.click();

    const payableChild = page.getByTestId("money-payable-doc").first();
    await expect(payableChild).toBeVisible();
    const payableChip = payableChild.getByTestId(
      `payable-invoice-${purchaseOrder.id}`,
    );
    await expect(payableChip).toBeVisible();
    await expect(payableChip).toContainText("Nhập hóa đơn");
    await payableChip.click();
    const payableInvoiceInput = payableChild.getByTestId(
      `payable-invoice-number-${purchaseOrder.id}`,
    );
    await payableInvoiceInput.fill("0005678");
    await payableInvoiceInput.blur();
    await expect(payableChip).toContainText("0005678");

    await page.reload();
    await page.getByTestId("money-tab-payable").click();
    await page
      .getByTestId("money-payable-partner")
      .filter({ hasText: supplierName })
      .click();
    await expect(
      page.getByTestId(`payable-invoice-${purchaseOrder.id}`),
    ).toContainText("0005678");

    await page.screenshot({
      path: `${test.info().outputDir}/money-payable.png`,
      fullPage: true,
    });

    await page.getByTestId("money-tab-accounts").click();
    for (const name of ACCOUNTS_COLUMNS) {
      await expect(
        page.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
    }

    const accountRow = page.locator('tr[data-account="sacom"]');
    await expect(accountRow).toBeVisible();
    await expect(accountRow).toContainText("3.000.000");
    await accountRow.click();
    await expect(page.locator('tr[data-detail="true"]')).toContainText(
      customerName,
    );
  },
);

test(
  "director navigates to /blowing via sidebar link and reads 4 static KPI cards and table",
  { tag: ["@Y10"] },
  async ({ page, request }) => {
    await resetFixture(request);
    await establishSession(page, DIRECTOR);
    await page.goto("/");

    await expect(page).toHaveURL(/\/sales$/);
    await page.locator('.nav__item[data-screen="blowing"]').click();
    await expect(page).toHaveURL("/blowing");

    await expect(page.getByTestId("blowing-month")).toBeVisible();
    await expect(page.getByTestId("blowing-search")).toBeVisible();
    await expect(page.getByTestId("blowing-open-compose")).toHaveText(
      "Lập phiếu",
    );

    await expect(page.locator(".money-kpi--static")).toHaveCount(4);
    const staticKpis = page.locator(".money-kpi--static");
    for (let i = 0; i < 4; i++) {
      const kpi = staticKpis.nth(i);
      await expect(kpi.locator(".money-kpi__label")).toHaveCount(1);
      await expect(kpi.locator(".money-kpi__value")).toHaveCount(1);
    }

    for (const name of BLOWING_COLUMNS) {
      await expect(
        page.getByRole("columnheader", { name, exact: true }),
      ).toBeVisible();
    }

    await expectViewportFit(page);
  },
);

test(
  "a draft link opens Sổ quỹ and the create drawer opens",
  { tag: ["@Y10"] },
  async ({ page, request }) => {
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const customerName = `KH An Nhiên ${stamp}`;
    const supplierName = `NCC Minh Phát ${stamp}`;
    const customerReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: customerName,
        fullName: customerName,
        roles: ["customer"],
        customerPaymentMode: "prepaid",
      },
    });
    expect(customerReply.status()).toBe(201);
    const { partner: customer } = (await customerReply.json()) as {
      partner: { id: string };
    };
    const supplierReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: supplierName,
        fullName: supplierName,
        roles: ["supplier"],
        supplierKind: "material",
        supplierPaymentMode: "prepaid",
      },
    });
    expect(supplierReply.status()).toBe(201);
    const { partner: supplier } = (await supplierReply.json()) as {
      partner: { id: string };
    };

    await page.goto("/money?status=draft");

    await expect(page.getByTestId("money-tab-cashbook")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(
      page
        .getByTestId("money-ledger-table")
        .getByRole("button", { name: "Chờ duyệt", exact: true }),
    ).toHaveCount(0);
    await expect(page.getByTestId("money-ledger-table")).toContainText(
      "Chưa có dữ liệu",
    );

    await page.getByTestId("money-open-compose").click();
    const drawer = page.getByRole("dialog");
    const categories = drawer.getByTestId("money-receive-category");
    const customerChip = categories.getByRole("button", { name: /Thu khách/ });
    const supplierRefundChip = categories.getByRole("button", {
      name: /NCC hoàn tiền/,
    });
    const partnerPicker = drawer.getByTestId("money-receive-partner");

    await expect(drawer.getByText("Thu khách", { exact: true })).toBeVisible();
    await expect(customerChip).toHaveAttribute("aria-pressed", "true");
    await expect(supplierRefundChip).toBeVisible();
    await expect(
      partnerPicker.locator(`option[value="${customer.id}"]`),
    ).toHaveText(customerName);
    await expect(
      partnerPicker.locator(`option[value="${supplier.id}"]`),
    ).toHaveCount(0);

    await supplierRefundChip.click();
    await expect(supplierRefundChip).toHaveAttribute("aria-pressed", "true");
    await expect(customerChip).toHaveAttribute("aria-pressed", "false");
    await expect(partnerPicker).toBeVisible();
    await expect(
      partnerPicker.locator(`option[value="${supplier.id}"]`),
    ).toHaveText(supplierName);
    await expect(
      partnerPicker.locator(`option[value="${customer.id}"]`),
    ).toHaveCount(0);
    await partnerPicker.selectOption(supplier.id);
    await expect(partnerPicker).toHaveValue(supplier.id);
    await expect(drawer.locator(".money-alloc-row")).toHaveCount(0);

    await drawer.getByTestId("money-receive-amount").fill("500000");
    await drawer
      .getByRole("button", { name: "Lập phiếu thu", exact: true })
      .click();

    await expect(page.getByRole("dialog")).toContainText(supplierName);
    await expect(page.getByRole("dialog")).toContainText("331 · NCC hoàn tiền");
    await expect(page.getByRole("dialog")).toContainText("+500.000 đ");
    await expect(page.getByRole("dialog")).not.toContainText(
      "Còn chưa phân bổ",
    );
    await expect(
      page.getByRole("dialog").getByTestId("money-allocate-order"),
    ).toHaveCount(0);
    await expect(page.getByTestId("money-ledger-table")).toContainText(
      supplierName,
    );
    await expect(page.getByTestId("money-ledger-table")).toContainText(
      "NCC hoàn tiền",
    );
    await expect(page.getByTestId("money-ledger-table")).toContainText(
      "500.000",
    );

    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Đóng" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page
      .getByTestId("money-ledger-table")
      .getByRole("row")
      .filter({ hasText: supplierName })
      .click();
    await expect(page.getByRole("dialog")).toContainText(supplierName);
    await expect(page.getByRole("dialog")).toContainText("331 · NCC hoàn tiền");
    await expect(page.getByRole("dialog")).toContainText("+500.000 đ");
  },
);

test(
  "sales and workshop manager are refused on both /money and /blowing, and accountant sees both",
  { tag: ["@Y10"] },
  async ({ browser, request }) => {
    await resetFixture(request);

    for (const phone of [SALES, WORKSHOP]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await establishSession(page, phone);

      await page.goto("/money");
      await expect(page.getByTestId("screen-refusal")).toBeVisible();
      await expect(page.getByTestId("money-tab-cashbook")).toHaveCount(0);
      await expect(page.getByTestId("money-tab-receivable")).toHaveCount(0);
      await expect(page.getByTestId("money-tab-payable")).toHaveCount(0);
      await expect(page.getByTestId("money-tab-accounts")).toHaveCount(0);

      await page.goto("/blowing");
      await expect(page.getByTestId("screen-refusal")).toBeVisible();
      await expect(page.getByTestId("blowing-month")).toHaveCount(0);
      await context.close();
    }

    const context = await browser.newContext();
    const page = await context.newPage();
    await establishSession(page, ACCOUNTANT);

    await page.goto("/money");
    await expect(page.getByTestId("money-tab-cashbook")).toBeVisible();
    await expect(page.getByTestId("money-tab-receivable")).toBeVisible();
    await expect(page.getByTestId("money-tab-payable")).toBeVisible();
    await expect(page.getByTestId("money-tab-accounts")).toBeVisible();

    await page.goto("/blowing");
    await expect(page.getByTestId("screen-refusal")).toHaveCount(0);
    await expect(page.getByTestId("blowing-month")).toBeVisible();
    await expect(page.locator(".money-kpi--static")).toHaveCount(4);
    await context.close();
  },
);

test(
  "dual-role partner supplier_refund hides unallocated amount and allocation controls and is excluded from Hoàn khách",
  { tag: ["@Y10"] },
  async ({ page, request }) => {
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const dualName = `DT Hai Vai ${stamp}`;
    const partnerReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: dualName,
        fullName: dualName,
        brands: ["Hai Vai"],
        roles: ["customer", "supplier"],
        customerPaymentMode: "postpaid",
        supplierKind: "material",
        supplierPaymentMode: "postpaid",
      },
    });
    expect(partnerReply.status()).toBe(201);
    const { partner: dual } = (await partnerReply.json()) as {
      partner: { id: string };
    };

    const matReply = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Màng gốc ${stamp}`,
        fullName: `Màng gốc ${stamp}`,
        group: "film",
      },
    });
    expect(matReply.status()).toBe(201);
    const { material } = (await matReply.json()) as {
      material: { id: string };
    };

    const productReply = await page.request.post("/api/catalog/products", {
      data: {
        name: `Túi NGCS ${stamp}`,
        fullName: `Túi NGCS ${stamp}`,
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
        colour: "red",
        sellingPrice: "9400",
      },
    });
    expect(productReply.status()).toBe(201);
    const { product } = (await productReply.json()) as {
      product: { id: string };
    };

    const bomReply = await page.request.post(
      `/api/catalog/products/${product.id}/bom`,
      {
        data: { lines: [{ materialId: material.id, quantity: "1" }] },
      },
    );
    expect(bomReply.status()).toBe(200);

    const orderReply = await page.request.post("/api/sales/orders", {
      data: {
        customerId: dual.id,
        brand: "Hai Vai",
        orderType: "new_print",
        designFileKey: "design/dual.png",
        lines: [{ productId: product.id, quantity: 1000 }],
      },
    });
    expect(orderReply.status()).toBe(201);
    const { order } = (await orderReply.json()) as { order: { id: string } };

    const confirmReply = await page.request.post(
      `/api/sales/orders/${order.id}/confirm`,
    );
    expect(confirmReply.status()).toBe(200);

    await page.goto("/money");
    await page.getByTestId("money-open-compose").click();
    const drawer = page.getByRole("dialog");
    const supplierRefundChip = drawer
      .getByTestId("money-receive-category")
      .getByRole("button", { name: /NCC hoàn tiền/ });
    await supplierRefundChip.click();
    await expect(supplierRefundChip).toHaveAttribute("aria-pressed", "true");
    const partnerPicker = drawer.getByTestId("money-receive-partner");
    await expect(
      partnerPicker.locator(`option[value="${dual.id}"]`),
    ).toHaveText(dualName);
    await partnerPicker.selectOption(dual.id);
    await expect(partnerPicker).toHaveValue(dual.id);
    await drawer.getByTestId("money-receive-amount").fill("500000");
    await drawer
      .getByRole("button", { name: "Lập phiếu thu", exact: true })
      .click();

    await expect(page.getByRole("dialog")).toContainText(dualName);
    await expect(page.getByRole("dialog")).toContainText("331 · NCC hoàn tiền");
    await expect(page.getByRole("dialog")).toContainText("+500.000 đ");
    await expect(page.getByRole("dialog")).not.toContainText(
      "Còn chưa phân bổ",
    );
    await expect(
      page.getByRole("dialog").getByTestId("money-allocate-order"),
    ).toHaveCount(0);

    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Đóng" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page
      .getByTestId("money-ledger-table")
      .getByRole("row")
      .filter({ hasText: dualName })
      .click();
    await expect(page.getByRole("dialog")).toContainText(dualName);
    await expect(page.getByRole("dialog")).toContainText("331 · NCC hoàn tiền");
    await expect(page.getByRole("dialog")).toContainText("+500.000 đ");
    await expect(page.getByRole("dialog")).not.toContainText(
      "Còn chưa phân bổ",
    );
    await expect(
      page.getByRole("dialog").getByTestId("money-allocate-order"),
    ).toHaveCount(0);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Đóng" })
      .click();

    await page.getByTestId("money-open-compose").click();
    const payDrawer = page.getByRole("dialog");
    await payDrawer
      .getByRole("button", { name: "Phiếu chi", exact: true })
      .click();
    await payDrawer
      .getByTestId("money-pay-category")
      .getByRole("button", { name: /Hoàn khách/ })
      .click();
    await payDrawer.getByTestId("money-refund-partner").selectOption(dual.id);
    await expect(payDrawer.getByTestId("money-refund-receipt")).toHaveValue("");
    await expect(
      payDrawer
        .getByTestId("money-refund-receipt")
        .locator('option:not([value=""])'),
    ).toHaveCount(0);
  },
);

test(
  "an inactive supplier is refused on a payment and on a supplier refund",
  { tag: ["@Y10"] },
  async ({ page, request }) => {
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const supplierName = `NCC Đã Nghỉ ${stamp}`;
    const supplierReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: supplierName,
        fullName: supplierName,
        roles: ["supplier"],
        supplierKind: "material",
        supplierPaymentMode: "postpaid",
      },
    });
    expect(supplierReply.status()).toBe(201);
    const { partner: supplier } = (await supplierReply.json()) as {
      partner: { id: string };
    };

    const partnerIds = async (): Promise<string[]> => {
      const reply = await page.request.get("/api/catalog/partners");
      const body = (await reply.json()) as { partners: { id: string }[] };
      return body.partners.map((partner) => partner.id);
    };

    expect(await partnerIds()).toContain(supplier.id);

    const deactivateReply = await page.request.post(
      `/api/catalog/partners/${supplier.id}/deactivate`,
    );
    expect(deactivateReply.status()).toBe(200);

    expect(await partnerIds()).not.toContain(supplier.id);

    const paymentReply = await page.request.post("/api/money/payments", {
      data: {
        category: "supplier_payment",
        partnerId: supplier.id,
        account: "cash",
        unit: "van_phat",
        amount: 100000,
      },
    });
    expect(paymentReply.status()).toBe(400);
    expect(((await paymentReply.json()) as { error: string }).error).toBe(
      "invalid_partner",
    );

    const refundReply = await page.request.post("/api/money/vouchers", {
      data: {
        category: "supplier_refund",
        partnerId: supplier.id,
        account: "cash",
        unit: "van_phat",
        amount: 100000,
      },
    });
    expect(refundReply.status()).toBe(400);
    expect(((await refundReply.json()) as { error: string }).error).toBe(
      "invalid_partner",
    );
  },
);

test(
  "M1 accountant receipt posts to ledger and survives reload with code/status/balance",
  { tag: ["@M1"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const customerName = `KH Money Reread ${stamp}`;
    const note = `Journey receipt ${stamp}`;
    const amount = 2500000;

    const customerReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: customerName,
        fullName: customerName,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerReply.status()).toBe(201);
    const { partner: customer } = (await customerReply.json()) as {
      partner: { id: string };
    };

    const boardBefore = (await (
      await page.request.get("/api/money/board")
    ).json()) as {
      accounts: { total: number };
    };
    const totalBefore = boardBefore.accounts.total;

    await establishSession(page, ACCOUNTANT);

    let voucher!: { id: string; code: string; state: string };
    await test.step("accountant creates a receipt via the compose drawer (UI)", async () => {
      await page.goto("/money");
      await page.getByTestId("money-open-compose").click();
      const drawer = page.getByRole("dialog");
      await expect(
        drawer
          .getByTestId("money-receive-category")
          .getByRole("button", { name: /Thu khách/ }),
      ).toHaveAttribute("aria-pressed", "true");
      await drawer
        .getByTestId("money-receive-partner")
        .selectOption(customer.id);
      await drawer.getByTestId("money-receive-amount").fill(String(amount));
      await drawer.getByTestId("money-receive-note").fill(note);
      const [createRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/money/vouchers" &&
            res.request().method() === "POST",
        ),
        drawer
          .getByRole("button", { name: "Lập phiếu thu", exact: true })
          .click(),
      ]);
      expect(createRes.status()).toBe(201);
      ({ voucher } = (await createRes.json()) as {
        voucher: { id: string; code: string; state: string };
      });
      expect(voucher.code).toMatch(/^PT-\d{4}-\d{3}$/);
      await expect(drawer).toContainText(customerName);
      await expect(drawer).toContainText("Đã ghi sổ");
    });

    const boardAfter = (await (
      await page.request.get("/api/money/board")
    ).json()) as {
      accounts: { total: number };
      vouchers: { code: string }[];
    };
    expect(boardAfter.accounts.total - totalBefore).toBe(amount);
    expect(boardAfter.vouchers.map((entry) => entry.code)).toContain(
      voucher.code,
    );

    await test.step("ledger shows the posted receipt", async () => {
      await page.goto("/money");
      const ledger = page.getByTestId("money-ledger-table");
      await expect(ledger).toContainText(customerName);
      await expect(ledger).toContainText("2.500.000");
      await expect(ledger).toContainText("Đã ghi sổ");
      await page.screenshot({
        path: `${test.info().outputDir}/m1-receipt-posted-ledger.png`,
        fullPage: false,
      });
    });

    await test.step("reload re-reads the same row, drawer re-reads code-adjacent fields", async () => {
      await page.reload();
      const ledger = page.getByTestId("money-ledger-table");
      await expect(ledger).toContainText(customerName);
      await expect(ledger).toContainText("2.500.000");

      await ledger
        .getByTestId("money-ledger-row")
        .filter({ hasText: customerName })
        .first()
        .click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText(customerName);
      await expect(drawer).toContainText(note);
      await expect(drawer).toContainText("Đã ghi sổ");
      await page.screenshot({
        path: `${test.info().outputDir}/m1-receipt-drawer-reread.png`,
        fullPage: false,
      });
    });

    await test.step("voucher no/status re-read from storage, accounts tab carries the total", async () => {
      const rereadReply = await page.request.get(
        `/api/money/vouchers/${voucher.id}`,
      );
      expect(rereadReply.status()).toBe(200);
      const { voucher: reread } = (await rereadReply.json()) as {
        voucher: { code: string; state: string };
      };
      expect(reread.code).toBe(voucher.code);
      expect(reread.state).toBe("posted");

      await page.goto("/money");
      await page.getByTestId("money-tab-accounts").click();
      const sacomRow = page.locator('tr[data-account="sacom"]');
      await expect(sacomRow).toContainText("2.500.000");
    });
  },
);

test(
  "M2 accountant PC waits Chờ duyệt, director approval posts and moves the total",
  { tag: ["@M2"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await establishSession(page, ACCOUNTANT);

    const stamp = Date.now();
    const note = `Journey pay ${stamp}`;
    const amount = 250000;

    const boardBefore = (await (
      await page.request.get("/api/money/board")
    ).json()) as {
      accounts: { total: number };
    };
    const totalBefore = boardBefore.accounts.total;

    let voucher!: { id: string; code: string; state: string };
    await test.step("accountant creates a payment via the compose drawer (UI)", async () => {
      await page.goto("/money");
      await page.getByTestId("money-open-compose").click();
      const drawer = page.getByRole("dialog");
      await drawer
        .getByTestId("money-document")
        .getByRole("button", { name: "Phiếu chi", exact: true })
        .click();
      await drawer
        .getByTestId("money-pay-category")
        .getByRole("button", { name: /Chi phí xưởng/ })
        .click();
      await drawer.getByTestId("money-pay-amount").fill(String(amount));
      await drawer.getByTestId("money-pay-note").fill(note);
      const [createRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/money/payments" &&
            res.request().method() === "POST",
        ),
        drawer
          .getByRole("button", { name: "Tạo phiếu chi", exact: true })
          .click(),
      ]);
      expect(createRes.status()).toBe(201);
      ({ voucher } = (await createRes.json()) as {
        voucher: { id: string; code: string; state: string };
      });
      expect(voucher.code).toMatch(/^PC-\d{4}-\d{3}$/);
      expect(voucher.state).toBe("unapproved");
      await expect(drawer).toContainText("Chờ duyệt");
      await expect(drawer).toContainText("250.000 đ");
      await drawer.getByRole("button", { name: "Đóng", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });

    await test.step("reload shows Chờ duyệt and the account total does not move", async () => {
      await page.reload();
      const ledger = page.getByTestId("money-ledger-table");
      await expect(
        ledger
          .getByTestId("money-ledger-row")
          .filter({ hasText: note })
          .first(),
      ).toContainText("Chờ duyệt");
      const boardWaiting = (await (
        await page.request.get("/api/money/board")
      ).json()) as {
        accounts: { total: number };
      };
      expect(boardWaiting.accounts.total).toBe(totalBefore);
      await page
        .getByTestId("money-ledger-row")
        .filter({ hasText: note })
        .first()
        .click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText("Chờ duyệt");
      await expect(drawer).toContainText(note);
      await expect(
        drawer.getByRole("button", { name: "Ghi sổ", exact: true }),
      ).toHaveCount(0);
      await drawer.getByRole("button", { name: "Đóng", exact: true }).click();
    });

    await test.step("director approves, reload shows Đã ghi sổ and the total drops", async () => {
      await establishSession(page, DIRECTOR);
      const approveReply = await page.request.post(
        `/api/money/vouchers/${voucher.id}/approve`,
      );
      expect(approveReply.status()).toBe(200);

      await page.goto("/money");
      await page.reload();
      const ledger = page.getByTestId("money-ledger-table");
      await expect(
        ledger
          .getByTestId("money-ledger-row")
          .filter({ hasText: note })
          .first(),
      ).toContainText("Đã ghi sổ");
      const boardAfter = (await (
        await page.request.get("/api/money/board")
      ).json()) as {
        accounts: { total: number };
      };
      expect(boardAfter.accounts.total - totalBefore).toBe(-amount);
      await page.screenshot({
        path: `${test.info().outputDir}/m2-payment-approved-ledger.png`,
        fullPage: false,
      });
    });
  },
);

test(
  "M3 accountant edits a draft refund in place; posted rows hide the edit button",
  { tag: ["@M2"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const customerName = `KH Draft Edit ${stamp}`;
    const customerReply = await page.request.post("/api/catalog/partners", {
      data: {
        name: customerName,
        fullName: customerName,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerReply.status()).toBe(201);
    const { partner: customer } = (await customerReply.json()) as {
      partner: { id: string };
    };

    await establishSession(page, ACCOUNTANT);

    const receiptReply = await page.request.post("/api/money/vouchers", {
      data: {
        category: "customer_receipt",
        partnerId: customer.id,
        account: "sacom",
        amount: 5000000,
      },
    });
    expect(receiptReply.status()).toBe(201);
    const { voucher: receipt } = (await receiptReply.json()) as {
      voucher: { id: string; code: string; state: string };
    };
    expect(receipt.state).toBe("posted");

    const refundNote = `Hoan khach ${stamp}`;
    const refundReply = await page.request.post("/api/money/refunds", {
      data: {
        partnerId: customer.id,
        voucherId: receipt.id,
        account: "sacom",
        amount: 3000000,
        note: refundNote,
      },
    });
    expect(refundReply.status()).toBe(201);
    const { voucher: refund } = (await refundReply.json()) as {
      voucher: { id: string; code: string; state: string; updatedAt: string };
    };
    expect(refund.state).toBe("draft");

    await test.step("eligible draft shows Sửa, opens a prefilled form, saves amount and note", async () => {
      await page.goto("/money");
      const ledger = page.getByTestId("money-ledger-table");
      const draftRow = ledger
        .getByTestId("money-ledger-row")
        .filter({ hasText: customerName })
        .filter({ hasText: "Nháp" });
      await expect(draftRow).toContainText("3.000.000");
      await draftRow.first().click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText(refundNote);
      await expect(drawer.getByTestId("money-edit-voucher")).toBeVisible();
      await drawer.getByTestId("money-edit-voucher").click();
      await expect(drawer.getByTestId("money-edit-amount")).toHaveValue(
        /3\.000\.000/,
      );

      const editedNote = `Hoan khach sua ${stamp}`;
      await drawer.getByTestId("money-edit-amount").fill("3200000");
      await drawer.getByTestId("money-edit-note").fill(editedNote);
      const [editRes] = await Promise.all([
        page.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/money/vouchers/${refund.id}` &&
            res.request().method() === "PATCH",
        ),
        drawer.getByTestId("money-edit-submit").click(),
      ]);
      expect(editRes.status()).toBe(200);
      const { voucher: edited } = (await editRes.json()) as {
        voucher: { amount: number; state: string };
      };
      expect(edited.amount).toBe(3200000);
      expect(edited.state).toBe("draft");
      expect(editRes.request().postDataJSON()).toMatchObject({
        updatedAt: expect.any(String),
      });
      await expect(drawer).toContainText(editedNote);
      await expect(drawer).toContainText("Nháp");
      await expectViewportFit(page);
      await page.screenshot({
        path: `${test.info().outputDir}/m3-draft-refund-edited.png`,
        fullPage: false,
      });
    });

    await test.step("API refuses edits on posted vouchers and stale tokens", async () => {
      const postedRefused = await page.request.patch(
        `/api/money/vouchers/${receipt.id}`,
        { data: { amount: 6000000 } },
      );
      expect(postedRefused.status()).toBe(400);
      expect((await postedRefused.json()) as { error: string }).toEqual({
        error: "voucher_not_editable",
      });

      const staleRefused = await page.request.patch(
        `/api/money/vouchers/${refund.id}`,
        { data: { amount: 3300000, updatedAt: refund.updatedAt } },
      );
      expect(staleRefused.status()).toBe(409);
      expect((await staleRefused.json()) as { error: string }).toEqual({
        error: "concurrent_edit",
      });
    });

    await test.step("a stale drawer edit shows the conflict notice in place", async () => {
      await page.goto("/money");
      const ledger = page.getByTestId("money-ledger-table");
      const draftRow = ledger
        .getByTestId("money-ledger-row")
        .filter({ hasText: customerName })
        .filter({ hasText: "Nháp" });
      await draftRow.first().click();
      const drawer = page.getByRole("dialog");
      await drawer.getByTestId("money-edit-voucher").click();
      const bump = await page.request.patch(
        `/api/money/vouchers/${refund.id}`,
        { data: { amount: 3400000 } },
      );
      expect(bump.status()).toBe(200);
      await drawer.getByTestId("money-edit-amount").fill("3500000");
      await drawer.getByTestId("money-edit-submit").click();
      await expect(drawer.getByRole("alert")).toContainText(
        "Dữ liệu đã có người khác cập nhật",
      );
      expect(page.url()).not.toContain("change-password");
    });

    await test.step("posted refund hides the edit button", async () => {
      await establishSession(page, DIRECTOR);
      const approveReply = await page.request.post(
        `/api/money/vouchers/${refund.id}/approve`,
      );
      expect(approveReply.status()).toBe(200);

      await page.goto("/money");
      const ledger = page.getByTestId("money-ledger-table");
      await ledger
        .getByTestId("money-ledger-row")
        .filter({ hasText: customerName })
        .filter({ hasText: "3.400.000" })
        .first()
        .click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText("Đã ghi sổ");
      await expect(drawer.getByTestId("money-edit-voucher")).toHaveCount(0);
    });

    await test.step("390px mobile renders the drawer without overflow", async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto("/money");
      await expectViewportFit(page);
      await page.screenshot({
        path: `${test.info().outputDir}/m3-draft-edit-mobile.png`,
        fullPage: false,
      });
    });
  },
);
