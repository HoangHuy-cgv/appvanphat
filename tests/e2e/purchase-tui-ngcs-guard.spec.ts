import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR = "0901000003";

test.use({ viewport: { width: 1920, height: 1080 } });

test(
  "a short tui_ngcs order never appears in Mua theo don",
  { tag: ["@P1"] },
  async ({ page, request }) => {
    await resetFixture(request);
    const stamp = Date.now();

    await establishSession(page, DIRECTOR);

    const customerResponse = await page.request.post("/api/catalog/partners", {
      data: {
        name: `KH guard ${stamp}`,
        fullName: `KH guard ${stamp}`,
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
        name: `Mang guard ${stamp}`,
        fullName: `Mang guard ${stamp}`,
        group: "film",
        unit: "kg",
      },
    });
    expect(filmResponse.status()).toBe(201);
    const filmMaterialId = (
      (await filmResponse.json()) as { material: { id: string } }
    ).material.id;

    const productResponse = await page.request.post("/api/catalog/products", {
      data: {
        name: `Tui NGCS guard ${stamp}`,
        fullName: `Tui NGCS guard ${stamp}`,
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
        silkPrintPrice: 1000,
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

    const seed = await page.request.post("/api/inventory/adjust", {
      data: {
        itemId: productId,
        warehouse: "van_phat",
        actualQuantity: 600,
        note: `Seed guard ${stamp}`,
      },
    });
    expect(seed.status()).toBe(201);

    const orderResponse = await page.request.post("/api/sales/orders", {
      data: {
        customerId,
        brand: `Guard ${stamp}`,
        orderType: "new_print",
        designFileKey: `design/guard-${stamp}.png`,
        lines: [{ productId, quantity: 1000, unitPrice: 9400 }],
      },
    });
    expect(orderResponse.status()).toBe(201);
    const orderId = ((await orderResponse.json()) as { order: { id: string } })
      .order.id;
    expect(
      (
        await page.request.post(`/api/sales/orders/${orderId}/confirm`)
      ).status(),
    ).toBe(200);

    await page.goto("/purchase");
    await expect(page.getByTestId("order-purchase-table")).toBeVisible();
    await expect(page.getByTestId(`need-row-${orderId}`)).toHaveCount(0);
  },
);
