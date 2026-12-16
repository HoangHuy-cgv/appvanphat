import type { DatabaseSync } from "node:sqlite";

import { expect, it } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import { seedPrintToolBaseline } from "./reset.ts";

type PrintToolRow = {
  code: string;
  product: string;
  partner_id: string | null;
  location: string;
  id: string;
  created_at: number;
  updated_at: number;
};

function printToolRows(db: DatabaseSync): PrintToolRow[] {
  return db
    .prepare(
      "select code, product, partner_id, location, id, created_at, updated_at from print_tool order by code",
    )
    .all() as PrintToolRow[];
}

it("seeds the print tool baseline without changing existing rows", async () => {
  const { db, env } = freshDatabase("v3-print-tool-baseline-");
  db.exec("pragma foreign_keys = on");
  db.exec(
    "insert into partner (id, code, name, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values " +
      "('partner-35', 'DT-00035', 'An Phat', 1, 'prepaid', 0, 'active', 0, 0), " +
      "('partner-36', 'DT-00036', 'Binh Minh', 1, 'postpaid', 0, 'active', 0, 0)",
  );
  db.exec(
    "insert into print_tool (id, code, partner_id, product, location, created_at, updated_at) " +
      "values ('carried-1', 'G9000001', null, 'Tui mi goi', 'trang_tin', 10, 20)",
  );

  const created: number[] = [];
  created.push(await seedPrintToolBaseline(env));
  const afterFirst = printToolRows(db);
  created.push(await seedPrintToolBaseline(env));
  const afterSecond = printToolRows(db);
  created.push(await seedPrintToolBaseline(env));
  const afterThird = printToolRows(db);

  expect(created).toEqual([3, 0, 0]);
  expect(afterFirst).toEqual([
    {
      code: "G4010806",
      product: "Túi cà phê 250g",
      partner_id: "partner-35",
      location: "vanphat",
      id: expect.any(String),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
    },
    {
      code: "G5021903",
      product: "Nhãn chai 1L",
      partner_id: null,
      location: "tue_nhi",
      id: expect.any(String),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
    },
    {
      code: "G9000001",
      product: "Tui mi goi",
      partner_id: null,
      location: "trang_tin",
      id: "carried-1",
      created_at: 10,
      updated_at: 20,
    },
    {
      code: "Z437761",
      product: "Màng ghép 500g",
      partner_id: "partner-36",
      location: "kien_tam",
      id: expect.any(String),
      created_at: expect.any(Number),
      updated_at: expect.any(Number),
    },
  ]);
  expect(afterSecond).toEqual(afterFirst);
  expect(afterThird).toEqual(afterSecond);
});
