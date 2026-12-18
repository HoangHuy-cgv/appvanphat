import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  assertNonEmptyState,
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

const DESIGN_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9AAAABJRU5ErkJggg==",
  "base64",
);

async function uploadDesign(page: Page, name = "mockup.png"): Promise<string> {
  const [uploadRes] = await Promise.all([
    page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === "/api/sales/uploads/design-file" &&
        res.request().method() === "POST",
    ),
    page.getByTestId("sales-design-upload").setInputFiles({
      name,
      mimeType: "image/png",
      buffer: DESIGN_PNG,
    }),
  ]);
  expect(uploadRes.status()).toBe(201);
  const key = ((await uploadRes.json()) as { key: string }).key;
  expect(key).toMatch(/^design-file-[0-9a-f-]{36}\.png$/);
  await expect(page.getByTestId("sales-design-preview")).toBeVisible();
  return key;
}

async function pasteImageDesign(page: Page, name = "clip.png"): Promise<void> {
  await page.evaluate(
    ({ base64, fileName }) => {
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const file = new File([bytes], fileName, { type: "image/png" });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      const target = document.querySelector(".drawer-panel") ?? document.body;
      target.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: transfer,
          bubbles: true,
          cancelable: true,
        }),
      );
    },
    { base64: DESIGN_PNG.toString("base64"), fileName: name },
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

async function snapArtifact(page: Page, name: string): Promise<void> {
  const dir = process.env.ARTIFACT_DIR;
  if (!dir) return;
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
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

async function seedCustomRotoPouch(
  director: Page,
  stamp: number,
  customerId: string,
  name: string,
  price = "5000",
): Promise<string> {
  const mat = await api(director, "POST", "/api/catalog/materials", {
    name: `Màng ghép ${stamp} ${name}`,
    fullName: `Màng ghép ${stamp} ${name}`,
    group: "film",
  });
  expect(mat.status).toBe(201);
  const product = await api(director, "POST", "/api/catalog/products", {
    name: `${name} ${stamp}`,
    fullName: `${name} ${stamp}`,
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
    sellingPrice: price,
    customerId,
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
  mode: "prepaid" | "postpaid" = "prepaid",
  label = "An Nhiên",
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
  "S1-S2-Gate1 prepaid draft -> Chờ cọc -> sales draft PT -> accountant Ghi sổ -> Chốt đơn",
  { tag: ["@S1", "@S2"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const ngcsId = await seedPricedNgcs(
      director,
      stamp,
      "red",
      "Túi NGCS đỏ lớn",
    );
    const prepaidCustomer = await seedCustomer(
      director,
      stamp,
      sellerId,
      "prepaid",
      "An Nhiên",
    );
    await director.context().close();

    let sales: Page;
    let draftOrder: { id: string; code: string };
    let ptVoucher: { code: string };
    let accountant: Page;
    await test.step("Sales creates prepaid draft via 8-column UI (always lands draft -> Chờ cọc)", async () => {
      sales = await newPage(browser, SALES_PHONE);
      await sales.goto("/sales");
      await expect(
        sales.getByRole("columnheader", { name: "STT" }),
      ).toHaveCount(0);
      await expect(
        sales.getByRole("columnheader", { name: "Mã đơn" }),
      ).toHaveCount(0);
      await expect(
        sales.getByRole("columnheader", { name: "Sản phẩm" }),
      ).toBeVisible();
      await expect(
        sales.getByRole("columnheader", { name: "Số lượng" }),
      ).toBeVisible();
      await expect(
        sales.getByRole("columnheader", { name: "Nhân viên" }),
      ).toBeVisible();
      await expectViewportFit(sales);
      await expect(sales.getByTestId("sales-search")).toHaveAttribute(
        "placeholder",
        "Tìm khách hàng, thương hiệu, sản phẩm, mã",
      );

      await sales.getByTestId("sales-create-open").click();
      await sales
        .getByTestId("sales-customer-select")
        .selectOption(prepaidCustomer);
      await sales.getByTestId("sales-group-tui_ngcs").click();
      await sales.getByTestId("sales-brand-input").fill("An Nhiên");
      await sales.getByTestId("sales-product-picker").selectOption(ngcsId);
      await sales.getByTestId("sales-add-qty").fill("1000");
      await sales.getByTestId("sales-add-line").click();
      await expect(
        sales.getByTestId("sales-group-laminated_pouch"),
      ).toBeDisabled();
      await uploadDesign(sales, "tui-ngcs-a.png");

      const [createRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/sales/orders" &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("sales-create-save").click(),
      ]);
      expect(createRes.status()).toBe(201);
      draftOrder = (
        (await createRes.json()) as { order: { id: string; code: string } }
      ).order;
      expect(draftOrder.code).toMatch(/^DH-\d{4}-\d{3}$/);

      await expect(sales.getByTestId("sales-view-pill")).toHaveText("Chờ cọc");
      await expect(sales.getByTestId("sales-gate-banner")).toHaveCount(0);
      await expect(sales.getByTestId("sales-view-lines")).toContainText(
        "Túi NGCS đỏ lớn",
      );
      await expect(sales.getByTestId("sales-view-lines")).toContainText(
        "An Nhiên",
      );
      await captureEvidence(sales, "s1-prepaid-cho-coc-view");
    });

    await test.step("Attempting Chốt đơn before Gate 1 PT returns 400 gate1_prepaid_unpaid", async () => {
      const [gateRefused] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${draftOrder.id}/confirm` &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("sales-confirm").click(),
      ]);
      expect(gateRefused.status()).toBe(400);
      await expect(sales.getByTestId("sales-alert")).toBeVisible();
    });

    await test.step("Sales drafts PT inline using 4 account chips + amount + Lập phiếu thu (does not satisfy Gate 1 yet!)", async () => {
      await sales.getByTestId("sales-pt-account-acb").click();
      await sales.getByTestId("sales-pt-amount").fill("5076000");
      const [ptDraftRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/money/vouchers" &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("sales-pt-submit").click(),
      ]);
      expect(ptDraftRes.status()).toBe(201);
      ptVoucher = ((await ptDraftRes.json()) as { voucher: { code: string } })
        .voucher;
      await expect(
        sales.getByTestId(`sales-voucher-row-${ptVoucher.code}`),
      ).toContainText("Nháp");
      await expect(sales.getByTestId("sales-view-pill")).toHaveText("Chờ cọc");
    });

    await test.step("Accountant opens the order, sees Chứng từ liên quan pending PT, approves (Ghi sổ)", async () => {
      accountant = await newPage(browser, ACCOUNTANT_PHONE);
      await accountant.goto(`/sales?open=${draftOrder.id}`);
      await expect(
        accountant.getByTestId(`sales-pt-approve-${ptVoucher.code}`),
      ).toBeVisible();
      const [approveRes] = await Promise.all([
        accountant.waitForResponse(
          (res) =>
            res.url().includes("/api/money/vouchers/") &&
            res.url().endsWith("/approve") &&
            res.request().method() === "POST",
        ),
        accountant.getByTestId(`sales-pt-approve-${ptVoucher.code}`).click(),
      ]);
      expect(approveRes.status()).toBe(200);
      await expect(accountant.getByTestId("sales-view-pill")).toHaveText(
        "Sẵn sàng chốt",
      );
      await expect(accountant.getByTestId("sales-money-paid")).toHaveText(
        "5.076.000 đ",
      );
    });

    await test.step("ask_accountant_release_deposit: sales sees the release hand-off instead of an unlink action", async () => {
      await sales.goto(`/sales?open=${draftOrder.id}`);
      await expect(
        sales.getByTestId(`sales-pt-release-${ptVoucher.code}`),
      ).toContainText(
        "Nhờ Kế toán hoặc Giám đốc gỡ phân bổ phiếu thu trước khi hủy đơn",
      );
      await expect(
        sales.getByTestId(`sales-pt-unlink-${ptVoucher.code}`),
      ).toHaveCount(0);
    });

    await test.step("Confirm succeeds cleanly -> Đã chốt", async () => {
      const [confirmRes] = await Promise.all([
        accountant.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${draftOrder.id}/confirm` &&
            res.request().method() === "POST",
        ),
        accountant.getByTestId("sales-confirm").click(),
      ]);
      expect(confirmRes.status()).toBe(200);
      await expect(accountant.getByTestId("sales-view-pill")).toHaveText(
        "Đã chốt",
      );
      await expect(accountant.getByTestId("sales-money-receivable")).toHaveText(
        "5.076.000 đ",
      );

      await sales.context().close();
      await accountant.context().close();
    });
  },
);

