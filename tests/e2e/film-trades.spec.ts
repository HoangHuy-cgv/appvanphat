import path from "node:path";

import { resolveDatabaseName } from "../../scripts/lib/worktree.mjs";
import {
  establishSession,
  expect,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const ACCOUNTANT = "0901000002";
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

async function raw(
  page: Page,
  sql: string,
): Promise<Record<string, unknown>[]> {
  const listing = await page.request.get(
    "/cdn-cgi/local/explorer/api/d1/database",
  );
  expect(listing.ok()).toBeTruthy();
  const payload = (await listing.json()) as {
    result: { name: string; uuid: string }[];
  };
  const database = payload.result.find(
    (entry) => entry.name === resolveDatabaseName(),
  );
  expect(database).toBeDefined();
  if (!database) throw new Error("e2e database missing");
  const response = await page.request.post(
    `/cdn-cgi/local/explorer/api/d1/database/${database.uuid}/raw`,
    {
      data: { sql },
    },
  );
  expect(response.ok()).toBeTruthy();
  const rawPayload = (await response.json()) as {
    result?: {
      success?: boolean;
      results?:
        Record<string, unknown>[] | { columns: string[]; rows: unknown[][] };
    }[];
    columns?: string[];
    rows?: unknown[][];
  };
  if (rawPayload.result?.some((entry) => entry.success === false))
    throw new Error("raw query failed");
  const data = rawPayload.result?.[0]?.results;
  if (Array.isArray(data)) return data;
  const columns = data?.columns ?? rawPayload.columns;
  const rows = data?.rows ?? rawPayload.rows;
  if (columns === undefined || rows === undefined)
    throw new Error("raw query returned no rows");
  return rows.map((row) =>
    Object.fromEntries(columns.map((column, index) => [column, row[index]])),
  );
}

async function closeDrawer(page: Page): Promise<void> {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Đóng", exact: true }).click();
  await expect(page).not.toHaveURL(/[?&](panel|open|compose|sale|trade)=/, {
    timeout: 15000,
  });
  await expect(dialog).toHaveCount(0, { timeout: 15000 });
  await expect(page.getByTestId("blowing-open-compose-doc")).toBeEnabled({
    timeout: 15000,
  });
}

function currentIctMonth(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  return `${year}-${month}`;
}

test(
  "Y12 film trades copy the sale, stock Vạn Phát, and refuse a closed month",
  { tag: ["@Y12"] },
  async ({ page }) => {
    await resetFixture(page.request);
    await establishSession(page, DIRECTOR);
    const stamp = Date.now();
    const material = await api(page, "POST", "/api/catalog/materials", {
      name: `Màng thổi ${stamp}`,
      fullName: `Màng thổi ${stamp}`,
      group: "film",
      unit: "kg",
    });
    expect(material.status).toBe(201);
    const materialId = (material.material as { id: string }).id;

    await establishSession(page, ACCOUNTANT);
    const tueNhi = await api(page, "POST", "/api/catalog/partners", {
      name: `Tuệ Nhi ${stamp}`,
      fullName: `Tuệ Nhi ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "prepaid",
    });
    expect(tueNhi.status).toBe(201);
    const tueNhiId = (tueNhi.partner as { id: string }).id;
    const customer = await api(page, "POST", "/api/catalog/partners", {
      name: `Khách Tuệ Nhi ${stamp}`,
      fullName: `Khách Tuệ Nhi ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "prepaid",
    });
    expect(customer.status).toBe(201);
    const customerId = (customer.partner as { id: string }).id;

    await page.goto("/blowing-documents");

    await page.getByTestId("blowing-open-compose-doc").click();
    let dialog = page.getByRole("dialog");
    await dialog.getByTestId("blowing-doc-kind-sale").click();
    await dialog.getByTestId("blowing-sale-material").selectOption(materialId);
    await dialog.getByTestId("blowing-sale-quantity").fill("100");
    await dialog.getByTestId("blowing-sale-price").fill("10000");
    await dialog.getByTestId("blowing-sale-note").fill("Bán màng Vạn Phát");
    await dialog.getByRole("button", { name: "Bán màng", exact: true }).click();
    await expect(dialog).toContainText("1.080.000 đ");
    await closeDrawer(page);
    await page.screenshot({
      path: path.join(test.info().outputDir, "film-trades-purchase-copy.png"),
      fullPage: true,
    });

    const copied = await raw(
      page,
      "select seller, partner_id, film_sale_id, quantity_micros, subtotal, vat_amount, total, warehouse, state from film_purchase order by created_at",
    );
    expect(copied).toEqual([
      {
        seller: "blowing_machine",
        partner_id: null,
        film_sale_id: expect.any(String),
        quantity_micros: 100_000_000,
        subtotal: 1_000_000,
        vat_amount: 80_000,
        total: 1_080_000,
        warehouse: "van_phat",
        state: "posted",
      },
    ]);
    const purchaseId = String(
      (copied[0] as { film_sale_id: string }).film_sale_id,
    );
    const purchase = await raw(
      page,
      `select id from film_purchase where film_sale_id = '${purchaseId}'`,
    );
    const tradeId = String((purchase[0] as { id: string }).id);
    expect(
      await raw(
        page,
        `select move, warehouse, quantity_micros, reference_type from stock_ledger_entry where reference_id = '${tradeId}'`,
      ),
    ).toEqual([
      {
        move: "receipt",
        warehouse: "van_phat",
        quantity_micros: 100_000_000,
        reference_type: "film_purchase",
      },
    ]);

    const sale = await raw(
      page,
      "select id from blowing_film_sale where buyer = 'van_phat' order by created_at",
    );
    const saleId = String((sale[0] as { id: string }).id);
    const edited = await api(
      page,
      "PATCH",
      `/api/money/blowing/sales/${saleId}`,
      {
        buyer: "van_phat",
        materialId,
        quantity: 200,
        unitPrice: 11000,
        reason: "Sửa giá màng",
      },
    );
    expect(edited.status).toBe(200);
    expect(
      await raw(
        page,
        "select quantity_micros, unit_price, subtotal, vat_amount, total, state from film_purchase",
      ),
    ).toEqual([
      {
        quantity_micros: 200_000_000,
        unit_price: 11_000,
        subtotal: 2_200_000,
        vat_amount: 176_000,
        total: 2_376_000,
        state: "posted",
      },
    ]);
    expect(
      await raw(
        page,
        `select move, sum(quantity_micros) as quantity from stock_ledger_entry where reference_id = '${tradeId}' group by move order by move`,
      ),
    ).toEqual([
      { move: "film_purchase_cancel", quantity: -100_000_000 },
      { move: "receipt", quantity: 300_000_000 },
    ]);

    const cancelled = await api(
      page,
      "POST",
      `/api/money/blowing/sales/${saleId}/cancel`,
      { reason: "Hủy bán màng" },
    );
    expect(cancelled.status).toBe(200);
    expect(await raw(page, "select state from film_purchase")).toEqual([
      { state: "cancel" },
    ]);
    expect(
      await raw(
        page,
        `select sum(quantity_micros) as total from stock_ledger_entry where reference_id = '${tradeId}'`,
      ),
    ).toEqual([{ total: 0 }]);

    await page.getByTestId("blowing-open-compose-doc").click();
    dialog = page.getByRole("dialog");
    await dialog.getByTestId("blowing-doc-kind-purchase").click();
    await dialog.getByTestId("film-purchase-partner").selectOption(tueNhiId);
    await dialog.getByTestId("film-purchase-material").selectOption(materialId);
    await dialog.getByTestId("film-purchase-quantity").fill("50");
    await dialog.getByTestId("film-purchase-price").fill("10000");
    await dialog
      .getByTestId("film-purchase-note")
      .fill("Tuệ Nhi bán cho Vạn Phát");
    await dialog.getByRole("button", { name: "Mua màng", exact: true }).click();
    await expect(page.getByTestId("film-purchase-row")).toHaveCount(2);
    await page.screenshot({
      path: path.join(
        test.info().outputDir,
        "film-trades-tue-nhi-purchase.png",
      ),
      fullPage: true,
    });

    expect(
      await raw(
        page,
        "select seller, partner_id, film_sale_id, quantity_micros, subtotal, vat_amount, total, state from film_purchase order by created_at",
      ),
    ).toEqual([
      {
        seller: "blowing_machine",
        partner_id: null,
        film_sale_id: saleId,
        quantity_micros: 200_000_000,
        subtotal: 2_200_000,
        vat_amount: 176_000,
        total: 2_376_000,
        state: "cancel",
      },
      {
        seller: "tue_nhi",
        partner_id: tueNhiId,
        film_sale_id: null,
        quantity_micros: 50_000_000,
        subtotal: 500_000,
        vat_amount: 40_000,
        total: 540_000,
        state: "posted",
      },
    ]);
    const direct = await raw(
      page,
      `select id from film_purchase where seller = 'tue_nhi' and partner_id = '${tueNhiId}'`,
    );
    const directId = String((direct[0] as { id: string }).id);
    expect(
      await raw(
        page,
        `select move, warehouse, quantity_micros, reference_type from stock_ledger_entry where reference_id = '${directId}'`,
      ),
    ).toEqual([
      {
        move: "receipt",
        warehouse: "van_phat",
        quantity_micros: 50_000_000,
        reference_type: "film_purchase",
      },
    ]);

    const missingPartner = await api(
      page,
      "POST",
      "/api/money/blowing/purchases",
      {
        seller: "tue_nhi",
        materialId,
        quantity: 10,
        unitPrice: 10000,
      },
    );
    expect(missingPartner).toMatchObject({
      status: 400,
      error: "invalid_partner",
    });

    await page.getByTestId("blowing-open-compose-doc").click();
    dialog = page.getByRole("dialog");
    await dialog.getByTestId("blowing-doc-kind-sale").click();
    await dialog
      .getByTestId("blowing-sale-buyer")
      .getByRole("button", { name: "Tuệ Nhi", exact: true })
      .click();
    await dialog.getByTestId("blowing-sale-partner").selectOption(customerId);
    await dialog.getByTestId("blowing-sale-material").selectOption(materialId);
    await dialog.getByTestId("blowing-sale-quantity").fill("25");
    await dialog.getByTestId("blowing-sale-price").fill("12000");
    await dialog.getByTestId("blowing-sale-note").fill("Tuệ Nhi bán cho khách");
    await dialog.getByRole("button", { name: "Bán màng", exact: true }).click();
    await expect(dialog).toContainText("324.000 đ");
    await closeDrawer(page);
    const channelCode = String(
      (
        (
          await raw(
            page,
            "select code from blowing_film_sale where buyer = 'tue_nhi' order by created_at",
          )
        )[0] as { code: string }
      ).code,
    );
    await expect(page.getByText(channelCode).first()).toBeVisible();
    await page.screenshot({
      path: path.join(test.info().outputDir, "film-trades-customer-sale.png"),
      fullPage: true,
    });
    const customerSaleId = String(
      (
        (
          await raw(
            page,
            "select id from blowing_film_sale where buyer = 'tue_nhi' order by created_at",
          )
        )[0] as { id: string }
      ).id,
    );
    expect(
      await raw(
        page,
        `select buyer, partner_id, quantity_micros, subtotal, vat_amount, total, state from blowing_film_sale where id = '${customerSaleId}'`,
      ),
    ).toEqual([
      {
        buyer: "tue_nhi",
        partner_id: customerId,
        quantity_micros: 25_000_000,
        subtotal: 300_000,
        vat_amount: 24_000,
        total: 324_000,
        state: "posted",
      },
    ]);
    expect(
      await raw(
        page,
        "select sum(quantity_micros) as total from stock_ledger_entry where reference_type = 'film_purchase'",
      ),
    ).toEqual([{ total: 50_000_000 }]);

    const alias = await api(page, "POST", "/api/money/blowing/sales", {
      seller: "tue_nhi",
      customerId: customerId,
      materialId,
      quantity: 5,
      unitPrice: 10000,
    });
    expect(alias.status).toBe(201);
    expect(alias.sale).toMatchObject({
      seller: "tue_nhi",
      customerId,
      buyer: "tue_nhi",
      partnerId: customerId,
    });

    const extra = await api(page, "POST", "/api/money/blowing/sales", {
      buyer: "van_phat",
      materialId,
      quantity: 10,
      unitPrice: 10000,
    });
    expect(extra.status).toBe(201);
    const extraSaleId = (extra.sale as { id: string }).id;

    const board = await api(page, "GET", "/api/money/board");
    expect(board.status).toBe(200);
    const debts = board.blowingInternalDebts as {
      total: number;
      sellers: { seller: string; total: number }[];
    };
    expect(debts.total).toBe(108_000 + 324_000 + 54_000);
    expect(debts.sellers.map((entry) => entry.seller).sort()).toEqual([
      "tue_nhi",
      "van_phat",
    ]);
    expect(
      debts.sellers.find((entry) => entry.seller === "van_phat"),
    ).toMatchObject({ total: 108_000 });
    expect(
      debts.sellers.find((entry) => entry.seller === "tue_nhi"),
    ).toMatchObject({ total: 324_000 + 54_000 });
    await page.getByTestId("blowing-seller-tue-nhi").click();
    await expect(page.getByTestId("blowing-sale-row").first()).toBeVisible();
    await page.getByTestId("blowing-seller-all").click();

    const month = currentIctMonth();
    await raw(
      page,
      `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ('${month}', 0, 0, 0, 0, 0, 'employee-director', 1)`,
    );
    expect(
      await api(page, "POST", "/api/money/blowing/sales", {
        buyer: "van_phat",
        materialId,
        quantity: 1,
        unitPrice: 10000,
      }),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await api(page, "POST", "/api/money/blowing/purchases", {
        seller: "tue_nhi",
        partnerId: tueNhiId,
        materialId,
        quantity: 1,
        unitPrice: 10000,
      }),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await api(page, "POST", "/api/money/blowing/sales", {
        buyer: "tue_nhi",
        partnerId: customerId,
        materialId,
        quantity: 1,
        unitPrice: 10000,
      }),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await api(page, "PATCH", `/api/money/blowing/sales/${extraSaleId}`, {
        buyer: "van_phat",
        materialId,
        quantity: 2,
        unitPrice: 10000,
        reason: "Sửa trong tháng khóa",
      }),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await api(
        page,
        "POST",
        `/api/money/blowing/sales/${extraSaleId}/cancel`,
        { reason: "Hủy trong tháng khóa" },
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await api(
        page,
        "POST",
        `/api/money/blowing/purchases/${directId}/cancel`,
        { reason: "Hủy trong tháng khóa" },
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
    expect(
      await api(
        page,
        "POST",
        `/api/money/blowing/sales/${customerSaleId}/cancel`,
        {
          reason: "Hủy trong tháng khóa",
        },
      ),
    ).toMatchObject({ status: 400, error: "settled_month_locked" });
  },
);

test(
  "Y13 blowing film sale reload re-reads the stored row and amount",
  { tag: ["@Y13"] },
  async ({ page }) => {
    await resetFixture(page.request);
    await establishSession(page, DIRECTOR);
    const stamp = Date.now();
    const note = `Reread ${stamp}`;
    const material = await api(page, "POST", "/api/catalog/materials", {
      name: `Màng reread ${stamp}`,
      fullName: `Màng reread ${stamp}`,
      group: "film",
      unit: "kg",
    });
    expect(material.status).toBe(201);
    const materialId = (material.material as { id: string }).id;
    const materialName = `Màng reread ${stamp}`;

    await establishSession(page, ACCOUNTANT);
    await page.goto("/blowing-documents");

    await page.getByTestId("blowing-open-compose-doc").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByTestId("blowing-doc-kind-sale").click();
    await dialog.getByTestId("blowing-sale-material").selectOption(materialId);
    await dialog.getByTestId("blowing-sale-quantity").fill("100");
    await dialog.getByTestId("blowing-sale-price").fill("10000");
    await dialog.getByTestId("blowing-sale-note").fill(note);
    await dialog.getByRole("button", { name: "Bán màng", exact: true }).click();
    await expect(dialog).toContainText("1.080.000 đ");
    await closeDrawer(page);

    const created = await raw(
      page,
      `select id, code, subtotal, vat_amount, total from blowing_film_sale where note = '${note}' order by created_at`,
    );
    expect(created).toEqual([
      {
        id: expect.any(String),
        code: expect.any(String),
        subtotal: 1_000_000,
        vat_amount: 80_000,
        total: 1_080_000,
      },
    ]);
    const code = String((created[0] as { code: string }).code);

    await page.reload();
    await expect(page.getByText(code).first()).toBeVisible();
    await expect(
      page.getByTestId("blowing-sale-row").filter({ hasText: code }).first(),
    ).toContainText("1.080.000");
    await page.screenshot({
      path: path.join(
        test.info().outputDir,
        "film-trades-sale-reload-reread.png",
      ),
      fullPage: true,
    });

    expect(
      await raw(
        page,
        `select subtotal, vat_amount, total, state from blowing_film_sale where code = '${code}'`,
      ),
    ).toEqual([
      {
        subtotal: 1_000_000,
        vat_amount: 80_000,
        total: 1_080_000,
        state: "posted",
      },
    ]);
    await expect(page.getByText(materialName).first()).toBeVisible();
  },
);
