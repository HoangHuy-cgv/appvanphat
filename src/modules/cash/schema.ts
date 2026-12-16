import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const cashVoucher = sqliteTable(
  "cash_voucher",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    kind: text("kind").notNull(),
    category: text("category").notNull(),
    partnerId: text("partner_id"),
    employeeId: text("employee_id"),
    account: text("account").notNull(),
    unit: text("unit").notNull().default("van_phat"),
    amount: integer("amount").notNull(),
    state: text("state").notNull().default("draft"),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    postedBy: text("posted_by"),
    postedAt: integer("posted_at", { mode: "timestamp" }),
    settlementMonth: text("settlement_month"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("cash_voucher_partner_state").on(table.partnerId, table.state),
    index("cash_voucher_unit_created").on(table.unit, table.createdAt),
    check(
      "cash_voucher_kind_allowed",
      sql`${table.kind} in ('receive', 'pay')`,
    ),
    check(
      "cash_voucher_category_allowed",
      sql`${table.category} in ('customer_receipt', 'film_sale_receipt', 'scrap_sale', 'advance_return', 'bank_interest', 'supplier_refund', 'other', 'supplier_payment', 'customer_refund', 'salary', 'staff_advance', 'raw_material_purchase', 'tools_purchase', 'machinery_purchase', 'tax_payment', 'social_insurance', 'operations', 'loan_interest', 'logistics', 'office_expense')`,
    ),
    check(
      "cash_voucher_account_allowed",
      sql`${table.account} in ('cash', 'sacom', 'acb', 'vietcom')`,
    ),
    check(
      "cash_voucher_unit_allowed",
      sql`${table.unit} in ('van_phat', 'blowing_machine')`,
    ),
    check("cash_voucher_amount_positive", sql`${table.amount} > 0`),
    check(
      "cash_voucher_state_allowed",
      sql`${table.state} in ('draft', 'unapproved', 'posted', 'cancel')`,
    ),
    check(
      "cash_voucher_salary_employee",
      sql`${table.category} <> 'salary' or (${table.employeeId} is not null and ${table.partnerId} is null)`,
    ),
    check(
      "cash_voucher_partner_required",
      sql`${table.category} not in ('customer_receipt', 'film_sale_receipt', 'customer_refund', 'supplier_payment', 'supplier_refund') or ${table.partnerId} is not null`,
    ),
  ],
);

export const cashTransfer = sqliteTable(
  "cash_transfer",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    fromAccount: text("from_account").notNull(),
    toAccount: text("to_account").notNull(),
    unit: text("unit").notNull().default("van_phat"),
    amount: integer("amount").notNull(),
    note: text("note"),
    state: text("state").notNull().default("posted"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("cash_transfer_created").on(table.createdAt),
    check(
      "cash_transfer_accounts_allowed",
      sql`${table.fromAccount} in ('cash', 'sacom', 'acb', 'vietcom') and ${table.toAccount} in ('cash', 'sacom', 'acb', 'vietcom')`,
    ),
    check(
      "cash_transfer_accounts_differ",
      sql`${table.fromAccount} <> ${table.toAccount}`,
    ),
    check("cash_transfer_amount_positive", sql`${table.amount} > 0`),
    check(
      "cash_transfer_unit_allowed",
      sql`${table.unit} in ('van_phat', 'blowing_machine')`,
    ),
    check(
      "cash_transfer_state_allowed",
      sql`${table.state} in ('posted', 'cancel')`,
    ),
  ],
);

export const accountOpeningBalance = sqliteTable(
  "account_opening_balance",
  {
    account: text("account").primaryKey(),
    openingBalance: integer("opening_balance").notNull().default(0),
    updatedBy: text("updated_by"),
    updatedAt: integer("updated_at", { mode: "timestamp" }),
  },
  (table) => [
    check(
      "account_opening_balance_account_allowed",
      sql`${table.account} in ('cash', 'sacom', 'acb', 'vietcom')`,
    ),
    check(
      "account_opening_balance_non_negative",
      sql`${table.openingBalance} >= 0`,
    ),
  ],
);

