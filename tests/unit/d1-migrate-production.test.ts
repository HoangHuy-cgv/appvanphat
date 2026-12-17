import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { migrationFiles } from "../../scripts/lib/schema.mjs";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const scriptPath = path.join(root, "scripts/d1-migrate-production.mjs");
const fakeCf = path.join(root, "tests/fixtures/d1-fake-cf.mjs");

const RISKY = [
  "0030_sales_order_line_quantity_micros_positive.sql",
  "0031_drop_sales_quantity_lock.sql",
] as const;

const NEWEST = [
  "0032_print_tool_four_locations.sql",
  "0033_payment_modes_credit.sql",
  "0034_material_structured_attrs.sql",
  "0035_cash_voucher_categories.sql",
  "0036_cash_supplier_refund.sql",
  "0037_product_silk_print_price.sql",
  "0038_drop_purchase_noted.sql",
  "0039_purchase_supply.sql",
  "0040_inventory_stock.sql",
  "0041_inventory_units.sql",
  "0042_production.sql",
  "0043_sales_line_ledger.sql",
  "0044_production_stage_board.sql",
  "0045_delivery.sql",
  "0046_pouch_matrix_option_a.sql",
  "0047_stock_delivery_reference_and_delivery_immutability.sql",
  "0048_blowing_documents.sql",
  "0049_sales_tool_charge.sql",
  "0050_film_trades.sql",
  "0051_stock_ledger_film_purchase.sql",
  "0052_receipt_draft_photo.sql",
  "0053_blowing_resell_merge.sql",
  "0054_film_sale_allocation.sql",
  "0055_film_sale_receipt_category.sql",
  "0056_scrap_sale.sql",
  "0057_cash_voucher_unapproved.sql",
  "0058_production_claim_and_laminate_target.sql",
  "0059_account_opening_balance.sql",
  "0060_invoice_number_note.sql",
  "0061_supplier_catalog_cleanup.sql",
  "0062_blowing_film_sale_invoice.sql",
  "0063_stock_nonnegative_trigger.sql",
  "0064_partner_single_payment_mode.sql",
  "0065_product_full_name.sql",
  "0066_product_sea_blue.sql",
  "0067_supplier_printed_film_kind.sql",
  "0068_drop_sales_order_line_quantity.sql",
  "0069_material_group_mandatory.sql",
  "0070_strict_invoice_number.sql",
  "0071_drop_employee_station.sql",
  "0072_stock_ledger_created_indexes.sql",
  "0073_pouch_material_prep.sql",
  "0074_material_reservation.sql",
  "0075_material_offcut.sql",
] as const;

const QUERY_0030 =
  "select count(*) as n from sales_order_line where quantity_micros <= 0";
const QUERY_0031 = "select count(*) as n from sales_quantity_lock";
const QUERY_0032 =
  "select code from print_tool where location = 'at_customer' order by code";
const QUERY_0033 =
  "select count(*) as n from partner where supplier_kind = 'silk' and payment_mode <> 'credit'";

interface Query {
  contains: string;
  count?: number;
  codes?: string[];
  rows?: unknown[];
  error?: string;
}

interface Scenario {
  databases: { uuid: string; name: string }[];
  bookkeeping: boolean;
  applied: string[];
  appTables: number;
  pending: string[];
  after: string[];
  queries: Query[];
  applyExit: number;
}

function through(files: string[], last: number): string[] {
  return files.filter((file) => Number(file.slice(0, 4)) <= last);
}

function fromNumber(files: string[], first: number): string[] {
  return files.filter((file) => Number(file.slice(0, 4)) >= first);
}

async function base(): Promise<Scenario> {
  const files = await migrationFiles();
  return {
    databases: [{ uuid: "uuid-1", name: "baobivanphat-v3" }],
    bookkeeping: true,
    applied: through(files, 31),
    appTables: 20,
    pending: [...NEWEST],
    after: [],
    queries: [],
    applyExit: 0,
  };
}

async function run(overrides: Partial<Scenario>) {
  const scenario = { ...(await base()), ...overrides };
  const dir = mkdtempSync(path.join(os.tmpdir(), "d1-migrate-"));
  const scenarioPath = path.join(dir, "scenario.json");
  const statePath = path.join(dir, "state");
  const logPath = path.join(dir, "cf.log");
  writeFileSync(scenarioPath, JSON.stringify(scenario));
  const result = spawnSync(process.execPath, [scriptPath], {
    encoding: "utf8",
    timeout: 60000,
    env: {
      ...process.env,
      D1_CF_BIN: fakeCf,
      D1_FAKE_SCENARIO: scenarioPath,
      D1_FAKE_STATE: statePath,
      D1_FAKE_LOG: logPath,
    },
  });
  const calls = readFileSync(logPath, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as string[]);
  return { result, calls };
}

function applied(calls: string[][]): string[][] {
  return calls.filter(
    (call) => call.slice(0, 3).join(" ") === "d1 migrations apply",
  );
}

