import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const purchaseOrder = sqliteTable(
  "purchase_order",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    origin: text("origin").notNull(),
    salesOrderId: text("sales_order_id"),
    supplierId: text("supplier_id").notNull(),
    unit: text("unit").notNull().default("van_phat"),
    vatRate: integer("vat_rate").notNull().default(8),
    invoiced: integer("invoiced", { mode: "boolean" }).notNull().default(false),
    invoiceNumber: text("invoice_number"),
    note: text("note"),
    closedAt: integer("closed_at", { mode: "timestamp" }),
    cancelledAt: integer("cancelled_at", { mode: "timestamp" }),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("purchase_order_code_unique").on(table.code),
    index("purchase_order_sales_order").on(table.salesOrderId),
    check(
      "purchase_order_origin_allowed",
      sql`${table.origin} in ('order', 'stock')`,
    ),
    check(
      "purchase_order_origin_link",
      sql`(${table.origin} = 'order') = (${table.salesOrderId} is not null)`,
    ),
    check(
      "purchase_order_unit_allowed",
      sql`${table.unit} in ('van_phat', 'blowing_machine')`,
    ),
    check("purchase_order_vat_rate", sql`${table.vatRate} = 8`),
    check(
      "purchase_order_closed_or_cancelled",
      sql`${table.closedAt} is null or ${table.cancelledAt} is null`,
    ),
  ],
);

export const purchaseOrderLine = sqliteTable(
  "purchase_order_line",
  {
    id: text("id").primaryKey(),
    purchaseOrderId: text("purchase_order_id")
      .notNull()
      .references(() => purchaseOrder.id),
    position: integer("position").notNull(),
    kind: text("kind").notNull(),
    materialId: text("material_id"),
    productId: text("product_id"),
    salesOrderLineId: text("sales_order_line_id"),
    name: text("name").notNull(),
    fullName: text("full_name"),
    unit: text("unit").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    unitPrice: integer("unit_price").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("purchase_order_line_order").on(table.purchaseOrderId),
    check(
      "purchase_order_line_kind_allowed",
      sql`${table.kind} in ('printed_film', 'plain_film', 'pouch', 'accessory')`,
    ),
    check(
      "purchase_order_line_item",
      sql`(${table.kind} = 'printed_film' and ${table.materialId} is not null and ${table.productId} is not null) or (${table.kind} = 'pouch' and ${table.materialId} is null and ${table.productId} is not null) or (${table.kind} in ('plain_film', 'accessory') and ${table.materialId} is not null and ${table.productId} is null)`,
    ),
    check(
      "purchase_order_line_unit_allowed",
      sql`${table.unit} in ('meter', 'kg', 'piece', 'roll')`,
    ),
    check(
      "purchase_order_line_quantity_positive",
      sql`${table.quantityMicros} > 0`,
    ),
    check("purchase_order_line_price", sql`${table.unitPrice} >= 0`),
  ],
);

export const receipt = sqliteTable(
  "receipt",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    purchaseOrderId: text("purchase_order_id")
      .notNull()
      .references(() => purchaseOrder.id),
    state: text("state").notNull().default("receipt_draft"),
    isReturn: integer("is_return", { mode: "boolean" })
      .notNull()
      .default(false),
    returnAgainst: text("return_against"),
    returnReason: text("return_reason"),
    proofPhotoKey: text("proof_photo_key"),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    postedBy: text("posted_by"),
    postedAt: integer("posted_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("receipt_code_unique").on(table.code),
    index("receipt_purchase_order").on(table.purchaseOrderId),
    check(
      "receipt_state_allowed",
      sql`${table.state} in ('receipt_draft', 'receipt_done', 'cancel')`,
    ),
    check(
      "receipt_return_fields",
      sql`(${table.isReturn} = 1) = (${table.returnAgainst} is not null and ${table.returnReason} is not null) and (${table.isReturn} = 1 or ${table.proofPhotoKey} is null) and (${table.isReturn} = 0 or ${table.state} in ('receipt_draft', 'cancel') or ${table.proofPhotoKey} is not null)`,
    ),
    check(
      "receipt_return_reason_allowed",
      sql`${table.returnReason} is null or ${table.returnReason} in ('wrong_spec', 'damaged', 'print_error')`,
    ),
    check(
      "receipt_posted_fields",
      sql`(${table.state} = 'receipt_done') = (${table.postedAt} is not null)`,
    ),
  ],
);