test(
  "S4 postpaid create-confirm-reload-reread: stored name/qty/status survive a fresh load",
  { tag: ["@S4"] },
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
      "blue",
      "Túi NGCS xanh reread",
    );
    const customerId = await seedCustomer(
      director,
      stamp,
      sellerId,
      "postpaid",
      "Reread",
    );
    await director.context().close();

    const sales = await newPage(browser, SALES_PHONE);
    let order: { id: string; code: string };
    await test.step("Sales creates a postpaid draft via UI (lands Sẵn sàng chốt, no deposit gate)", async () => {
      await sales.goto("/sales");
      await sales.getByTestId("sales-create-open").click();
      await sales.getByTestId("sales-customer-select").selectOption(customerId);
      await sales.getByTestId("sales-group-tui_ngcs").click();
      await sales.getByTestId("sales-brand-input").fill("Reread");
      await sales.getByTestId("sales-product-picker").selectOption(ngcsId);
      await sales.getByTestId("sales-add-qty").fill("1000");
      await sales.getByTestId("sales-add-line").click();
      await uploadDesign(sales, "tui-ngcs-reread.png");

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
      await captureEvidence(sales, "s4-postpaid-draft-nhap");
    });

    await test.step("Sales confirms to sale (postpaid needs no PT) -> Đã chốt", async () => {
      const [confirmRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${order.id}/confirm` &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("sales-confirm").click(),
      ]);
      expect(confirmRes.status()).toBe(200);
      await expect(sales.getByTestId("sales-view-pill")).toHaveText("Đã chốt");
    });

    await test.step("Reload re-reads the stored row: list shows name on active tab", async () => {
      await sales.goto("/sales");
      await sales.reload();
      const row = sales.getByTestId(`sales-row-${order.code}`);
      await expect(row).toContainText(`Reread ${stamp}`);
      await captureEvidence(sales, "s4-postpaid-reload-reread");
    });

    await test.step("Fresh drawer load re-reads lines: name + 1.000 qty + Đã chốt", async () => {
      const fresh = await newPage(browser, SALES_PHONE);
      await fresh.goto(`/sales?open=${order.id}`);
      await expect(fresh.getByTestId("sales-view-pill")).toHaveText("Đã chốt");
      await expect(fresh.getByTestId("sales-view-lines")).toContainText(
        `Túi NGCS xanh reread ${stamp}`,
      );
      await expect(fresh.getByTestId("sales-view-lines")).toContainText(
        "1.000",
      );
      await captureEvidence(fresh, "s4-postpaid-drawer-reread");
      await fresh.context().close();
      await sales.context().close();
    });
  },
);

test(
  "S5 design upload create-confirm-reload-reread: stored design-file key and readable design link",
  { tag: ["@S5"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const ngcsId = await seedPricedNgcs(
      director,
      stamp,
      "black",
      "Túi NGCS đen upload",
    );
    const customerId = await seedCustomer(
      director,
      stamp,
      sellerId,
      "postpaid",
      "Upload",
    );
    await director.context().close();

    const sales = await newPage(browser, SALES_PHONE);
    let order: { id: string; code: string };
    let designKey = "";
    await test.step("Sales sees the minimal create-drawer upload frame, attaches a PNG, and creates the draft with a note", async () => {
      await sales.goto("/sales");
      await sales.getByTestId("sales-create-open").click();
      await sales.getByTestId("sales-customer-select").selectOption(customerId);
      await sales.getByTestId("sales-group-tui_ngcs").click();
      await sales.getByTestId("sales-brand-input").fill("Upload");
      await sales.getByTestId("sales-product-picker").selectOption(ngcsId);
      await sales.getByTestId("sales-add-qty").fill("1000");
      await sales.getByTestId("sales-add-line").click();
      await expect(sales.getByTestId("sales-design-input")).toHaveCount(0);
      await expect(sales.getByTestId("sales-design-dropzone")).toContainText(
        "+ Thêm hình",
      );
      await captureEvidence(sales, "s5-create-design-empty");
      designKey = await uploadDesign(sales, "mockup.png");
      await expect(sales.getByTestId("sales-design-preview")).toHaveAttribute(
        "src",
        `/api/sales/designs/${designKey}`,
      );
      await expect(sales.getByTestId("sales-design-frame")).not.toContainText(
        "design-file-",
      );
      await sales.getByTestId("sales-note-input").fill("Ghi chú giao gấp");
      await captureEvidence(sales, "s5-create-design-preview");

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
      await expect(sales.getByTestId("sales-view-pill")).toHaveText(
        "Sẵn sàng chốt",
      );
      await expect(sales.getByTestId("sales-design-frame")).not.toContainText(
        "design-file-",
      );
      await expect(sales.getByTestId("sales-design-preview")).toBeVisible();
      await captureEvidence(sales, "s5-design-upload-draft");
    });

    await test.step("View drawer zoom opens and clipboard paste replaces the design in one step", async () => {
      await sales.getByTestId("sales-design-zoom").click();
      await expect(
        sales
          .getByRole("dialog", { name: "Xem tệp thiết kế" })
          .getByText("Xem tệp thiết kế"),
      ).toBeVisible();
      await sales
        .getByRole("dialog", { name: "Xem tệp thiết kế" })
        .getByRole("button", { name: "Đóng" })
        .first()
        .click();
      const [uploadRes, saveRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/sales/uploads/design-file" &&
            res.request().method() === "POST",
        ),
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${order.id}/design-file` &&
            res.request().method() === "POST",
        ),
        pasteImageDesign(sales, "replacement.png"),
      ]);
      expect(uploadRes.status()).toBe(201);
      expect(saveRes.status()).toBe(200);
      const replacedKey = ((await uploadRes.json()) as { key: string }).key;
      expect(replacedKey).not.toBe(designKey);
      designKey = replacedKey;
      await expect(sales.getByTestId("sales-design-preview")).toHaveAttribute(
        "src",
        `/api/sales/designs/${replacedKey}`,
      );
      await expect(sales.getByTestId("sales-design-frame")).not.toContainText(
        "design-file-",
      );
      await expect(sales.getByTestId("sales-design-replace")).toBeVisible();
    });

    await test.step("Sales confirms to sale, then reload re-reads the stored design key", async () => {
      const [confirmRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${order.id}/confirm` &&
            res.request().method() === "POST",
        ),
        sales.getByTestId("sales-confirm").click(),
      ]);
      expect(confirmRes.status()).toBe(200);
      await sales.goto("/sales");
      await sales.reload();
      const row = sales.getByTestId(`sales-row-${order.code}`);
      await expect(row).toContainText(`Upload ${stamp}`);
      await captureEvidence(sales, "s5-design-upload-reload");
    });

    await test.step("The stored design link serves the uploaded PNG", async () => {
      const fresh = await newPage(browser, SALES_PHONE);
      await fresh.goto(`/sales?open=${order.id}`);
      await expect(fresh.getByTestId("sales-view-pill")).toHaveText("Đã chốt");
      await expect(fresh.getByTestId("sales-design-preview")).toHaveAttribute(
        "src",
        `/api/sales/designs/${designKey}`,
      );
      await expect(fresh.getByTestId("sales-design-frame")).not.toContainText(
        "design-file-",
      );
      const design = await fresh.request.get(`/api/sales/designs/${designKey}`);
      expect(design.status()).toBe(200);
      expect(design.headers()["content-type"]).toBe("image/png");
      await captureEvidence(fresh, "s5-design-upload-drawer");
      await fresh.context().close();
      await sales.context().close();
    });
  },
);

test(
  "S5b order view note sits below workspace and above history, and empty design attaches by drag-and-drop in one step",
  { tag: ["@S5"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();
    const note = `Giao gấp ${stamp}`;

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const ngcsId = await seedPricedNgcs(
      director,
      stamp,
      "red",
      "Túi NGCS đỏ thả tệp",
    );
    const customerId = await seedCustomer(
      director,
      stamp,
      sellerId,
      "postpaid",
      "Attach",
    );
    await director.context().close();

    const sales = await newPage(browser, SALES_PHONE);
    const createRes = await api(sales, "POST", "/api/sales/orders", {
      customerId,
      brand: "Attach",
      orderType: "new_print",
      designFileKey: "",
      note,
      lines: [{ productId: ngcsId, quantity: 1000, unitPrice: 9400 }],
    });
    expect(createRes.status).toBe(201);
    const order = must(createRes.order, "order");

    await test.step("Note block renders below the workspace panel and above Lịch sử sửa, not between table and summary", async () => {
      await sales.goto(`/sales?open=${order.id}`);
      await expect(sales.getByTestId("sales-order-note")).toContainText(note);
      const layout = await sales.evaluate(() => {
        const table = document.querySelector(
          '[data-testid="sales-view-lines"]',
        );
        const summary = document.querySelector(".order-summary");
        const noteBlock = document.querySelector(".order-note-inline");
        const history = Array.from(
          document.querySelectorAll(".drawer-view__body > .sales-details"),
        ).find((node) =>
          node.querySelector("summary")?.textContent?.startsWith("Lịch sử sửa"),
        );
        if (!table || !summary || !noteBlock || !history) return null;
        const follows = (left: Node, right: Node) =>
          Boolean(
            left.compareDocumentPosition(right) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          );
        return {
          tableNextIsSummary: table.nextElementSibling === summary,
          summaryBeforeNote: follows(summary, noteBlock),
          noteBeforeHistory: follows(noteBlock, history),
          noteNextIsHistory: noteBlock.nextElementSibling === history,
          noteText: noteBlock.textContent,
        };
      });
      expect(layout).toMatchObject({
        tableNextIsSummary: true,
        summaryBeforeNote: true,
        noteBeforeHistory: true,
        noteNextIsHistory: true,
      });
      expect(layout?.noteText).toContain(note);
      await expect(sales.getByTestId("sales-linked-docs")).toHaveCSS(
        "border-bottom-width",
        "0px",
      );
      await expect(sales.getByTestId("sales-order-note")).toHaveCSS(
        "border-top-width",
        "1px",
      );
      await captureEvidence(sales, "s5b-order-view-note-layout");
      const mobile = await newPage(browser, SALES_PHONE);
      try {
        await mobile.setViewportSize({ width: 390, height: 844 });
        await mobile.goto(`/sales?open=${order.id}`);
        const mobileNote = mobile.getByTestId("sales-order-note");
        await expect(mobileNote).toContainText(note);
        await expect(mobile.getByTestId("sales-linked-docs")).toHaveCount(0);
        await expect(mobileNote).toHaveCSS("border-top-width", "1px");
        const productValue = mobile
          .locator(".mobile-order-line__details .num-tabular")
          .first();
        const total = mobile.getByTestId("sales-money-total");
        await expect(productValue).toHaveCSS("text-align", "left");
        await expect(total).toHaveCSS("text-align", "left");
        // Read both coordinates after the drawer stops sliding horizontally.
        await mobile.locator(".drawer-panel").evaluate(async (panel) => {
          await Promise.all(
            panel.getAnimations().map((animation) => animation.finished),
          );
        });
        expect((await productValue.boundingBox())?.x).toBeCloseTo(
          (await total.boundingBox())?.x ?? -1,
        );
        await mobileNote.scrollIntoViewIfNeeded();
        await captureEvidence(mobile, "s5b-mobile-order-note");
      } finally {
        await mobile.context().close();
      }
    });

    await test.step("Empty design frame is a minimal + Thêm hình zone with no raw key input or separate save button", async () => {
      await expect(sales.getByTestId("sales-design-dropzone")).toContainText(
        "+ Thêm hình",
      );
      await expect(sales.getByTestId("sales-design-input")).toHaveCount(0);
      await expect(sales.getByTestId("sales-design-replace")).toHaveCount(0);
      await expect(sales.getByTestId("sales-design-clear")).toHaveCount(0);
      await expect(sales.getByTestId("sales-design-upload")).toHaveCount(1);
      await expect(sales.getByText("Khóa tệp thiết kế mới")).toHaveCount(0);
      await expect(sales.getByText("Lưu tệp")).toHaveCount(0);
      await expect(sales.getByText("Đổi tệp")).toHaveCount(0);
    });

    await test.step("Dropping an image uploads and saves the design in one step", async () => {
      const dataTransfer = await sales.evaluateHandle((base64) => {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index);
        }
        const file = new File([bytes], "dropped.png", { type: "image/png" });
        const transfer = new DataTransfer();
        transfer.items.add(file);
        return transfer;
      }, DESIGN_PNG.toString("base64"));
      const [uploadRes, saveRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/sales/uploads/design-file" &&
            res.request().method() === "POST",
        ),
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${order.id}/design-file` &&
            res.request().method() === "POST",
        ),
        sales
          .getByTestId("sales-design-frame")
          .dispatchEvent("drop", { dataTransfer }),
      ]);
      await dataTransfer.dispose();
      expect(uploadRes.status()).toBe(201);
      expect(saveRes.status()).toBe(200);
      const key = ((await uploadRes.json()) as { key: string }).key;
      await expect(sales.getByTestId("sales-design-preview")).toHaveAttribute(
        "src",
        `/api/sales/designs/${key}`,
      );
      await expect(sales.getByTestId("sales-design-frame")).not.toContainText(
        "design-file-",
      );
      await expect(sales.getByTestId("sales-design-dropzone")).toHaveCount(0);
      await expect(sales.getByTestId("sales-design-replace")).toBeVisible();
      const stored = await api(sales, "GET", `/api/sales/orders/${order.id}`);
      expect(
        (stored.order as { designFileKey?: string } | undefined)?.designFileKey,
      ).toBe(key);
      await captureEvidence(sales, "s5b-order-view-attached");
    });

    await test.step("Edit drawer reuses the compact frame and its clear button empties the preview", async () => {
      await sales.getByTestId("sales-edit-start").click();
      await expect(sales.getByTestId("sales-design-clear")).toBeVisible();
      await captureEvidence(sales, "s5b-edit-design-frame");
      await sales.getByTestId("sales-design-clear").click();
      await expect(sales.getByTestId("sales-design-dropzone")).toBeVisible();
      await expect(sales.getByTestId("sales-design-preview")).toHaveCount(0);
      await captureEvidence(sales, "s5b-edit-design-cleared");
      await sales.getByTestId("sales-edit-cancel").click();
      await expect(sales.getByTestId("sales-design-preview")).toBeVisible();
      await sales.context().close();
    });
  },
);

