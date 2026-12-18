import path from "node:path";

import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR = "0901000003";

const FILM_CATALOG = ["TRANG TÍN", "KIẾN TÂM", "TUỆ NHI"];

const STOCK_CATALOG = [
  "SUNGDO",
  "DONG YUN",
  "TIẾN PHÁT",
  "KIM MINH",
  "VÒI ACCESS",
  "TẠ MINH",
  "DAO LINH ĐẠT THÀNH",
];

const money = (value: number) =>
  `${new Intl.NumberFormat("vi-VN").format(value)} đ`;

test.use({ viewport: { width: 1920, height: 1080 } });

test(
  "purchase drawer sync: film and warehouse chips, meta, thumb, and thousand separators",
  { tag: ["@P1"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await establishSession(page, DIRECTOR);
    const stamp = Date.now();

    const customerRes = await page.request.post("/api/catalog/partners", {
      data: {
        name: `KH Drawer ${stamp}`,
        fullName: `KH Drawer ${stamp}`,
        roles: ["customer"],
        customerPaymentMode: "postpaid",
      },
    });
    expect(customerRes.status()).toBe(201);
    const { partner: customer } = (await customerRes.json()) as {
      partner: { id: string };
    };

    async function ensureSupplier(
      name: string,
      kind = "material",
    ): Promise<string> {
      const created = await page.request.post("/api/catalog/partners", {
        data: {
          name,
          fullName: name,
          roles: ["supplier"],
          supplierKind: kind,
          supplierPaymentMode: "postpaid",
        },
      });
      if (created.status() === 201) {
        const { partner } = (await created.json()) as {
          partner: { id: string };
        };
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

    const filmIds = new Map<string, string>();
    for (const name of FILM_CATALOG)
      filmIds.set(name, await ensureSupplier(name, "printed_film"));
    const stockIds = new Map<string, string>();
    for (const name of STOCK_CATALOG)
      stockIds.set(name, await ensureSupplier(name));
    await ensureSupplier(`NCC Phu ${stamp}`);
    await ensureSupplier("MỘC ẤN");

    const keoRes = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Keo Drawer ${stamp}`,
        fullName: `Keo Drawer ${stamp}`,
        group: "chemical",
        unit: "kg",
      },
    });
    expect(keoRes.status()).toBe(201);
    await keoRes.json();

    const voiRes = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Voi Drawer ${stamp}`,
        fullName: `Voi Drawer ${stamp}`,
        group: "accessory",
        unit: "piece",
      },
    });
    expect(voiRes.status()).toBe(201);

    const filmRes = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Mang Ghep Drawer ${stamp}`,
        fullName: `Mang Ghep Drawer ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(filmRes.status()).toBe(201);
    const { material: film } = (await filmRes.json()) as {
      material: { id: string };
    };

    const productRes = await page.request.post("/api/catalog/products", {
      data: {
        name: `Tui ghep Drawer ${stamp}`,
        fullName: `Tui ghep Drawer ${stamp}`,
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
        sellingPrice: "50000",
        customerId: customer.id,
      },
    });
    expect(productRes.status()).toBe(201);
    const { product } = (await productRes.json()) as {
      product: { id: string };
    };

    const bomRes = await page.request.post(
      `/api/catalog/products/${product.id}/bom`,
      {
        data: { lines: [{ materialId: film.id, quantity: "1", unit: "kg" }] },
      },
    );
    expect(bomRes.status()).toBe(200);

    const orderRes = await page.request.post("/api/sales/orders", {
      data: {
        customerId: customer.id,
        brand: `Drawer ${stamp}`,
        orderType: "new_print",
        designFileKey: "design/drawer-sync.png",
        lines: [
          {
            productId: product.id,
            productName: `Tui ghep Drawer ${stamp}`,
            quantity: "500",
            unitPrice: "50000",
          },
        ],
      },
    });
    expect(orderRes.status()).toBe(201);
    const { order: salesOrder } = (await orderRes.json()) as {
      order: { id: string; code: string };
    };

    expect(
      (
        await page.request.post(`/api/sales/orders/${salesOrder.id}/confirm`)
      ).status(),
    ).toBe(200);
    const routeRes = await page.request.post(
      `/api/sales/orders/${salesOrder.id}/route`,
      {
        data: { route: "combine" },
      },
    );
    expect(routeRes.status()).toBe(200);

    await test.step("order mode create: exact film trio, no stray chips", async () => {
      await page.goto("/purchase");
      const needRow = page.getByTestId(`need-row-${salesOrder.id}`);
      await expect(needRow).toBeVisible();
      await needRow.getByTestId("need-create-po-btn").click();
      await expect(page.locator(".drawer-panel")).toBeVisible();

      const filmChips = page.locator(
        '.drawer-panel [data-testid^="po-supplier-chip-"]',
      );
      await expect(filmChips).toHaveCount(3);
      await expect(filmChips).toHaveText(
        [...FILM_CATALOG].sort((a, b) => a.localeCompare(b, "vi")),
      );
      await expect(page.locator(".drawer-panel")).not.toContainText(
        `NCC Phu ${stamp}`,
      );
      await expect(page.locator(".drawer-panel")).not.toContainText("MỘC ẤN");

      const filmChip = page.getByTestId(
        `po-supplier-chip-${filmIds.get("TRANG TÍN")}`,
      );
      await expect(filmChip).toBeVisible();
      await expect(filmChip).toHaveText("TRANG TÍN");

      await expect(page.getByTestId("po-create-meta")).toContainText("In mới");
      const note = page.getByTestId("po-note-strip");
      await expect(note).toHaveCSS("border-top-width", "1px");
      await expect(note.locator("xpath=preceding-sibling::*[1]")).toHaveCSS(
        "border-bottom-width",
        "0px",
      );
      await expect(page.getByTestId("po-thumb")).toBeVisible();
      await expect(page.getByTestId("po-create-amount")).toBeVisible();

      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "purchase_drawer_sync_create_order.png",
        ),
        fullPage: true,
        animations: "disabled",
      });

      await filmChip.click();
      await page.getByPlaceholder("Chỉ ghi ngoại lệ").fill(`Giao sớm ${stamp}`);
      const [created] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/purchase/orders" &&
            response.request().method() === "POST",
        ),
        page.getByTestId("po-create-submit-btn").click(),
      ]);
      expect(created.status()).toBe(201);
    });

    let poId = "";
    await test.step("order mode view: supplier title, meta, note, thumb, 5-row ledger, expanded docs", async () => {
      const poRow = page.locator(`tr[data-testid^="po-row-"]`).first();
      await expect(poRow).toBeVisible();
      poId =
        (await poRow.getAttribute("data-testid"))?.replace(/^po-row-/, "") ??
        "";
      expect(poId).not.toBe("");

      await poRow.click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await expect(page.locator(".drawer-header__title")).toHaveText(
        "TRANG TÍN",
      );
      await expect(page.getByTestId("po-view-status")).toHaveText("Đã đặt");

      const meta = page.getByTestId("po-view-meta");
      await expect(meta).toContainText(`KH Drawer ${stamp}`);
      await expect(meta).toContainText("In mới");
      await expect(meta).toContainText("Kết hợp");

      await expect(page.getByTestId("po-note-strip")).toContainText(
        `Giao sớm ${stamp}`,
      );
      await expect(page.getByTestId("po-thumb")).toBeVisible();

      const stored = (
        (await (
          await page.request.get(`/api/purchase/orders/${poId}`)
        ).json()) as {
          order: { subtotal: number; vat: number; amount: number };
        }
      ).order;
      expect(stored.subtotal).toBe(25_000_000);
      await expect(page.getByTestId("po-subtotal")).toHaveText(
        money(25_000_000),
      );
      await expect(page.getByTestId("po-vat")).toHaveText(money(2_000_000));
      await expect(page.getByTestId("po-amount")).toHaveText(money(27_000_000));
      await expect(page.getByTestId("po-payable")).toHaveText(
        money(27_000_000),
      );

      const docs = page.getByTestId("po-view-docs");
      await expect(docs).toHaveAttribute("open", "");
      await expect(docs.getByTestId("purchase-docs-code")).toContainText(
        salesOrder.code,
      );
      await expect(docs.getByTestId("po-toggle-invoiced")).toBeVisible();

      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "purchase_drawer_sync_view_order.png",
        ),
        fullPage: true,
        animations: "disabled",
      });
      await page.locator(".drawer-header__close").click();
    });

    let stockPoId = "";
    await test.step("stock mode create: chip grid lists every active material supplier, lock dims the rest", async () => {
      await page.getByTestId("purchase-tab-stock").click();
      await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
      await page.getByTestId("stock-create-po-btn").click();
      await expect(page.locator(".drawer-panel")).toBeVisible();

      const listed = await page.request.get("/api/catalog/partners");
      expect(listed.status()).toBe(200);
      const { partners } = (await listed.json()) as {
        partners: Array<{
          name: string;
          status: string;
          supplier: { kind: string } | null;
        }>;
      };
      const expectedStock = partners
        .filter(
          (entry) =>
            entry.status === "active" && entry.supplier?.kind === "material",
        )
        .map((entry) => entry.name)
        .sort((a, b) => a.localeCompare(b, "vi"));
      expect(expectedStock).toEqual(
        expect.arrayContaining([
          ...STOCK_CATALOG,
          `NCC Phu ${stamp}`,
          "MỘC ẤN",
        ]),
      );

      const stockChips = page.locator(
        '.drawer-panel [data-testid^="po-supplier-chip-"]',
      );
      await expect(stockChips).toHaveCount(expectedStock.length);
      await expect(stockChips).toHaveText(expectedStock);
      await expect(page.locator(".drawer-panel")).not.toContainText("Vạn Phát");

      const stockChip = page.getByTestId(
        `po-supplier-chip-${stockIds.get("SUNGDO")}`,
      );
      await expect(stockChip).toBeVisible();
      await expect(stockChip).toHaveText("SUNGDO");

      await stockChip.click();
      const options = await page
        .getByTestId("po-line-material-0")
        .locator("option")
        .allTextContents();
      expect(options).toContain(`Keo Drawer ${stamp}`);
      expect(options).not.toContain(`Voi Drawer ${stamp}`);
      expect(options).not.toContain(`Mang Ghep Drawer ${stamp}`);

      await page.getByTestId("po-line-qty-0").fill("40");
      await expect(page.getByTestId("po-line-qty-0")).toHaveValue("40");
      await expect(page.getByTestId("po-line-price-0")).toHaveValue("50.000");
      await expect(page.getByTestId("po-unlock-supplier")).toBeVisible();
      await expect(
        page.locator(".drawer-panel .quote-chip.is-locked"),
      ).toHaveCount(expectedStock.length - 1);
      for (const name of STOCK_CATALOG.filter((entry) => entry !== "SUNGDO")) {
        await expect(
          page.getByTestId(`po-supplier-chip-${stockIds.get(name)}`),
        ).toBeDisabled();
      }

      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "purchase_drawer_sync_create_stock.png",
        ),
        fullPage: true,
        animations: "disabled",
      });

      await page.getByTestId("po-unlock-supplier").click();
      await expect(
        page.locator(".drawer-panel .quote-chip.is-locked"),
      ).toHaveCount(0);
      const dongYunChip = page.getByTestId(
        `po-supplier-chip-${stockIds.get("DONG YUN")}`,
      );
      await expect(dongYunChip).toBeEnabled();
      await dongYunChip.click();
      const unlockedOptions = await page
        .getByTestId("po-line-material-0")
        .locator("option")
        .allTextContents();
      expect(unlockedOptions).toEqual(
        expect.arrayContaining([
          `Keo Drawer ${stamp}`,
          `Voi Drawer ${stamp}`,
          `Mang Ghep Drawer ${stamp}`,
        ]),
      );

      await stockChip.click();
      const [created] = await Promise.all([
        page.waitForResponse(
          (response) =>
            new URL(response.url()).pathname === "/api/purchase/orders" &&
            response.request().method() === "POST",
        ),
        page.getByTestId("po-create-submit-btn").click(),
      ]);
      expect(created.status()).toBe(201);
      const createdBody = (await created.json()) as { order: { id: string } };
      stockPoId = createdBody.order.id;
      expect(stockPoId).not.toBe("");
    });

    await test.step("stock mode view: creator-only meta, 5-row ledger, expanded invoice docs", async () => {
      const stockRow = page
        .locator(`tr[data-testid^="stock-order-row-"]`)
        .first();
      await expect(stockRow).toBeVisible();
      await stockRow.click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await expect(page.locator(".drawer-header__title")).toHaveText("SUNGDO");

      const meta = page.getByTestId("po-view-meta");
      await expect(meta).not.toBeEmpty();
      await expect(meta).not.toContainText("In mới");
      await expect(page.getByTestId("po-thumb")).toHaveCount(0);
      await expect(page.getByTestId("po-note-strip")).toHaveCount(0);
      await expect(page.getByTestId("po-subtotal")).toHaveText(
        money(50_000_000),
      );
      await expect(page.getByTestId("po-vat")).toHaveText(money(4_000_000));
      await expect(page.getByTestId("po-amount")).toHaveText(money(54_000_000));
      await expect(page.getByTestId("po-payable")).toHaveText(
        money(54_000_000),
      );

      const docs = page.getByTestId("po-view-docs");
      await expect(docs).toHaveAttribute("open", "");
      await expect(docs.getByTestId("purchase-docs-code")).toHaveCount(0);
      await expect(docs.getByTestId("po-toggle-invoiced")).toBeVisible();

      await page.screenshot({
        path: path.join(
          test.info().outputDir,
          "purchase_drawer_sync_view_stock.png",
        ),
        fullPage: true,
        animations: "disabled",
      });
      await page.locator(".drawer-header__close").click();
    });

    await test.step("cancelling the stock PO from the view drawer zeroes its payable", async () => {
      const stockRow = page.getByTestId(`stock-order-row-${stockPoId}`);
      await expect(stockRow).toBeVisible();
      await stockRow.click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await page.getByTestId("po-cancel-open-btn").click();
      await page
        .getByTestId("po-cancel-reason-input")
        .fill("NCC ngung cung ung");
      await page.getByTestId("po-cancel-submit-btn").click();
      await expect(page.locator(".drawer-panel")).toBeHidden();
      await expect(stockRow).toContainText("Đã hủy");
      await page.getByRole("button", { name: "Tháng trước" }).click();
      await expect(stockRow).toHaveCount(0);
      await page.getByRole("button", { name: "Tháng này" }).click();
      await expect(stockRow).toContainText("Đã hủy");

      const stored = (await (
        await page.request.get(`/api/purchase/orders/${stockPoId}`)
      ).json()) as {
        order: { state: string; payable: number };
      };
      expect(stored.order.state).toBe("cancel");
      expect(stored.order.payable).toBe(0);
    });
  },
);
