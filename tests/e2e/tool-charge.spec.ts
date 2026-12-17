import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const DIRECTOR = "0901000003";
const ACCOUNTANT = "0901000002";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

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

function must<T>(value: T | undefined, label = "value"): T {
  if (value === undefined) throw new Error(`missing ${label}`);
  return value;
}

async function newPage(page: Page, phone: string): Promise<Page> {
  await establishSession(page, phone);
  return page;
}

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

async function supplierWithFilm(page: Page, stamp: number, metres: number) {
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
    {
      lines: [{ lineId: purchaseLineId, quantity: metres }],
    },
  );
  expect(receipt.status).toBe(201);
  return filmId;
}

test(
  "S10 accountant creates a post-sale cylinder charge, a different approver posts it, Gate 2 holds, and a completed order refuses another",
  { tag: ["@S10"] },
  async ({ page, request, browser }) => {
    test.setTimeout(300_000);
    await resetFixture(request);
    const stamp = Date.now();

    await newPage(page, DIRECTOR);
    const filmId = await supplierWithFilm(page, stamp, 6000);

    const customer = await api(page, "POST", "/api/catalog/partners", {
      name: `Khách phí trục ${stamp}`,
      fullName: `Khách phí trục ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "postpaid",
    });
    expect(customer.status).toBe(201);
    const customerId = must(
      customer.partner as { id: string } | undefined,
      "customer",
    ).id;

    const product = await api(page, "POST", "/api/catalog/products", {
      name: `Túi phí trục ${stamp}`,
      fullName: `Túi phí trục ${stamp}`,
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
      customerId,
    });
    expect(product.status).toBe(201);
    const productId = must(
      product.product as { id: string } | undefined,
      "product",
    ).id;
    const bom = await api(
      page,
      "POST",
      `/api/catalog/products/${productId}/bom`,
      {
        lines: [{ materialId: filmId, quantity: "1.2" }],
      },
    );
    expect(bom.status).toBe(200);

    const created = await api(page, "POST", "/api/sales/orders", {
      customerId,
      orderType: "new_print",
      designFileKey: `design/tool-charge-${stamp}.png`,
      lines: [{ productId, quantity: 1000, unitPrice: 5000 }],
    });
    expect(created.status).toBe(201);
    const order = created.order as {
      id: string;
      code: string;
      lines: { id: string }[];
    };
    const lineId = must(order.lines[0], "sales line").id;
    expect(
      (await api(page, "POST", `/api/sales/orders/${order.id}/confirm`)).status,
    ).toBe(200);
    expect(
      (
        await api(page, "POST", `/api/sales/orders/${order.id}/route`, {
          route: "in_house",
        })
      ).status,
    ).toBe(200);

    const workOrderCreated = await api(page, "POST", "/api/production/orders", {
      origin: "sales",
      salesOrderLineId: lineId,
    });
    expect(workOrderCreated.status).toBe(201);
    const workOrder = workOrderCreated.order as { id: string; code: string };
    expect(
      (
        await api(
          page,
          "POST",
          `/api/production/orders/${workOrder.id}/approve`,
        )
      ).status,
    ).toBe(200);
    for (const track of ["printedFilm", "plainFilmSlitting", "bottomFilm"]) {
      expect(
        (
          await api(
            page,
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
          page,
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
          page,
          "POST",
          `/api/production/orders/${workOrder.id}/stages/cut/output`,
          { quantity: 1000 },
        )
      ).status,
    ).toBe(200);

    const printTool = await api(page, "POST", "/api/catalog/print-tools", {
      code: `TR${stamp}`,
      product: `Trục túi ${stamp}`,
      partnerId: customerId,
      location: "vanphat",
    });
    expect(printTool.status).toBe(201);
    const printToolId = must(
      printTool.printTool as { id: string } | undefined,
      "print tool",
    ).id;

    const accountant = await browser.newContext().then(async (context) => {
      const accountantPage = await context.newPage();
      await establishSession(accountantPage, ACCOUNTANT);
      return accountantPage;
    });

    let charge!: { id: string; code: string };
    await test.step("accountant creates a draft charge via API and the total does not move", async () => {
      await accountant.goto(`/sales?open=${order.id}`);
      await expect(accountant.getByTestId("sales-money-total")).toHaveText(
        "5.400.000 đ",
      );
      const createdCharge = await api(
        accountant,
        "POST",
        `/api/sales/orders/${order.id}/tool-charges`,
        {
          amount: 1000000,
          printToolId,
          note: "Trục mới phát sinh sau chốt đơn",
        },
      );
      expect(createdCharge.status).toBe(201);
      charge = must(
        createdCharge.charge as { id: string; code: string } | undefined,
        "charge",
      );
      expect(charge.code).toMatch(/^TC-\d{4}-\d{3}$/);
      await accountant.goto(`/sales?open=${order.id}`);
      await expect(
        accountant.getByTestId(`tool-charge-row-${charge.code}`),
      ).toContainText("Chờ duyệt");
      await expect(accountant.getByTestId("sales-money-total")).toHaveText(
        "5.400.000 đ",
      );
      await expect(
        accountant.getByTestId(`tool-charge-approve-${charge.code}`),
      ).toHaveCount(0);
      await captureEvidence(accountant, "s10-draft-does-not-change-money");
    });

    await test.step("the creator cannot approve their own draft", async () => {
      const self = await api(
        accountant,
        "POST",
        `/api/sales/orders/${order.id}/tool-charges/${charge.id}/approve`,
      );
      expect(self.status).toBe(400);
      expect(self.error).toBe("self_approval");
    });

    await test.step("the director approves and the order total plus receivable move by the pre-VAT charge", async () => {
      await page.goto(`/sales?open=${order.id}`);
      const [approved] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response
              .url()
              .endsWith(
                `/api/sales/orders/${order.id}/tool-charges/${charge.id}/approve`,
              ) && response.request().method() === "POST",
        ),
        page.getByTestId(`tool-charge-approve-${charge.code}`).click(),
      ]);
      expect(approved.status()).toBe(200);
      await expect(
        page.getByTestId(`tool-charge-row-${charge.code}`),
      ).toContainText("Đã duyệt");
      await expect(page.getByTestId("sales-money-tool-charge")).toHaveText(
        "1.000.000 đ",
      );
      await expect(page.getByTestId("sales-money-total")).toHaveText(
        "6.480.000 đ",
      );
      await expect(page.getByTestId("sales-money-receivable")).toHaveText(
        "6.480.000 đ",
      );
      await captureEvidence(page, "s10-approved-charge-changes-money");
    });

    await test.step("Gate 2 blocks the accessory step while the charge is unpaid, then lets it through", async () => {
      const blocked = await api(
        page,
        "POST",
        `/api/production/orders/${workOrder.id}/stages/accessories/output`,
        { quantity: 1000 },
      );
      expect(blocked.status).toBe(400);
      expect(blocked.error).toBe("gate2_receivable_unpaid");

      const collected = await api(page, "POST", "/api/money/vouchers", {
        partnerId: customerId,
        orderId: order.id,
        account: "sacom",
        amount: 6_480_000,
      });
      expect(collected.status).toBe(201);

      const allowed = await api(
        page,
        "POST",
        `/api/production/orders/${workOrder.id}/stages/accessories/output`,
        { quantity: 1000 },
      );
      expect(allowed.status).toBe(200);
      expect(
        (
          await api(
            page,
            "POST",
            `/api/production/orders/${workOrder.id}/stages/accessories/complete`,
            {
              scrapKind: "laminated_film",
              scrapQuantity: 0,
            },
          )
        ).status,
      ).toBe(200);
    });

    await test.step("a completed order refuses another charge", async () => {
      expect(
        (
          await api(
            page,
            "POST",
            `/api/production/orders/${workOrder.id}/stages/cut/complete`,
            { scrapKind: "laminated_film", scrapQuantity: 0 },
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await api(
            page,
            "POST",
            `/api/production/orders/${workOrder.id}/close`,
            {},
          )
        ).status,
      ).toBe(200);
      const upload = await page.request.post(
        "/api/inventory/uploads/delivery-photo",
        {
          headers: { "content-type": "image/png" },
          data: PNG_1X1,
        },
      );
      expect(upload.status()).toBe(201);
      const photoKey = ((await upload.json()) as { key: string }).key;

      const delivery = await api(page, "POST", "/api/inventory/deliveries", {
        salesOrderId: order.id,
        lines: [{ lineId, quantity: 1000 }],
        photoKey,
      });
      expect(delivery.status).toBe(201);
      const deliveryId = must(
        delivery.delivery as { id: string } | undefined,
        "delivery",
      ).id;
      expect(
        (
          await api(
            page,
            "POST",
            `/api/inventory/deliveries/${deliveryId}/confirm`,
          )
        ).status,
      ).toBe(200);

      const detail = await api(page, "GET", `/api/sales/orders/${order.id}`);
      expect(detail.status).toBe(200);
      const view = detail.order as {
        completed: boolean;
        orderReceivable: number;
        amountToCollect: number;
      };
      expect(view.completed).toBe(true);
      expect(view.orderReceivable).toBe(0);
      expect(view.amountToCollect).toBe(6_480_000);

      const refused = await api(
        accountant,
        "POST",
        `/api/sales/orders/${order.id}/tool-charges`,
        {
          amount: 500_000,
          printToolId,
          note: "Trục thứ hai",
        },
      );
      expect(refused.status).toBe(400);
      expect(refused.error).toBe("invalid_order_state");
    });

    await accountant.context().close();
    await page.context().close();
  },
);