export const blowingMonthClose = sqliteTable(
  "blowing_month_close",
  {
    month: text("month").primaryKey(),
    revenue: integer("revenue").notNull(),
    cost: integer("cost").notNull(),
    result: integer("result").notNull(),
    vpShare: integer("vp_share").notNull(),
    tnShare: integer("tn_share").notNull(),
    closedBy: text("closed_by").notNull(),
    closedAt: integer("closed_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    check(
      "blowing_month_close_revenue_non_negative",
      sql`${table.revenue} >= 0`,
    ),
    check("blowing_month_close_cost_non_negative", sql`${table.cost} >= 0`),
    check(
      "blowing_month_close_result_matches",
      sql`${table.result} = ${table.revenue} - ${table.cost}`,
    ),
    check(
      "blowing_month_close_shares_match",
      sql`${table.vpShare} + ${table.tnShare} = ${table.result}`,
    ),
  ],
);

export const blowingFilmSale = sqliteTable(
  "blowing_film_sale",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    buyer: text("buyer").notNull(),
    partnerId: text("partner_id"),
    materialId: text("material_id").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    quantityUnit: text("quantity_unit").notNull().default("kg"),
    unit: text("unit").notNull().default("blowing_machine"),
    unitPrice: integer("unit_price").notNull(),
    subtotal: integer("subtotal").notNull(),
    vatRate: integer("vat_rate").notNull().default(8),
    vatAmount: integer("vat_amount").notNull(),
    total: integer("total").notNull(),
    state: text("state").notNull().default("posted"),
    invoiced: integer("invoiced", { mode: "boolean" }).notNull().default(false),
    invoiceNumber: text("invoice_number"),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("blowing_film_sale_created").on(table.createdAt),
    index("blowing_film_sale_material").on(table.materialId),
    index("blowing_film_sale_partner").on(table.partnerId),
    check(
      "blowing_film_sale_buyer_allowed",
      sql`${table.buyer} in ('van_phat', 'tue_nhi')`,
    ),
    check(
      "blowing_film_sale_partner_shape",
      sql`${table.buyer} = 'van_phat' or (${table.buyer} = 'tue_nhi' and ${table.partnerId} is not null)`,
    ),
    check(
      "blowing_film_sale_quantity_positive",
      sql`${table.quantityMicros} > 0`,
    ),
    check("blowing_film_sale_quantity_unit", sql`${table.quantityUnit} = 'kg'`),
    check("blowing_film_sale_unit", sql`${table.unit} = 'blowing_machine'`),
    check("blowing_film_sale_price_positive", sql`${table.unitPrice} > 0`),
    check("blowing_film_sale_subtotal_positive", sql`${table.subtotal} > 0`),
    check(
      "blowing_film_sale_subtotal_matches",
      sql`${table.subtotal} = round(${table.quantityMicros} * ${table.unitPrice} / 1000000.0)`,
    ),
    check("blowing_film_sale_vat_rate", sql`${table.vatRate} = 8`),
    check(
      "blowing_film_sale_vat_matches",
      sql`${table.vatAmount} = round(${table.subtotal} * 8 / 100.0)`,
    ),
    check(
      "blowing_film_sale_total_matches",
      sql`${table.total} = ${table.subtotal} + ${table.vatAmount}`,
    ),
    check(
      "blowing_film_sale_state_allowed",
      sql`${table.state} in ('posted', 'cancel')`,
    ),
  ],
);

