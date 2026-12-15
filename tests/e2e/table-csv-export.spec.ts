import { readFile } from "node:fs/promises";

import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR = "0901000003";

test(
  "director exports the sales table as a UTF-8 BOM csv download",
  { tag: ["@CSV1"] },
  async ({ page, request }) => {
    await resetFixture(request);
    await establishSession(page, DIRECTOR);

    const stamp = Date.now();
    const customerName = `KH Xuất CSV ${stamp}`;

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
        brand: "Xuất CSV",
        orderType: "new_print",
        designFileKey: "design/xuat-csv.png",
        lines: [{ productId: product.id, quantity: 1000 }],
      },
    });
    expect(orderReply.status()).toBe(201);

    await page.goto("/sales?tab=pending");
    await expect(page.getByTestId("sales-table")).toBeVisible();
    await expect(page.getByTestId("export-sales-csv")).toBeVisible();

    const downloadPromise = page.waitForEvent("download");
    await page.getByTestId("export-sales-csv").click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/);

    const file = await download.path();
    expect(file).toBeTruthy();
    const raw = await readFile(file as string, "utf8");

    expect(raw.charCodeAt(0)).toBe(0xfeff);
    const lines = raw
      .replace(/^\uFEFF/, "")
      .trim()
      .split("\r\n");
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines[0]).toContain("Khách hàng");
    expect(raw).toContain(customerName);
  },
);