test(
  "S3 Rotogravure cylinder Gate 1 order, QLSX route switch, workshop_manager commercial lock, and book isolation",
  { tag: ["@S2", "@S3"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const custA = await seedCustomer(
      director,
      stamp,
      sellerId,
      "prepaid",
      "Cà Phê A",
    );
    const custB = await seedCustomer(
      director,
      stamp + 1,
      sellerId,
      "postpaid",
      "Khách B",
    );
    const rotoCustA = await seedCustomRotoPouch(
      director,
      stamp,
      custA,
      "Túi Màng Ghép A",
      "5000",
    );

    let rotoId: string;
    let workshop: Page;
    let accountant: Page;
    let sales: Page;
    await test.step("Direct rotogravure new_print with 2 cylinders * 2,000,000", async () => {
      const rotoDraftRes = await api(director, "POST", "/api/sales/orders", {
        customerId: custA,
        orderType: "new_print",
        designFileKey: "design/roto-bag.png",
        cylinderQuantity: 2,
        cylinderUnitPrice: 2_000_000,
        lines: [{ productId: rotoCustA, quantity: 1000, unitPrice: 5000 }],
      });
      expect(rotoDraftRes.status).toBe(201);
      rotoId = must(rotoDraftRes.order, "order").id;
    });

    await test.step("Goods 5,000,000 + cyl 4,000,000 -> VAT total 9,720,000; cylinder+VAT = 4,320,000", async () => {
      const unpaidCylConfirm = await api(
        director,
        "POST",
        `/api/sales/orders/${rotoId}/confirm`,
      );
      expect(unpaidCylConfirm.status).toBe(400);
      expect(unpaidCylConfirm.error).toBe("print_tool_unpaid");
    });

    await test.step("Pay cylinder VAT 4,320,000 -> still < 50% goods VAT (2,700,000) + cyl VAT (4,320,000) = 7,020,000 -> gate1_prepaid_unpaid", async () => {
      const pt1 = await api(director, "POST", "/api/money/vouchers", {
        partnerId: custA,
        orderId: rotoId,
        account: "sacom",
        amount: 4_320_000,
      });
      expect(pt1.status).toBe(201);
      const partialConfirm = await api(
        director,
        "POST",
        `/api/sales/orders/${rotoId}/confirm`,
      );
      expect(partialConfirm.status).toBe(400);
      expect(partialConfirm.error).toBe("gate1_prepaid_unpaid");
    });

    await test.step("Top up remaining 2,700,000 -> Confirm succeeds!", async () => {
      const pt2 = await api(director, "POST", "/api/money/vouchers", {
        partnerId: custA,
        orderId: rotoId,
        account: "sacom",
        amount: 2_700_000,
      });
      expect(pt2.status).toBe(201);
      const confirmed = await api(
        director,
        "POST",
        `/api/sales/orders/${rotoId}/confirm`,
      );
      expect(confirmed.status).toBe(200);
    });

    await test.step("QLSX opens /sales: NO Tạo đơn hàng, NO Sửa, NO Hủy đơn, YES 3-button Tuyến!", async () => {
      workshop = await newPage(browser, WORKSHOP_PHONE);
      await workshop.goto(`/sales?open=${rotoId}`);
      await expect(workshop.getByTestId("sales-create-open")).toHaveCount(0);
      await expect(workshop.getByTestId("sales-edit-start")).toHaveCount(0);
      await expect(workshop.getByTestId("sales-cancel-start")).toHaveCount(0);
      await expect(workshop.getByTestId("sales-route-block")).toBeVisible();

      const [routeRes] = await Promise.all([
        workshop.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${rotoId}/route` &&
            res.request().method() === "POST",
        ),
        workshop.getByTestId("sales-route-combine").click(),
      ]);
      expect(routeRes.status()).toBe(200);
      await expect(workshop.getByTestId("sales-route-combine")).toHaveClass(
        /is-on/,
      );
    });

    await test.step("QLSX cannot create/edit orders via API either (403)", async () => {
      expect(
        (
          await api(workshop, "POST", "/api/sales/orders", {
            customerId: custB,
            lines: [{ productId: rotoCustA, quantity: 100 }],
          })
        ).status,
      ).toBe(403);
    });

    await test.step("Accountant sets the invoice number with click-to-edit", async () => {
      accountant = await newPage(browser, ACCOUNTANT_PHONE);
      await accountant.goto(`/sales?open=${rotoId}`);
      await expect(accountant.getByTestId("sales-linked-docs")).toHaveAttribute(
        "open",
        "",
      );
      await expect(accountant.getByTestId("sales-invoice-pill")).toContainText(
        "Nhập hóa đơn",
      );
      await accountant.getByTestId("sales-invoice-pill").click();
      await accountant
        .getByTestId("sales-invoice-number-input")
        .fill("0001234");
      await snapArtifact(accountant, "before-invoice-number-note");
      const [invRes] = await Promise.all([
        accountant.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${rotoId}/invoiced` &&
            res.request().method() === "POST",
        ),
        accountant.getByTestId("sales-invoice-number-input").press("Enter"),
      ]);
      expect(invRes.status()).toBe(200);
      await expect(accountant.getByTestId("sales-invoiced-row")).toContainText(
        "Đã xuất",
      );
      await expect(accountant.getByTestId("sales-invoiced-row")).toContainText(
        "0001234",
      );
      await snapArtifact(accountant, "after-invoice-number-note");
    });

    await test.step("Invoice number note survives reload", async () => {
      await accountant.goto(`/sales?open=${rotoId}`);
      await expect(accountant.getByTestId("sales-linked-docs")).toHaveAttribute(
        "open",
        "",
      );
      await expect(accountant.getByTestId("sales-invoiced-row")).toContainText(
        "0001234",
      );
      await accountant.getByTestId("sales-invoice-pill").click();
      await expect(
        accountant.getByTestId("sales-invoice-number-input"),
      ).toHaveValue("0001234");
    });

    await test.step("Escape exits invoice edit without closing the Order Drawer", async () => {
      await expect(
        accountant.getByTestId("sales-invoice-number-input"),
      ).toBeVisible();
      await accountant
        .getByTestId("sales-invoice-number-input")
        .press("Escape");
      await expect(
        accountant.getByTestId("sales-invoice-number-input"),
      ).toHaveCount(0);
      await expect(accountant.getByTestId("sales-invoice-pill")).toBeVisible();
      await expect(accountant.getByTestId("sales-view-pill")).toHaveText(
        "Đã chốt",
      );
      await expect(accountant.getByTestId("sales-invoiced-row")).toContainText(
        "0001234",
      );
    });

    await test.step("Clearing the invoice number and saving empty un-marks the invoice", async () => {
      await accountant.getByTestId("sales-invoice-pill").click();
      await expect(
        accountant.getByTestId("sales-invoice-number-input"),
      ).toHaveValue("0001234");
      await accountant.getByTestId("sales-invoice-number-input").fill("");
      const [unmarkRes] = await Promise.all([
        accountant.waitForResponse(
          (res) =>
            new URL(res.url()).pathname ===
              `/api/sales/orders/${rotoId}/invoiced` &&
            res.request().method() === "POST",
        ),
        accountant.getByTestId("sales-invoice-number-input").blur(),
      ]);
      expect(unmarkRes.status()).toBe(200);
      await expect(accountant.getByTestId("sales-invoice-pill")).toContainText(
        "Nhập hóa đơn",
      );
      await expect(
        accountant.getByTestId("sales-invoiced-row"),
      ).not.toContainText("0001234");
      await accountant.goto(`/sales?open=${rotoId}`);
      await expect(accountant.getByTestId("sales-linked-docs")).toHaveAttribute(
        "open",
        "",
      );
      await expect(accountant.getByTestId("sales-invoice-pill")).toContainText(
        "Nhập hóa đơn",
      );
      await expect(
        accountant.getByTestId("sales-invoiced-row"),
      ).not.toContainText("0001234");
    });

    await test.step("Customer product ownership enforcement: rotoCustA owned by custA refused on custB", async () => {
      sales = await newPage(browser, SALES_PHONE);
      const crossCust = await api(sales, "POST", "/api/sales/orders", {
        customerId: custB,
        orderType: "new_print",
        designFileKey: "design/x.png",
        lines: [{ productId: rotoCustA, quantity: 500 }],
      });
      expect(crossCust.status).toBe(400);
      expect(crossCust.error).toBe("invalid_customer_product");
    });

    await test.step("Sales isolation closed", async () => {
      await director.context().close();
      await workshop.context().close();
      await accountant.context().close();
      await sales.context().close();
    });
  },
);

