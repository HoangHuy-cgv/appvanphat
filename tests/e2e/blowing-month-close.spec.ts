import { resolveDatabaseName } from "../../scripts/lib/worktree.mjs";
import {
  establishSession,
  expect,
  expectViewportFit,
  resetFixture,
  test,
  type Page,
} from "./fixture.ts";

const ACCOUNTANT = "0901000002";
const DIRECTOR = "0901000003";
const MONTH = "2026-09";
const AT = Math.floor(Date.parse("2026-09-15T03:00:00.000Z") / 1000);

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
  await expect(page.getByTestId("blowing-search")).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByTestId("blowing-search")).toBeEnabled({
    timeout: 15000,
  });
}

async function approveExpenses(
  page: Page,
  notes: readonly string[],
): Promise<void> {
  await establishSession(page, DIRECTOR);
  const ids = await raw(
    page,
    `select id from cash_voucher where unit = 'blowing_machine' and state = 'unapproved' and note in (${notes.map((note) => `'${note}'`).join(", ")})`,
  );
  expect(ids.length).toBe(notes.length);
  for (const row of ids) {
    const id = row.id;
    if (typeof id !== "string") throw new Error("expense voucher id missing");
    const approved = await api(
      page,
      "POST",
      `/api/money/vouchers/${id}/approve`,
      {},
    );
    expect(approved).toMatchObject({ status: 200 });
  }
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
  "Y11 blowing documents derive and lock the month close",
  { tag: ["@Y11"] },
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
    const partner = await api(page, "POST", "/api/catalog/partners", {
      name: `Tuệ Nhi ${stamp}`,
      fullName: `Tuệ Nhi ${stamp}`,
      roles: ["customer"],
      customerPaymentMode: "postpaid",
    });
    expect(partner.status).toBe(201);
    const partnerId = (partner.partner as { id: string }).id;

    await establishSession(page, ACCOUNTANT);
    await page.goto("/blowing-documents");
    await expectViewportFit(page);
    await page.getByTestId("blowing-open-compose-doc").click();
    let dialog = page.getByRole("dialog");
    await dialog.getByTestId("blowing-doc-kind-output").click();
    await dialog
      .getByTestId("blowing-output-material")
      .selectOption(materialId);
    await dialog.getByTestId("blowing-output-quantity").fill("120.5");
    await expect(dialog.getByTestId("blowing-output-quantity")).toHaveValue(
      "120,5",
    );
    await dialog.getByTestId("blowing-output-note").fill("Sản lượng cuối ngày");
    await dialog
      .getByRole("button", { name: "Nhập sản lượng", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId("blowing-output-row")).toContainText(
      "120,5 kg",
    );

    const outputLedger = await raw(
      page,
      `select move, warehouse, unit, quantity_micros, reference_type from stock_ledger_entry where reference_type = 'blowing_output' and material_id = '${materialId}'`,
    );
    expect(outputLedger).toEqual([
      {
        move: "production_in",
        warehouse: "blowing_machine",
        unit: "kg",
        quantity_micros: 120_500_000,
        reference_type: "blowing_output",
      },
    ]);
    expect(
      await raw(
        page,
        `select count(*) as total from stock_ledger_entry where warehouse = 'van_phat' and material_id = '${materialId}'`,
      ),
    ).toEqual([{ total: 0 }]);

    await page.getByTestId("blowing-open-compose-doc").click();
    dialog = page.getByRole("dialog");
    await dialog.getByTestId("blowing-doc-kind-sale").click();
    await dialog.getByTestId("blowing-sale-material").selectOption(materialId);
    await dialog.getByTestId("blowing-sale-quantity").fill("100");
    await dialog.getByTestId("blowing-sale-price").fill("10000");
    await dialog.getByTestId("blowing-sale-note").fill("Bán màng Vạn Phát");
    await dialog.getByRole("button", { name: "Bán màng", exact: true }).click();
    await expect(dialog).toContainText("1.080.000 đ");
    await closeDrawer(page);

    await page.getByTestId("blowing-open-compose-doc").click();
    dialog = page.getByRole("dialog");
    await dialog.getByTestId("blowing-doc-kind-sale").click();
    await dialog
      .getByTestId("blowing-sale-buyer")
      .getByRole("button", { name: "Tuệ Nhi", exact: true })
      .click();
    await dialog.getByTestId("blowing-sale-partner").selectOption(partnerId);
    await dialog.getByTestId("blowing-sale-material").selectOption(materialId);
    await dialog.getByTestId("blowing-sale-quantity").fill("50");
    await dialog.getByTestId("blowing-sale-price").fill("10000");
    await dialog.getByTestId("blowing-sale-note").fill("Bán màng Tuệ Nhi");
    await dialog.getByRole("button", { name: "Bán màng", exact: true }).click();
    await expect(dialog).toContainText("540.000 đ");
    await closeDrawer(page);
    await expect(page.getByTestId("blowing-sale-row")).toHaveCount(2);

    const salesBefore = await raw(
      page,
      "select buyer, partner_id, subtotal, vat_rate, vat_amount, total, state from blowing_film_sale order by buyer",
    );
    expect(salesBefore).toEqual([
      {
        buyer: "tue_nhi",
        partner_id: partnerId,
        subtotal: 500_000,
        vat_rate: 8,
        vat_amount: 40_000,
        total: 540_000,
        state: "posted",
      },
      {
        buyer: "van_phat",
        partner_id: null,
        subtotal: 1_000_000,
        vat_rate: 8,
        vat_amount: 80_000,
        total: 1_080_000,
        state: "posted",
      },
    ]);
    expect(
      await raw(
        page,
        "select count(*) as total from stock_ledger_entry where reference_type = 'blowing_output'",
      ),
    ).toEqual([{ total: 1 }]);

    await page.goto("/blowing");
    for (const expense of [
      {
        category: "Mua NVL",
        salary: false,
        amount: "200000",
        note: "Chi nhựa Máy thổi",
      },
      {
        category: "Chi phí xưởng",
        salary: false,
        amount: "100000",
        note: "Chi điện Máy thổi",
      },
      {
        category: "Chi phí xưởng",
        salary: false,
        amount: "50000",
        note: "Chi nước Máy thổi",
      },
      {
        category: "Lương",
        salary: true,
        amount: "300000",
        note: "Chi lương Máy thổi",
      },
    ]) {
      await page.getByTestId("blowing-open-compose").click();
      dialog = page.getByRole("dialog");
      await dialog
        .getByTestId("money-document")
        .getByRole("button", { name: "Phiếu chi", exact: true })
        .click();
      await dialog
        .getByTestId("money-pay-category")
        .getByRole("button", { name: expense.category })
        .click();
      if (expense.salary)
        await dialog
          .getByTestId("money-pay-employee")
          .selectOption({ index: 1 });
      await dialog.getByTestId("money-pay-amount").fill(expense.amount);
      await dialog.getByTestId("money-pay-note").fill(expense.note);
      await dialog
        .getByRole("button", { name: "Tạo phiếu chi", exact: true })
        .click();
      await expect(dialog).toBeVisible();
      await closeDrawer(page);
    }
    await approveExpenses(page, [
      "Chi nhựa Máy thổi",
      "Chi điện Máy thổi",
      "Chi nước Máy thổi",
      "Chi lương Máy thổi",
    ]);
    const expenses = await raw(
      page,
      "select category, employee_id, amount, note from cash_voucher where unit = 'blowing_machine' and state = 'posted' and settlement_month is null and note in ('Chi nhựa Máy thổi', 'Chi điện Máy thổi', 'Chi nước Máy thổi', 'Chi lương Máy thổi') order by amount",
    );
    expect(expenses).toEqual([
      {
        category: "operations",
        employee_id: null,
        amount: 50_000,
        note: "Chi nước Máy thổi",
      },
      {
        category: "operations",
        employee_id: null,
        amount: 100_000,
        note: "Chi điện Máy thổi",
      },
      {
        category: "raw_material_purchase",
        employee_id: null,
        amount: 200_000,
        note: "Chi nhựa Máy thổi",
      },
      {
        category: "salary",
        employee_id: expect.any(String),
        amount: 300_000,
        note: "Chi lương Máy thổi",
      },
    ]);

    await raw(
      page,
      `update blowing_film_sale set created_at = ${AT}, updated_at = ${AT}`,
    );
    await raw(
      page,
      `update cash_voucher set created_at = ${AT}, updated_at = ${AT}, posted_at = ${AT} where unit = 'blowing_machine' and state = 'posted' and settlement_month is null and note in ('Chi nhựa Máy thổi', 'Chi điện Máy thổi', 'Chi nước Máy thổi', 'Chi lương Máy thổi')`,
    );
    await page.reload();
    await page.goto("/blowing");
    await page.getByTestId("blowing-month").selectOption(MONTH);
    await expect(page.locator(".money-kpi--static").nth(0)).toContainText(
      "1.500.000 đ",
    );
    await expect(page.locator(".money-kpi--static").nth(1)).toContainText(
      "650.000 đ",
    );
    await expect(page.locator(".money-kpi--static").nth(2)).toContainText(
      "850.000 đ",
    );

    const ignoredTotals = await api(page, "POST", "/api/money/blowing/close", {
      month: "2026-08",
      revenue: 123_456_789,
      cost: 98_765_432,
    });
    expect(ignoredTotals.status).toBe(201);
    expect(ignoredTotals.close).toMatchObject({
      month: "2026-08",
      revenue: 0,
      cost: 0,
      result: 0,
    });
    expect(
      await raw(
        page,
        "select month, revenue, cost, result from blowing_month_close where month = '2026-08'",
      ),
    ).toEqual([{ month: "2026-08", revenue: 0, cost: 0, result: 0 }]);

    await page.getByTestId("blowing-open-close").click();
    dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("1.500.000 đ");
    await expect(dialog).toContainText("650.000 đ");
    await dialog
      .getByRole("button", { name: "Chốt tháng", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);

    const close = await api(
      page,
      "GET",
      `/api/money/blowing/close?month=${MONTH}`,
    );
    expect(close.status).toBe(200);
    expect(close.close).toMatchObject({
      month: MONTH,
      revenue: 1_500_000,
      cost: 650_000,
      result: 850_000,
      vpShare: 425_000,
      tnShare: 425_000,
    });
    const stored = await raw(
      page,
      `select c.month, c.revenue, c.cost, c.result, c.vp_share, c.tn_share,
      (select sum(subtotal) from blowing_film_sale where state = 'posted') as sale_subtotal,
      (select sum(vat_amount) from blowing_film_sale where state = 'posted') as sale_vat,
      (select sum(amount) from cash_voucher where unit = 'blowing_machine' and state = 'posted' and settlement_month is null and note in ('Chi nhựa Máy thổi', 'Chi điện Máy thổi', 'Chi nước Máy thổi', 'Chi lương Máy thổi')) as voucher_cost
      from blowing_month_close c where c.month = '${MONTH}'`,
    );
    expect(stored).toEqual([
      {
        month: MONTH,
        revenue: 1_500_000,
        cost: 650_000,
        result: 850_000,
        vp_share: 425_000,
        tn_share: 425_000,
        sale_subtotal: 1_500_000,
        sale_vat: 120_000,
        voucher_cost: 650_000,
      },
    ]);

    const saleId = await raw(
      page,
      "select id from blowing_film_sale where buyer = 'van_phat'",
    );
    const id = saleId[0]?.id;
    expect(id).toBeDefined();
    if (typeof id !== "string") throw new Error("Vạn Phát sale missing");
    const edited = await api(page, "PATCH", `/api/money/blowing/sales/${id}`, {
      buyer: "van_phat",
      materialId,
      quantity: 200,
      unitPrice: 10_000,
      reason: "sau khi chốt",
    });
    expect(edited).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const cancelled = await api(
      page,
      "POST",
      `/api/money/blowing/sales/${id}/cancel`,
      { reason: "sau khi chốt" },
    );
    expect(cancelled).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });

    const currentMonth = currentIctMonth();
    await raw(
      page,
      `insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values ` +
        `('${currentMonth}', 0, 0, 0, 0, 0, 'employee-director', ${Math.floor(Date.now() / 1000)})`,
    );
    const sourceCounts = await raw(
      page,
      `select
      (select count(*) from blowing_output) as outputs,
      (select count(*) from blowing_film_sale) as sales,
      (select count(*) from cash_voucher) as vouchers,
      (select count(*) from stock_adjustment) as adjustments,
      (select count(*) from stock_ledger_entry) as ledger`,
    );
    const lockedOutput = await api(
      page,
      "POST",
      "/api/inventory/blowing-output",
      {
        materialId,
        quantity: 1,
        note: "Sau khi chốt tháng hiện tại",
      },
    );
    expect(lockedOutput).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const lockedSale = await api(page, "POST", "/api/money/blowing/sales", {
      buyer: "van_phat",
      materialId,
      quantity: 1,
      unitPrice: 10_000,
    });
    expect(lockedSale).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const lockedExpense = await api(page, "POST", "/api/money/payments", {
      category: "operations",
      account: "cash",
      unit: "blowing_machine",
      amount: 10_000,
      note: "Chi phí sau khi chốt tháng hiện tại",
    });
    expect(lockedExpense).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const lockedAdjustment = await api(page, "POST", "/api/inventory/adjust", {
      itemId: materialId,
      warehouse: "blowing_machine",
      actualQuantity: 1,
    });
    expect(lockedAdjustment).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      await raw(
        page,
        `select
        (select count(*) from blowing_output) as outputs,
        (select count(*) from blowing_film_sale) as sales,
        (select count(*) from cash_voucher) as vouchers,
        (select count(*) from stock_adjustment) as adjustments,
        (select count(*) from stock_ledger_entry) as ledger`,
      ),
    ).toEqual(sourceCounts);

    const payout = await api(page, "POST", "/api/money/blowing/payouts", {
      month: MONTH,
      owner: "van_phat",
      amount: 425_000,
      account: "cash",
    });
    expect(payout.status).toBe(201);
    expect(
      (await api(page, "GET", `/api/money/blowing/close?month=${MONTH}`)).close,
    ).toMatchObject({
      revenue: 1_500_000,
      cost: 650_000,
      result: 850_000,
    });
    await expectViewportFit(page);
    await page.screenshot({
      path: `${test.info().outputDir}/blowing-month-close.png`,
      fullPage: true,
    });
  },
);
