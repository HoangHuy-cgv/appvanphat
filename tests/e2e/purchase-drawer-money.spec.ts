import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR = "0901000003";

const SYNTHETIC = {
  subtotal: 25_000_000,
  vat: 1_250_000,
  amount: 26_250_000,
} as const;

type BoardOrder = {
  id: string;
  subtotal: number;
  vat: number;
  amount: number;
  payable: number;
  lines: Array<{ lineAmount: number }>;
};

type Board = {
  orderQueue: unknown[];
  silkOrders: unknown[];
  stockOrders: BoardOrder[];
};

type CreatedOrder = {
  order: { id: string; subtotal: number; vat: number; amount: number };
};

const money = (value: number) =>
  `${new Intl.NumberFormat("vi-VN").format(value)} đ`;

test.use({ viewport: { width: 1920, height: 1080 } });

test(
  "purchase drawer shows the stored money of an order whose VAT is not 8 percent of its total",
  { tag: ["@P7"] },
  async ({ page, request }) => {
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    expect(SYNTHETIC.amount).toBe(SYNTHETIC.subtotal + SYNTHETIC.vat);
    expect(SYNTHETIC.vat).not.toBe(Math.round(SYNTHETIC.amount * 0.08));

    const stamp = Date.now();

    const supplierRes = await page.request.post("/api/catalog/partners", {
      data: {
        name: `NCC VAT ${stamp}`,
        fullName: `NCC VAT ${stamp}`,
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
        name: `Mang PET VAT ${stamp}`,
        fullName: `Mang PET VAT ${stamp}`,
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
    const created = (await poRes.json()) as CreatedOrder;
    const poId = created.order.id;
    expect(created.order.subtotal).toBe(SYNTHETIC.subtotal);
    expect(created.order.vat).toBe(2_000_000);
    expect(created.order.amount).toBe(27_000_000);

    let injected = 0;
    await page.route("**/api/purchase/screen", async (route) => {
      const response = await route.fetch();
      const board = (await response.json()) as Board;
      const target = board.stockOrders.find((order) => order.id === poId);
      if (!target)
        throw new Error(`the board payload carries no stock order ${poId}`);
      const linesTotal = target.lines.reduce(
        (sum, line) => sum + line.lineAmount,
        0,
      );
      expect(linesTotal).toBe(SYNTHETIC.subtotal);
      target.subtotal = SYNTHETIC.subtotal;
      target.vat = SYNTHETIC.vat;
      target.amount = SYNTHETIC.amount;
      target.payable = SYNTHETIC.amount;
      expect(target.subtotal).toBe(
        target.lines.reduce((sum, line) => sum + line.lineAmount, 0),
      );
      expect(target.vat).not.toBe(Math.round(target.amount * 0.08));
      injected += 1;
      await route.fulfill({ status: response.status(), json: board });
    });

    await page.goto("/purchase");
    await page.getByTestId("purchase-tab-stock").click();
    await expect(page.getByTestId("stock-purchase-table")).toBeVisible();
    const row = page.getByTestId(`stock-order-row-${poId}`);
    await expect(row).toBeVisible();
    await row.click();
    await expect(page.locator(".drawer-panel")).toBeVisible();

    await expect(page.getByTestId("po-subtotal")).toHaveText(
      money(SYNTHETIC.subtotal),
    );
    await expect(page.getByTestId("po-vat")).toHaveText(money(SYNTHETIC.vat));
    await expect(page.getByTestId("po-amount")).toHaveText(
      money(SYNTHETIC.amount),
    );
    expect(injected).toBeGreaterThan(0);

    const storedRes = await page.request.get(`/api/purchase/orders/${poId}`);
    expect(storedRes.status()).toBe(200);
    const stored = (await storedRes.json()) as CreatedOrder;
    expect(stored.order.vat).toBe(2_000_000);
    expect(stored.order.amount).toBe(27_000_000);
    expect(SYNTHETIC.vat).not.toBe(stored.order.vat);
  },
);
