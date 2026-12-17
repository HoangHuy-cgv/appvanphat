import { seedPrintToolBaseline } from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";

const WIPE_GROUPS = [
  [
    "film_purchase",
    "scrap_sale",
    "cash_voucher_line",
    "cash_voucher",
    "cash_transfer",
    "account_opening_balance",
    "blowing_film_sale",
    "blowing_month_close",
  ],
  ["stock_ledger_entry"],
  ["delivery_line", "delivery"],
  [
    "work_order_step_scrap",
    "work_order_step",
    "work_order_stage",
    "work_order_material",
    "work_order_issue",
    "work_order_flag",
    "work_order",
  ],
  ["pouch_material_prep", "material_reservation", "sales_tool_charge"],
  ["sales_line_ledger", "sales_order_line", "sales_order"],
  ["quotation_line", "quotation"],
  ["receipt_line", "receipt", "purchase_order_line", "purchase_order"],
  ["print_job_line", "print_job"],
  ["stock_adjustment", "blowing_output", "stock_min_stock"],
  ["product_component", "product"],
  ["print_tool"],
  ["sign_in_attempt"],
] as const;

export const RESET_OWNED_TABLES = Object.freeze(WIPE_GROUPS.flat());

export const PRESERVED_TABLES = [
  "account",
  "change_log",
  "code_allocation",
  "employee",
  "import_marker",
  "material",
  "partner",
  "session",
  "user",
  "verification",
] as const;

const DELETE_GUARDS = [
  {
    name: "stock_ledger_entry_no_delete",
    createSql:
      "CREATE TRIGGER IF NOT EXISTS `stock_ledger_entry_no_delete` BEFORE DELETE ON `stock_ledger_entry` BEGIN SELECT RAISE(ABORT, 'stock_ledger_entry is append only'); END",
  },
  {
    name: "blowing_output_no_delete",
    createSql:
      "CREATE TRIGGER IF NOT EXISTS `blowing_output_no_delete` BEFORE DELETE ON `blowing_output` BEGIN SELECT RAISE(ABORT, 'blowing_output is append only'); END",
  },
  {
    name: "delivery_immutable_delete",
    createSql:
      "CREATE TRIGGER IF NOT EXISTS `delivery_immutable_delete` BEFORE DELETE ON `delivery`\n" +
      "WHEN OLD.`state` <> 'delivery_draft'\n" +
      "BEGIN SELECT RAISE(ABORT, 'a posted delivery is immutable'); END",
  },
  {
    name: "delivery_line_immutable_delete",
    createSql:
      "CREATE TRIGGER IF NOT EXISTS `delivery_line_immutable_delete` BEFORE DELETE ON `delivery_line`\n" +
      "WHEN (SELECT `state` FROM `delivery` WHERE `id` = OLD.`delivery_id`) <> 'delivery_draft'\n" +
      "BEGIN SELECT RAISE(ABORT, 'a posted delivery line is immutable'); END",
  },
] as const;

type FixtureResetResult = {
  stockLedgerEntriesCleared: number;
  cashDocumentsCleared: {
    voucherLines: number;
    vouchers: number;
    transfers: number;
    filmSales: number;
    monthCloses: number;
  };
  inventoryDocumentsCleared: {
    adjustments: number;
    outputs: number;
    minStocks: number;
  };
  productsCleared: number;
  printToolsCleared: number;
  printToolsSeeded: number;
  supplierDocumentsCleared: { purchaseOrders: number; printJobs: number };
};

async function countRows(env: Env, table: string): Promise<number> {
  const row = await env.DB.prepare(
    `select count(*) as total from ${table}`,
  ).first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function resetFixtureData(env: Env): Promise<FixtureResetResult> {
  const [
    stockLedgerEntriesCleared,
    voucherLines,
    vouchers,
    transfers,
    filmSales,
    monthCloses,
    adjustments,
    outputs,
    minStocks,
    productsCleared,
    printToolsCleared,
    purchaseOrders,
    printJobs,
  ] = await Promise.all([
    countRows(env, "stock_ledger_entry"),
    countRows(env, "cash_voucher_line"),
    countRows(env, "cash_voucher"),
    countRows(env, "cash_transfer"),
    countRows(env, "blowing_film_sale"),
    countRows(env, "blowing_month_close"),
    countRows(env, "stock_adjustment"),
    countRows(env, "blowing_output"),
    countRows(env, "stock_min_stock"),
    countRows(env, "product"),
    countRows(env, "print_tool"),
    countRows(env, "purchase_order"),
    countRows(env, "print_job"),
  ]);

  await env.DB.batch([
    ...DELETE_GUARDS.map(({ name }) =>
      env.DB.prepare(`drop trigger if exists ${name}`),
    ),
    ...RESET_OWNED_TABLES.map((table) =>
      env.DB.prepare(`delete from ${table}`),
    ),
    ...DELETE_GUARDS.map(({ createSql }) => env.DB.prepare(createSql)),
  ]);
  const printToolsSeeded = await seedPrintToolBaseline(env);
  return {
    stockLedgerEntriesCleared,
    cashDocumentsCleared: {
      voucherLines,
      vouchers,
      transfers,
      filmSales,
      monthCloses,
    },
    inventoryDocumentsCleared: { adjustments, outputs, minStocks },
    productsCleared,
    printToolsCleared,
    printToolsSeeded,
    supplierDocumentsCleared: { purchaseOrders, printJobs },
  };
}
