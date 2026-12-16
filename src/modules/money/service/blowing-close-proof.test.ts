import assert from "node:assert/strict";

import { expect, it } from "vitest";

import { createFilmSaleRecord } from "../../cash/public.ts";
import { closeBlowingMonthRecord } from "./blowing-close.ts";
import { freshDatabase } from "../../../testing/db.ts";

const MONTH = "2026-09";
const NOW = new Date("2026-11-11T03:00:00.000Z");
const SEPT = new Date("2026-09-15T03:00:00.000Z");
const AT = Math.floor(SEPT.getTime() / 1000);

it("prints one stored blowing close beside the documents that derived it", async () => {
  const { db, env } = freshDatabase("v3-blowing-close-proof-");
  db.exec("pragma foreign_keys = on");
  db.exec(
    "insert into material (id, code, name, name_key, material_group, material_unit, status, created_at, updated_at) values " +
      "('film-proof', 'NVL-00090', 'Mang thoi PE', 'mang thoi pe', 'film', 'kg', 'active', 1, 1)",
  );
  db.exec(
    "insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values " +
      "('partner-proof', 'DT-00326', 'Tuệ Nhi', 'tuệ nhi', 1, 'prepaid', 0, 'active', 1, 1)",
  );
  await createFilmSaleRecord(
    env,
    {
      buyer: "van_phat",
      partnerId: null,
      materialId: "film-proof",
      quantityMicros: 100_000_000,
      unitPrice: 10_000,
      note: "Bán màng Vạn Phát",
    },
    "proof-accountant",
    SEPT,
  );
  await createFilmSaleRecord(
    env,
    {
      buyer: "tue_nhi",
      partnerId: "partner-proof",
      materialId: "film-proof",
      quantityMicros: 50_000_000,
      unitPrice: 10_000,
      note: "Bán màng Tuệ Nhi",
    },
    "proof-accountant",
    SEPT,
  );
  db.exec(
    "insert into cash_voucher (id, code, kind, category, employee_id, account, unit, amount, state, settlement_month, note, created_by, posted_by, posted_at, created_at, updated_at) values " +
      "('proof-plastic', 'PC-2609-910', 'pay', 'raw_material_purchase', null, 'cash', 'blowing_machine', 200000, 'posted', null, 'Chi nhựa Máy thổi', 'proof-accountant', 'proof-accountant', " +
      AT +
      ", " +
      AT +
      ", " +
      AT +
      "), " +
      "('proof-electricity', 'PC-2609-911', 'pay', 'operations', null, 'cash', 'blowing_machine', 100000, 'posted', null, 'Chi điện Máy thổi', 'proof-accountant', 'proof-accountant', " +
      AT +
      ", " +
      AT +
      ", " +
      AT +
      "), " +
      "('proof-water', 'PC-2609-912', 'pay', 'operations', null, 'cash', 'blowing_machine', 50000, 'posted', null, 'Chi nước Máy thổi', 'proof-accountant', 'proof-accountant', " +
      AT +
      ", " +
      AT +
      ", " +
      AT +
      "), " +
      "('proof-salary', 'PC-2609-913', 'pay', 'salary', 'employee-proof', 'cash', 'blowing_machine', 300000, 'posted', null, 'Chi lương Máy thổi', 'proof-accountant', 'proof-accountant', " +
      AT +
      ", " +
      AT +
      ", " +
      AT +
      ")",
  );

  const close = await closeBlowingMonthRecord(
    env,
    MONTH,
    "proof-accountant",
    NOW,
  );
  const stored = db
    .prepare(
      "select month, revenue, cost, result, vp_share, tn_share from blowing_month_close where month = ?",
    )
    .get(MONTH) as Record<string, unknown>;
  const sales = db
    .prepare(
      "select code, buyer, partner_id, subtotal, vat_amount, total, state from blowing_film_sale order by code",
    )
    .all();
  const expenses = db
    .prepare(
      "select code, category, amount, note from cash_voucher where id like 'proof-%' order by code",
    )
    .all();
  const revenue = (sales as { subtotal: number }[]).reduce(
    (sum, sale) => sum + sale.subtotal,
    0,
  );
  const cost = (expenses as { amount: number }[]).reduce(
    (sum, expense) => sum + expense.amount,
    0,
  );
  assert.equal(stored.revenue, revenue);
  assert.equal(stored.cost, cost);
  assert.equal(close.revenue, 1_500_000);
  assert.equal(close.cost, 650_000);
  expect(stored).toMatchObject({
    month: MONTH,
    revenue: 1_500_000,
    cost: 650_000,
    result: 850_000,
  });
});