test.describe("draft cancel 2-step (UI ACT-01)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test(
    "S6 draft cancel needs 2-step confirm: 1st click shows confirm without posting, abort keeps draft, confirm cancels",
    { tag: ["@S6"] },
    async ({ browser, request }) => {
      test.setTimeout(240_000);
      await resetFixture(request);
      const stamp = Date.now();

      const director = await newPage(browser, DIRECTOR_PHONE);
      const sellerId = await salesIdOf(director, SALES_PHONE);
      const ngcsId = await seedPricedNgcs(
        director,
        stamp,
        "red",
        "Túi NGCS đỏ hủy nháp",
      );
      const customerId = await seedCustomer(
        director,
        stamp,
        sellerId,
        "postpaid",
        "Hủy Nháp",
      );
      await director.context().close();

      const sales = await newPage(browser, SALES_PHONE);
      let order: { id: string; code: string };
      await test.step("Sales creates a postpaid draft via UI (lands Sẵn sàng chốt)", async () => {
        await sales.goto("/sales");
        await sales.getByTestId("sales-create-open").click();
        await sales
          .getByTestId("sales-customer-select")
          .selectOption(customerId);
        await sales.getByTestId("sales-group-tui_ngcs").click();
        await sales.getByTestId("sales-brand-input").fill("Hủy Nháp");
        await sales.getByTestId("sales-product-picker").selectOption(ngcsId);
        await sales.getByTestId("sales-add-qty").fill("1000");
        await sales.getByTestId("sales-add-line").click();
        await uploadDesign(sales, "tui-ngcs-huy-nhap.png");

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
        await expect(sales.getByTestId("sales-view-pill")).toHaveText(
          "Sẵn sàng chốt",
        );
        await captureEvidence(sales, "s6-before-draft-actions");
        await snapArtifact(sales, "before-draft-actions");
      });

      await test.step("1st click on Hủy đơn shows confirm bar and posts nothing", async () => {
        let posted = false;
        sales.on("response", (res) => {
          if (
            new URL(res.url()).pathname ===
              `/api/sales/orders/${order.id}/cancel-draft` &&
            res.request().method() === "POST"
          ) {
            posted = true;
          }
        });
        await sales.getByTestId("sales-cancel-draft").click();
        await expect(
          sales.getByTestId("sales-cancel-draft-confirm"),
        ).toBeVisible();
        await expect(
          sales.getByTestId("sales-cancel-draft-abort"),
        ).toBeVisible();
        await captureEvidence(sales, "s6-after-draft-confirm-step");
        await snapArtifact(sales, "after-draft-confirm-step");
        await sales.waitForTimeout(500);
        expect(posted).toBe(false);
        await expect(sales.getByTestId("sales-view-pill")).toHaveText(
          "Sẵn sàng chốt",
        );
      });

      await test.step("Giữ lại aborts and keeps the draft intact", async () => {
        await sales.getByTestId("sales-cancel-draft-abort").click();
        await expect(
          sales.getByTestId("sales-cancel-draft-confirm"),
        ).toHaveCount(0);
        await expect(sales.getByTestId("sales-cancel-draft")).toBeVisible();
        await expect(sales.getByTestId("sales-view-pill")).toHaveText(
          "Sẵn sàng chốt",
        );
      });

      await test.step("Xác nhận hủy posts cancel-draft and cancels the order", async () => {
        await sales.getByTestId("sales-cancel-draft").click();
        const [cancelRes] = await Promise.all([
          sales.waitForResponse(
            (res) =>
              new URL(res.url()).pathname ===
                `/api/sales/orders/${order.id}/cancel-draft` &&
              res.request().method() === "POST",
          ),
          sales.getByTestId("sales-cancel-draft-confirm").click(),
        ]);
        expect(cancelRes.status()).toBe(200);
        const fresh = await newPage(browser, SALES_PHONE);
        await fresh.goto(`/sales?open=${order.id}`);
        await expect(fresh.getByTestId("sales-view-pill")).toHaveText("Đã hủy");
        await fresh.context().close();
        await sales.context().close();
      });
    },
  );
});

