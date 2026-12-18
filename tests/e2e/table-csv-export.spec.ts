import { readFile } from "node:fs/promises";

import { establishSession, expect, resetFixture, test } from "./fixture.ts";

const DIRECTOR = "0901000003";

test(
  "director exports Sales and filtered Catalog tables as UTF-8 BOM CSV",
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

    for (const [tab, search, header] of [
      ["partner", customerName, "Đối tác"],
      ["material", `Màng gốc ${stamp}`, "Tên vật tư"],
      ["product", `Túi NGCS ${stamp}`, "Sản phẩm"],
      ["print-tool", "G123-0102", "Mã trục"],
      ["employee", DIRECTOR, "Số điện thoại"],
    ] as const) {
      if (tab === "print-tool") {
        const toolReply = await page.request.post("/api/catalog/print-tools", {
          data: {
            code: search,
            product: "Túi CSV",
            partnerId: customer.id,
            location: "vanphat",
          },
        });
        expect(toolReply.status()).toBe(201);
      }
      await page.goto(`/catalog?tab=${tab}&q=${encodeURIComponent(search)}`);
      const button = page.getByTestId(`export-catalog-${tab}-csv`);
      const pending = page.waitForEvent("download");
      await button.click();
      const csv = await readFile(await (await pending).path(), "utf8");
      const [headers, ...rows] = csv.trimEnd().split("\r\n");
      expect(headers?.charCodeAt(0)).toBe(0xfeff);
      expect(headers).toContain(header);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain(search);
    }
  },
);