export const receiptLine = sqliteTable(
  "receipt_line",
  {
    id: text("id").primaryKey(),
    receiptId: text("receipt_id")
      .notNull()
      .references(() => receipt.id),
    purchaseOrderLineId: text("purchase_order_line_id")
      .notNull()
      .references(() => purchaseOrderLine.id),
    quantityMicros: integer("quantity_micros").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("receipt_line_receipt").on(table.receiptId),
    check("receipt_line_quantity_positive", sql`${table.quantityMicros} > 0`),
  ],
);

export const printJob = sqliteTable(
  "print_job",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    supplierId: text("supplier_id").notNull(),
    state: text("state").notNull().default("job_draft"),
    invoiced: integer("invoiced", { mode: "boolean" }).notNull().default(false),
    invoiceNumber: text("invoice_number"),
    note: text("note"),
    sentAt: integer("sent_at", { mode: "timestamp" }),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("print_job_code_unique").on(table.code),
    check(
      "print_job_state_allowed",
      sql`${table.state} in ('job_draft', 'sent', 'partial', 'closed', 'cancel')`,
    ),
  ],
);

export const printJobLine = sqliteTable(
  "print_job_line",
  {
    id: text("id").primaryKey(),
    printJobId: text("print_job_id")
      .notNull()
      .references(() => printJob.id),
    position: integer("position").notNull(),
    salesOrderId: text("sales_order_id").notNull(),
    salesOrderLineId: text("sales_order_line_id").notNull(),
    productId: text("product_id").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    sentMicros: integer("sent_micros").notNull(),
    returnedMicros: integer("returned_micros").notNull().default(0),
    damagedMicros: integer("damaged_micros").notNull().default(0),
    unitPrice: integer("unit_price"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("print_job_line_job").on(table.printJobId),
    index("print_job_line_sales_order").on(table.salesOrderId),
    check("print_job_line_unit_allowed", sql`${table.unit} in ('piece', 'kg')`),
    check("print_job_line_sent_positive", sql`${table.sentMicros} > 0`),
    check(
      "print_job_line_returns",
      sql`${table.returnedMicros} >= 0 and ${table.damagedMicros} >= 0 and ${table.returnedMicros} + ${table.damagedMicros} <= ${table.sentMicros}`,
    ),
    check(
      "print_job_line_price",
      sql`${table.unitPrice} is null or ${table.unitPrice} >= 0`,
    ),
  ],
);

export const stockLedgerEntry = sqliteTable(
  "stock_ledger_entry",
  {
    id: text("id").primaryKey(),
    move: text("move").notNull(),
    materialId: text("material_id"),
    productId: text("product_id"),
    warehouse: text("warehouse").notNull().default("van_phat"),
    unit: text("unit").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    referenceType: text("reference_type").notNull(),
    referenceId: text("reference_id").notNull(),
    referenceLineId: text("reference_line_id"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("stock_ledger_entry_item").on(table.materialId, table.productId),
    index("stock_ledger_entry_warehouse").on(
      table.warehouse,
      table.materialId,
      table.productId,
    ),
    index("stock_ledger_entry_warehouse_item_created").on(
      table.warehouse,
      table.materialId,
      table.productId,
      table.createdAt,
      table.id,
    ),
    index("stock_ledger_entry_created").on(table.createdAt),
    check(
      "stock_ledger_entry_move_allowed",
      sql`${table.move} in ('receipt', 'production_in', 'issue', 'issue_return', 'scrap_in', 'delivery', 'supplier_return', 'adjustment', 'print_writeoff')`,
    ),
    check(
      "stock_ledger_entry_item",
      sql`${table.materialId} is not null or ${table.productId} is not null`,
    ),
    check(
      "stock_ledger_entry_warehouse_allowed",
      sql`${table.warehouse} in ('van_phat', 'blowing_machine')`,
    ),
    check(
      "stock_ledger_entry_unit_allowed",
      sql`${table.unit} in ('meter', 'kg', 'piece', 'roll')`,
    ),
    check(
      "stock_ledger_entry_quantity_nonzero",
      sql`${table.quantityMicros} <> 0`,
    ),
    check(
      "stock_ledger_entry_reference_allowed",
      sql`${table.referenceType} in ('receipt', 'print_job', 'adjustment', 'work_order', 'delivery', 'blowing_output')`,
    ),
  ],
);