describe("production migration step", () => {
  it("resolves the database, proves the preflight, applies, reports, and backfills", async () => {
    const { result, calls } = await run({});

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("database: baobivanphat-v3 uuid-1");
    expect(result.stdout).toContain("d1_migrations: present");
    expect(result.stdout).toContain(`pending: ${NEWEST.join(" ")}`);
    expect(result.stdout).toContain("report 0032 at_customer: 0");
    expect(result.stdout).toContain("report 0033 silk_postpaid: 0");
    expect(result.stdout).toContain(`apply: ${NEWEST.length} pending`);
    expect(result.stdout).toContain("pending after apply: none");
    expect(result.stdout).toContain(
      "backfill material_spec: scanned 0, full 0, partial 0, unparsed 0",
    );

    expect(calls[0]).toEqual(["d1", "list", "--name", "baobivanphat-v3"]);
    expect(calls).toContainEqual([
      "d1",
      "query",
      "uuid-1",
      "--sql",
      QUERY_0032,
    ]);
    expect(calls).toContainEqual([
      "d1",
      "query",
      "uuid-1",
      "--sql",
      QUERY_0033,
    ]);
    expect(applied(calls)).toEqual([
      ["d1", "migrations", "apply", "uuid-1", "--dir", "drizzle"],
    ]);
  });

  it("fails on dirty data and never applies", async () => {
    const files = await migrationFiles();
    const { result, calls } = await run({
      applied: through(files, 29),
      pending: fromNumber(files, 30),
      queries: [
        { contains: QUERY_0030, count: 4 },
        { contains: QUERY_0031, count: 0 },
      ],
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      `migrate: FAILED ${RISKY[0]}: sales_order_line.quantity_micros <= 0 must be 0, found 4`,
    );
    expect(applied(calls)).toEqual([]);
  });

  it("fails when 0031 still holds rows", async () => {
    const files = await migrationFiles();
    const { result, calls } = await run({
      applied: through(files, 29),
      pending: fromNumber(files, 30),
      queries: [
        { contains: QUERY_0030, count: 0 },
        { contains: QUERY_0031, count: 2 },
      ],
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      `migrate: FAILED ${RISKY[1]}: sales_quantity_lock must hold 0 rows, found 2`,
    );
    expect(applied(calls)).toEqual([]);
  });

  it("fails when the bookkeeping table is missing on a populated database", async () => {
    const files = await migrationFiles();
    const { result, calls } = await run({
      bookkeeping: false,
      applied: [],
      pending: files,
      after: files,
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("d1_migrations: absent");
    expect(result.stdout).toContain(
      "d1_migrations is missing but the database has 20 application tables",
    );
    expect(applied(calls)).toEqual([]);
  });

  it("bootstraps a fresh database where both risky tables are absent", async () => {
    const files = await migrationFiles();
    const { result, calls } = await run({
      bookkeeping: false,
      applied: [],
      appTables: 0,
      pending: files,
      after: [],
      queries: [
        { contains: QUERY_0030, error: "no such table: sales_order_line" },
        { contains: QUERY_0031, error: "no such table: sales_quantity_lock" },
        {
          contains: "location = 'at_customer'",
          error: "no such table: print_tool",
        },
        { contains: "supplier_kind = 'silk'", error: "no such table: partner" },
      ],
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("d1_migrations: absent");
    expect(result.stdout).toContain(`precondition ${RISKY[0]}: 0 (must be 0)`);
    expect(result.stdout).toContain(`precondition ${RISKY[1]}: 0 (must be 0)`);
    expect(result.stdout).toContain("report 0032 at_customer: 0");
    expect(result.stdout).toContain("report 0033 silk_postpaid: 0");
    expect(result.stdout).toContain(`apply: ${files.length} pending`);
    expect(result.stdout).toContain("pending after apply: none");
    expect(applied(calls)).toHaveLength(1);
  });

  it("keeps a real query failure on 0031 out of the missing-table exemption", async () => {
    const files = await migrationFiles();
    const { result, calls } = await run({
      applied: through(files, 29),
      pending: fromNumber(files, 30),
      queries: [
        { contains: QUERY_0030, count: 0 },
        { contains: QUERY_0031, error: "authentication error" },
      ],
    });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("authentication error");
    expect(result.stdout).not.toContain(`precondition ${RISKY[1]}: 0`);
    expect(applied(calls)).toEqual([]);
  });

  it("fails the step when apply fails", async () => {
    const { result } = await run({ applyExit: 1 });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(
      "migrate: FAILED cf d1 migrations apply failed",
    );
    expect(result.stdout).not.toContain("pending after apply");
  });

  it("fails when a migration is still pending after apply", async () => {
    const { result } = await run({ after: [NEWEST[2]] });

    expect(result.status).toBe(1);
    expect(result.stdout).toContain(`pending after apply: ${NEWEST[2]}`);
    expect(result.stdout).toContain(
      `migrations remain after apply: ${NEWEST[2]}`,
    );
  });
});
