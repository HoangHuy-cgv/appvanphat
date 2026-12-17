import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const DIRECTOR = "0901000003";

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

type ChangeRow = {
  field: string;
  before: string | null;
  after: string | null;
  reason?: string | null;
  actorId: string;
  actorName: string | null;
};

type History = {
  history: ChangeRow[];
  lines: { lineId: string; history: ChangeRow[] }[];
};

async function readHistory(page: Page, orderId: string): Promise<History> {
  const answer = await api(page, "GET", `/api/sales/orders/${orderId}/history`);
  expect(answer.status).toBe(200);
  return {
    history: (answer.history ?? []) as ChangeRow[],
    lines: (answer.lines ?? []) as { lineId: string; history: ChangeRow[] }[],
  };
}

async function reportStageOutput(
  page: Page,
  workOrderId: string,
  stage: string,
  quantity: number,
): Promise<void> {
  const reported = await api(
    page,
    "POST",
    `/api/production/orders/${workOrderId}/stages/${stage}/output`,
    {
      quantity,
    },
  );
  expect(reported.status).toBe(200);
}

test(
  "S4 a human edit stores its actor and values while the automatic settlement writes no change row",
  { tag: ["@S4"] },
  async ({ page, request }) => {
    test.setTimeout(240_000);
    await resetFixture(request);
    const stamp = Date.now();

    await establishSession(page, DIRECTOR);

    const supplier = await api(page, "POST", "/api/catalog/partners", {
      name: `NCC sửa ${stamp}`,
      fullName: `NCC sửa ${stamp}`,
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
      name: `Màng sửa ${stamp}`,
      fullName: `Màng sửa ${stamp}`,
      group: "film",
      unit: "meter",
    });
    expect(film.status).toBe(201);
    const filmId = must(film.material as { id: string } | undefined, "film").id;

    const customer = await api(page, "POST", "/api/catalog/partners", {
      name: `Khách sửa ${stamp}`,
      fullName: `Khách sửa ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "postpaid",
    });
    expect(customer.status).toBe(201);
    const customerId = must(
      customer.partner as { id: string } | undefined,
      "customer",
    ).id;

    const product = await api(page, "POST", "/api/catalog/products", {
      name: `Túi sửa ${stamp}`,
      fullName: `Túi sửa ${stamp}`,
      productGroup: "laminated_pouch",
      printType: "rotogravure",
      pouchStyle: "stand_up_pouch",
      sealType: "none",
      closure: "open",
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

    const purchase = await api(page, "POST", "/api/purchase/orders", {
      origin: "stock",
      supplierId,
      lines: [
        {
          kind: "plain_film",
          materialId: filmId,
          quantity: 2000,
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
        lines: [{ lineId: purchaseLineId, quantity: 2000 }],
      },
    );
    expect(receipt.status).toBe(201);

    const created = await api(page, "POST", "/api/sales/orders", {
      customerId,
      orderType: "new_print",
      designFileKey: `design/edit-history-${stamp}.png`,
      lines: [{ productId, quantity: 1000, unitPrice: 5000 }],
    });
    expect(created.status).toBe(201);
    const orderId = must(
      created.order as { id: string } | undefined,
      "order",
    ).id;
    const orderCode = must(
      created.order as { code: string } | undefined,
      "order code",
    ).code;
    const confirmed = await api(
      page,
      "POST",
      `/api/sales/orders/${orderId}/confirm`,
    );
    expect(confirmed.status).toBe(200);
    const routed = await api(
      page,
      "POST",
      `/api/sales/orders/${orderId}/route`,
      { route: "in_house" },
    );
    expect(routed.status).toBe(200);
    const detail = await api(page, "GET", `/api/sales/orders/${orderId}`);
    const lineId = must(
      (detail.order as { lines: { id: string }[] }).lines[0]?.id,
      "sales line",
    );

    let afterEdit = 0;
    await test.step("a human quantity edit with Lý do sửa stores actor, field, before and after", async () => {
      const edited = await api(page, "PATCH", `/api/sales/orders/${orderId}`, {
        reason: "Khách đổi số lượng",
        lines: [{ id: lineId, productId, quantity: 1100, unitPrice: 5000 }],
      });
      expect(edited.status).toBe(200);

      const history = await readHistory(page, orderId);
      const lineHistory = must(
        history.lines.find((entry) => entry.lineId === lineId),
        "line history",
      ).history;
      const row = must(
        lineHistory.find((entry) => entry.field === "quantity"),
        "quantity change row",
      );
      expect(row.before).toBe("1000");
      expect(row.after).toBe("1100");
      expect(row.reason).toBe("Khách đổi số lượng");
      expect(row.actorName).toBe("Bảo");
      expect(row.actorId).not.toBe("");
      afterEdit = lineHistory.length;
      expect(afterEdit).toBeGreaterThan(0);

      await page.goto("/sales");
      await page.getByTestId(`sales-row-${orderCode}`).click();
      await expect(page.locator(".drawer-panel")).toBeVisible();
      await page.locator('summary:has-text("Lịch sử sửa")').click();
      const changeRows = page.getByTestId("change-log-row");
      const quantityRow = changeRows.filter({ hasText: "Số lượng" }).first();
      await expect(quantityRow).toContainText("Bảo");
      await expect(quantityRow).toContainText("1000");
      await expect(quantityRow).toContainText("1100");
    });

    await test.step("a terminal production report moves amount_to_collect and adds no change row", async () => {
      const workOrder = await api(page, "POST", "/api/production/orders", {
        origin: "sales",
        salesOrderLineId: lineId,
      });
      expect(workOrder.status).toBe(201);
      const workOrderId = must(
        workOrder.order as { id: string } | undefined,
        "work order",
      ).id;
      const approved = await api(
        page,
        "POST",
        `/api/production/orders/${workOrderId}/approve`,
      );
      expect(approved.status).toBe(200);

      for (const track of ["printedFilm", "plainFilmSlitting", "bottomFilm"]) {
        const prepped = await api(
          page,
          "PATCH",
          `/api/production/orders/${workOrderId}/material-prep/${track}`,
          { status: "ready" },
        );
        expect(prepped.status).toBe(200);
      }
      const laminated = await api(
        page,
        "POST",
        `/api/production/orders/${workOrderId}/stages/laminate/report`,
        {
          quantity: 100,
          complete: true,
          scrapKind: "laminated_film",
          scrapQuantity: 0,
        },
      );
      expect(laminated.status).toBe(200);

      await reportStageOutput(page, workOrderId, "cut", 900);
      expect(
        (
          await api(
            page,
            "POST",
            `/api/production/orders/${workOrderId}/stages/cut/complete`,
            { scrapKind: "laminated_film", scrapQuantity: 0 },
          )
        ).status,
      ).toBe(200);
      expect(
        (
          await api(
            page,
            "POST",
            `/api/production/orders/${workOrderId}/close`,
            {},
          )
        ).status,
      ).toBe(200);

      const settled = await api(page, "GET", `/api/sales/orders/${orderId}`);
      expect(settled.status).toBe(200);
      expect(
        (settled.order as { amountToCollect: number }).amountToCollect,
      ).toBe(4_860_000);

      const history = await readHistory(page, orderId);
      const lineHistory = must(
        history.lines.find((entry) => entry.lineId === lineId),
        "line history",
      ).history;
      expect(lineHistory).toHaveLength(afterEdit);
      const fields = [...history.history, ...lineHistory].map(
        (entry) => entry.field,
      );
      expect(fields).not.toContain("amount_to_collect");
      expect(fields).not.toContain("amountToCollect");
      expect(fields).not.toContain("total");
    });

    await page.context().close();
  },
);
