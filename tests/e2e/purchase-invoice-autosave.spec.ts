import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR = "0901000003";

test.use({ viewport: { width: 1920, height: 1080 } });

test(
  "PO drawer invoice auto-save: blur saves, unchanged skips POST, Escape cancels",
  { tag: ["@P1"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    await establishSession(page, DIRECTOR);
    const stamp = Date.now();

    const supplierRes = await page.request.post("/api/catalog/partners", {
      data: {
        name: `NCC HD ${stamp}`,
        fullName: `NCC HD ${stamp}`,
        roles: ["supplier"],
        supplierKind: "material",
        supplierPaymentMode: "credit",
      },
    });
    expect(supplierRes.status()).toBe(201);
    const { partner: supplier } = (await supplierRes.json()) as {
      partner: { id: string };
    };

    const materialRes = await page.request.post("/api/catalog/materials", {
      data: {
        name: `Vat lieu HD ${stamp}`,
        fullName: `Vat lieu HD ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(materialRes.status()).toBe(201);
    const { material } = (await materialRes.json()) as {
      material: { id: string };
    };

    const poRes = await page.request.post("/api/purchase/orders", {
      data: {
        origin: "stock",
        supplierId: supplier.id,
        lines: [
          {
            kind: "plain_film",
            materialId: material.id,
            quantity: "1000",
            unit: "kg",
            unitPrice: 25000,
          },
        ],
      },
    });
    expect(poRes.status()).toBe(201);
    const { order: po } = (await poRes.json()) as { order: { id: string } };
    expect(po.id).not.toBe("");

    await test.step("open the PO drawer with linked documents expanded", async () => {
      await page.goto("/purchase");
      await page.getByTestId("purchase-tab-stock").click();
      await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
    });

    const poId = po.id;

    const poRow = page.getByTestId(`stock-order-row-${poId}`);
    await expect(poRow).toBeVisible();

    await poRow.click();
    await expect(page.locator(".drawer-panel")).toBeVisible();
    const docs = page.getByTestId("po-view-docs");
    await expect(docs).toHaveAttribute("open", "");
    await expect(docs.getByTestId("po-toggle-invoiced")).toContainText(
      "Nhập hóa đơn",
    );

    const invoicedPath = (id: string) => `/api/purchase/orders/${id}/invoiced`;

    await test.step("blur saves the new invoice number", async () => {
      await docs.getByTestId("po-toggle-invoiced").click();
      const input = docs.getByTestId("po-invoice-number-input");
      await expect(input).toBeFocused();
      await docs.screenshot({
        path: `${test.info().outputDir}/purchase-invoice-edit-focused.png`,
      });
      await input.fill("0004242");
      const [saved] = await Promise.all([
        page.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === invoicedPath(poId) &&
            res.request().method() === "POST",
        ),
        input.blur(),
      ]);
      expect(saved.status()).toBe(200);
      await expect(docs.getByTestId("po-invoiced-row")).toContainText(
        "0004242",
      );
    });

    let posts = 0;
    const countPosts = (url: string, method: string) => {
      if (new URL(url).pathname === invoicedPath(poId) && method === "POST")
        posts += 1;
    };
    const listener = (req: { url(): string; method(): string }) =>
      countPosts(req.url(), req.method());
    page.on("request", listener);

    await test.step("unchanged value blurs without POST", async () => {
      await docs.getByTestId("po-toggle-invoiced").click();
      const input = docs.getByTestId("po-invoice-number-input");
      await expect(input).toHaveValue("0004242");
      await input.blur();
      await expect(input).toHaveCount(0);
      await page.waitForTimeout(2000);
      expect(posts).toBe(0);
      await expect(docs.getByTestId("po-invoiced-row")).toContainText(
        "0004242",
      );
    });

    await test.step("Escape closes without saving", async () => {
      await docs.getByTestId("po-toggle-invoiced").click();
      const input = docs.getByTestId("po-invoice-number-input");
      await input.fill("9999999");
      await input.press("Escape");
      await expect(input).toHaveCount(0);
      await expect(docs.getByTestId("po-invoiced-row")).toContainText(
        "0004242",
      );
      await expect(docs.getByTestId("po-invoiced-row")).not.toContainText(
        "9999999",
      );
      await page.waitForTimeout(1500);
      expect(posts).toBe(0);
      page.off("request", listener);

      const stored = (await (
        await page.request.get(`/api/purchase/orders/${poId}`)
      ).json()) as {
        order: { invoiceNumber: string | null; invoiced: boolean };
      };
      expect(stored.order.invoiceNumber).toBe("0004242");
      expect(stored.order.invoiced).toBe(true);
    });

    await test.step("reload re-reads the stored invoice number", async () => {
      await page.reload();
      const reread = page.getByTestId(`stock-order-row-${poId}`);
      await expect(reread).toBeVisible();
      await reread.click();
      const redocs = page.getByTestId("po-view-docs");
      await expect(redocs).toHaveAttribute("open", "");
      await expect(redocs.getByTestId("po-invoiced-row")).toContainText(
        "0004242",
      );
    });
  },
);