test(
  "S5 sales edits own draft PT inline; posted PT hides the edit button",
  { tag: ["@S1"] },
  async ({ browser, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    const director = await newPage(browser, DIRECTOR_PHONE);
    const sellerId = await salesIdOf(director, SALES_PHONE);
    const ngcsId = await seedPricedNgcs(
      director,
      stamp,
      "red",
      "Túi NGCS đỏ lớn",
    );
    const customerId = await seedCustomer(
      director,
      stamp,
      sellerId,
      "postpaid",
      "An Nhiên",
    );
    await director.context().close();

    const sales = await newPage(browser, SALES_PHONE);
    const created = await api(sales, "POST", "/api/sales/orders", {
      customerId,
      brand: "An Nhiên",
      orderType: "new_print",
      designFileKey: "design/tui-ngcs-a.png",
      lines: [{ productId: ngcsId, quantity: 1000 }],
    });
    expect(created.status).toBe(201);
    const order = must(created.order, "order") as {
      id: string;
      code: string;
    };

    const drafted = await api(sales, "POST", "/api/money/vouchers", {
      partnerId: customerId,
      orderId: order.id,
      account: "cash",
      amount: 1000000,
    });
    expect(drafted.status).toBe(201);
    const pt = must(drafted.voucher, "voucher") as {
      id: string;
      code: string;
      state: string;
    };
    expect(pt.state).toBe("draft");

    await test.step("own draft shows Sửa, saves edited amount, allocation and note", async () => {
      await sales.goto(`/sales?open=${order.id}`);
      const row = sales.getByTestId(`sales-voucher-row-${pt.code}`);
      await expect(row).toContainText("Nháp");
      await expect(sales.getByTestId(`sales-pt-edit-${pt.code}`)).toBeVisible();
      await sales.getByTestId(`sales-pt-edit-${pt.code}`).click();
      await sales.getByTestId("sales-pt-edit-amount").fill("1200000");
      await sales.getByTestId("sales-pt-edit-allocated").fill("1200000");
      const note = `Thu sua ${stamp}`;
      await sales.getByTestId("sales-pt-edit-note").fill(note);
      const [editRes] = await Promise.all([
        sales.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === `/api/money/vouchers/${pt.id}` &&
            res.request().method() === "PATCH",
        ),
        sales.getByTestId("sales-pt-edit-submit").click(),
      ]);
      expect(editRes.status()).toBe(200);
      const edited = (await editRes.json()) as {
        voucher: { amount: number; state: string; code: string };
      };
      expect(edited.voucher.amount).toBe(1200000);
      expect(edited.voucher.state).toBe("draft");
      expect(edited.voucher.code).toBe(pt.code);
      expect(editRes.request().postDataJSON()).toMatchObject({
        updatedAt: expect.any(String),
      });
      await expect(
        sales.getByTestId(`sales-voucher-row-${pt.code}`),
      ).toContainText("Nháp");
      await expect(
        sales.getByTestId(`sales-voucher-row-${pt.code}`),
      ).toContainText("1.200.000");
      await expectViewportFit(sales);
    });

    await test.step("sales cannot switch the draft away from van_phat", async () => {
      const switched = await api(
        sales,
        "PATCH",
        `/api/money/vouchers/${pt.id}`,
        {
          unit: "blowing_machine",
        },
      );
      expect(switched.status).toBe(403);
    });

    await test.step("stale sales edits answer 409", async () => {
      const stale = await api(sales, "PATCH", `/api/money/vouchers/${pt.id}`, {
        amount: 1300000,
        updatedAt: "2000-01-01T00:00:00.000Z",
      });
      expect(stale.status).toBe(409);
      expect(stale.error).toBe("concurrent_edit");
    });

    await test.step("a draft PT split across orders hides the single-order inline edit", async () => {
      const second = await api(sales, "POST", "/api/sales/orders", {
        customerId,
        brand: "An Nhiên",
        orderType: "new_print",
        designFileKey: "design/tui-ngcs-b.png",
        lines: [{ productId: ngcsId, quantity: 500 }],
      });
      expect(second.status).toBe(201);
      const order2 = must(second.order, "order") as {
        id: string;
        code: string;
      };
      const multi = await api(sales, "POST", "/api/money/vouchers", {
        partnerId: customerId,
        account: "cash",
        amount: 2000000,
        allocations: [
          {
            referenceType: "sales_order",
            referenceId: order.id,
            allocatedAmount: 1200000,
          },
          {
            referenceType: "sales_order",
            referenceId: order2.id,
            allocatedAmount: 800000,
          },
        ],
      });
      expect(multi.status).toBe(201);
      const multiPt = must(multi.voucher, "voucher") as {
        id: string;
        code: string;
        state: string;
      };
      expect(multiPt.state).toBe("draft");
      await sales.goto(`/sales?open=${order.id}`);
      const multiRow = sales.getByTestId(`sales-voucher-row-${multiPt.code}`);
      await expect(multiRow).toContainText("Nháp");
      await expect(
        sales.getByTestId(`sales-pt-edit-${multiPt.code}`),
      ).toHaveCount(0);
    });

    await test.step("posted PT hides the edit button", async () => {
      const accountant = await newPage(browser, ACCOUNTANT_PHONE);
      const approved = await api(
        accountant,
        "POST",
        `/api/money/vouchers/${pt.id}/approve`,
      );
      expect(approved.status).toBe(200);
      await accountant.context().close();

      await sales.goto(`/sales?open=${order.id}`);
      const row = sales.getByTestId(`sales-voucher-row-${pt.code}`);
      await expect(row).toContainText("Đã ghi sổ");
      await expect(sales.getByTestId(`sales-pt-edit-${pt.code}`)).toHaveCount(
        0,
      );
    });

    await test.step("390px mobile renders the workspace without overflow", async () => {
      await sales.setViewportSize({ width: 390, height: 844 });
      await sales.goto(`/sales?open=${order.id}`);
      await expectViewportFit(sales);
      await sales.screenshot({
        path: `${test.info().outputDir}/s5-draft-edit-mobile.png`,
        fullPage: false,
      });
      await sales.context().close();
    });
  },
);