export const filmPurchase = sqliteTable(
  "film_purchase",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    seller: text("seller").notNull(),
    partnerId: text("partner_id"),
    filmSaleId: text("film_sale_id"),
    materialId: text("material_id").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    quantityUnit: text("quantity_unit").notNull().default("kg"),
    unit: text("unit").notNull().default("blowing_machine"),
    unitPrice: integer("unit_price").notNull(),
    subtotal: integer("subtotal").notNull(),
    vatRate: integer("vat_rate").notNull().default(8),
    vatAmount: integer("vat_amount").notNull(),
    total: integer("total").notNull(),
    warehouse: text("warehouse").notNull().default("van_phat"),
    state: text("state").notNull().default("posted"),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("film_purchase_code_unique").on(table.code),
    uniqueIndex("film_purchase_sale_unique").on(table.filmSaleId),
    index("film_purchase_created").on(table.createdAt),
    index("film_purchase_material").on(table.materialId),
    index("film_purchase_partner").on(table.partnerId),
    check(
      "film_purchase_seller_allowed",
      sql`${table.seller} in ('blowing_machine', 'tue_nhi')`,
    ),
    check(
      "film_purchase_partner_shape",
      sql`(${table.seller} = 'blowing_machine' and ${table.partnerId} is null and ${table.filmSaleId} is not null) or (${table.seller} = 'tue_nhi' and ${table.partnerId} is not null and ${table.filmSaleId} is null)`,
    ),
    check("film_purchase_quantity_positive", sql`${table.quantityMicros} > 0`),
    check("film_purchase_quantity_unit", sql`${table.quantityUnit} = 'kg'`),
    check("film_purchase_unit", sql`${table.unit} = 'blowing_machine'`),
    check("film_purchase_price_positive", sql`${table.unitPrice} > 0`),
    check("film_purchase_subtotal_positive", sql`${table.subtotal} > 0`),
    check(
      "film_purchase_subtotal_matches",
      sql`${table.subtotal} = round(${table.quantityMicros} * ${table.unitPrice} / 1000000.0)`,
    ),
    check("film_purchase_vat_rate", sql`${table.vatRate} = 8`),
    check(
      "film_purchase_vat_matches",
      sql`${table.vatAmount} = round(${table.subtotal} * 8 / 100.0)`,
    ),
    check(
      "film_purchase_total_matches",
      sql`${table.total} = ${table.subtotal} + ${table.vatAmount}`,
    ),
    check("film_purchase_warehouse", sql`${table.warehouse} = 'van_phat'`),
    check(
      "film_purchase_state_allowed",
      sql`${table.state} in ('posted', 'cancel')`,
    ),
  ],
);

export const cashVoucherLine = sqliteTable(
  "cash_voucher_line",
  {
    id: text("id").primaryKey(),
    cashVoucherId: text("cash_voucher_id")
      .notNull()
      .references(() => cashVoucher.id),
    referenceType: text("reference_type").notNull(),
    referenceId: text("reference_id").notNull(),
    allocatedAmount: integer("allocated_amount").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("cash_voucher_line_voucher").on(table.cashVoucherId),
    index("cash_voucher_line_ref").on(table.referenceType, table.referenceId),
    check(
      "cash_voucher_line_ref_allowed",
      sql`${table.referenceType} in ('sales_order', 'purchase_order', 'receipt', 'print_job', 'cash_voucher', 'film_sale')`,
    ),
    check(
      "cash_voucher_line_amount_positive",
      sql`${table.allocatedAmount} > 0`,
    ),
  ],
);

export const scrapSale = sqliteTable(
  "scrap_sale",
  {
    id: text("id").primaryKey(),
    stockAdjustmentId: text("stock_adjustment_id").notNull(),
    cashVoucherId: text("cash_voucher_id").notNull(),
    materialId: text("material_id").notNull(),
    warehouse: text("warehouse").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    amount: integer("amount").notNull(),
    state: text("state").notNull().default("posted"),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    cancelReason: text("cancel_reason"),
    cancelledBy: text("cancelled_by"),
    cancelledAt: integer("cancelled_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("scrap_sale_adjustment_unique").on(table.stockAdjustmentId),
    uniqueIndex("scrap_sale_voucher_unique").on(table.cashVoucherId),
    index("scrap_sale_warehouse_created").on(table.warehouse, table.createdAt),
    check(
      "scrap_sale_warehouse_allowed",
      sql`${table.warehouse} in ('van_phat', 'blowing_machine')`,
    ),
    check("scrap_sale_quantity_positive", sql`${table.quantityMicros} > 0`),
    check("scrap_sale_amount_positive", sql`${table.amount} > 0`),
    check(
      "scrap_sale_state_allowed",
      sql`${table.state} in ('posted', 'cancel')`,
    ),
  ],
);
