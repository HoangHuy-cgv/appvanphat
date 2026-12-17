import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const quotation = sqliteTable(
  "quotation",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    customerId: text("customer_id").notNull(),
    brand: text("brand"),
    productGroup: text("product_group").notNull(),
    printType: text("print_type").notNull(),
    hasCylinder: integer("has_cylinder", { mode: "boolean" }),
    colorCount: integer("color_count"),
    cylinderQuantity: integer("cylinder_quantity").notNull().default(0),
    cylinderUnitPrice: integer("cylinder_unit_price").notNull().default(0),
    plateFee: integer("plate_fee").notNull().default(0),
    designFileKey: text("design_file_key"),
    note: text("note"),
    state: text("state").notNull().default("pending_price"),
    rejectionReason: text("rejection_reason"),
    pricedBy: text("priced_by"),
    pricedAt: integer("priced_at", { mode: "timestamp" }),
    expiresAt: integer("expires_at", { mode: "timestamp" }),
    convertedOrderId: text("converted_order_id"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("quotation_customer_state").on(table.customerId, table.state),
    check(
      "quotation_group_allowed",
      sql`${table.productGroup} in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')`,
    ),
    check(
      "quotation_print_allowed",
      sql`${table.printType} in ('no_print', 'silk_screen', 'rotogravure', 'offset')`,
    ),
    check(
      "quotation_state_allowed",
      sql`${table.state} in ('pending_price', 'priced', 'converted', 'rejected', 'expired', 'cancel')`,
    ),
    check(
      "quotation_tool_amounts",
      sql`${table.cylinderQuantity} >= 0 and ${table.cylinderUnitPrice} >= 0 and ${table.plateFee} >= 0`,
    ),
    check(
      "quotation_color_count",
      sql`${table.colorCount} is null or ${table.colorCount} >= 1`,
    ),
  ],
);

export const quotationLine = sqliteTable(
  "quotation_line",
  {
    id: text("id").primaryKey(),
    quotationId: text("quotation_id")
      .notNull()
      .references(() => quotation.id),
    productId: text("product_id"),
    productName: text("product_name").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    moqMicros: integer("moq_micros"),
    unitPrice: integer("unit_price"),
    specJson: text("spec_json").notNull(),
    convertedProductId: text("converted_product_id"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("quotation_line_quotation").on(table.quotationId),
    check("quotation_line_quantity_positive", sql`${table.quantityMicros} > 0`),
    check(
      "quotation_line_moq_positive",
      sql`${table.moqMicros} is null or ${table.moqMicros} > 0`,
    ),
    check(
      "quotation_line_price_positive",
      sql`${table.unitPrice} is null or ${table.unitPrice} > 0`,
    ),
  ],
);

export const salesOrder = sqliteTable(
  "sales_order",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    quotationId: text("quotation_id"),
    customerId: text("customer_id").notNull(),
    brand: text("brand"),
    paymentMode: text("payment_mode").notNull(),
    vatRate: integer("vat_rate").notNull().default(8),
    orderType: text("order_type"),
    designFileKey: text("design_file_key"),
    designFileAt: integer("design_file_at", { mode: "timestamp" }),
    state: text("state").notNull().default("draft"),
    invoiced: integer("invoiced", { mode: "boolean" }).notNull().default(false),
    invoiceNumber: text("invoice_number"),
    note: text("note"),
    cylinderQuantity: integer("cylinder_quantity").notNull().default(0),
    cylinderUnitPrice: integer("cylinder_unit_price").notNull().default(0),
    plateFee: integer("plate_fee").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("sales_order_customer_state").on(table.customerId, table.state),
    uniqueIndex("sales_order_quotation_unique")
      .on(table.quotationId)
      .where(sql`${table.quotationId} is not null`),
    check(
      "sales_order_state_allowed",
      sql`${table.state} in ('draft', 'sale', 'cancel')`,
    ),
    check(
      "sales_order_payment_mode_allowed",
      sql`${table.paymentMode} in ('prepaid', 'postpaid', 'credit')`,
    ),
    check(
      "sales_order_type_allowed",
      sql`${table.orderType} is null or ${table.orderType} in ('new_print', 'reprint', 'reprint_edit')`,
    ),
    check("sales_order_vat_rate", sql`${table.vatRate} = 8`),
    check(
      "sales_order_tool_amounts",
      sql`${table.cylinderQuantity} >= 0 and ${table.cylinderUnitPrice} >= 0 and ${table.plateFee} >= 0`,
    ),
  ],
);

export const salesLineLedger = sqliteTable(
  "sales_line_ledger",
  {
    salesOrderLineId: text("sales_order_line_id").primaryKey(),
    producedMicros: integer("produced_micros").notNull().default(0),
    openWorkOrders: integer("open_work_orders").notNull().default(0),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    check("sales_line_ledger_produced", sql`${table.producedMicros} >= 0`),
    check("sales_line_ledger_open", sql`${table.openWorkOrders} >= 0`),
  ],
);

export const salesOrderLine = sqliteTable(
  "sales_order_line",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id")
      .notNull()
      .references(() => salesOrder.id),
    productId: text("product_id").notNull(),
    productName: text("product_name").notNull(),
    productGroup: text("product_group").notNull(),
    printType: text("print_type").notNull(),
    route: text("route"),
    quantityMicros: integer("quantity_micros").notNull().default(0),
    unitPrice: integer("unit_price"),
    deliveryDate: text("delivery_date"),
    designFileKey: text("design_file_key"),
    specJson: text("spec_json").notNull(),
    bomVersion: integer("bom_version"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("sales_order_line_order").on(table.orderId),
    check(
      "sales_order_line_group_allowed",
      sql`${table.productGroup} in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')`,
    ),
    check(
      "sales_order_line_print_allowed",
      sql`${table.printType} in ('no_print', 'silk_screen', 'rotogravure', 'offset')`,
    ),
    check(
      "sales_order_line_route_allowed",
      sql`${table.route} is null or ${table.route} in ('in_house', 'combine', 'trading')`,
    ),
    check(
      "sales_order_line_quantity_micros_positive",
      sql`${table.quantityMicros} > 0`,
    ),
    check(
      "sales_order_line_price_positive",
      sql`${table.unitPrice} is null or ${table.unitPrice} > 0`,
    ),
  ],
);

export const materialReservation = sqliteTable(
  "material_reservation",
  {
    salesOrderLineId: text("sales_order_line_id")
      .notNull()
      .references(() => salesOrderLine.id, { onDelete: "cascade" }),
    materialId: text("material_id").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.salesOrderLineId, table.materialId] }),
    index("material_reservation_material").on(table.materialId),
    check(
      "material_reservation_quantity_positive",
      sql`${table.quantityMicros} > 0`,
    ),
  ],
);

export const salesToolCharge = sqliteTable(
  "sales_tool_charge",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    salesOrderId: text("sales_order_id")
      .notNull()
      .references(() => salesOrder.id),
    printToolId: text("print_tool_id").notNull(),
    amount: integer("amount").notNull(),
    vatRate: integer("vat_rate").notNull().default(8),
    vatAmount: integer("vat_amount").notNull(),
    total: integer("total").notNull(),
    state: text("state").notNull().default("draft"),
    chargeMonth: text("charge_month").notNull(),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    approvedBy: text("approved_by"),
    approvedAt: integer("approved_at", { mode: "timestamp" }),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("sales_tool_charge_order_state").on(table.salesOrderId, table.state),
    index("sales_tool_charge_print_tool").on(table.printToolId),
    check("sales_tool_charge_amount_positive", sql`${table.amount} > 0`),
    check("sales_tool_charge_vat_rate", sql`${table.vatRate} = 8`),
    check(
      "sales_tool_charge_vat_matches",
      sql`${table.vatAmount} = round(${table.amount} * 8 / 100.0)`,
    ),
    check(
      "sales_tool_charge_total_matches",
      sql`${table.total} = ${table.amount} + ${table.vatAmount}`,
    ),
    check(
      "sales_tool_charge_state_allowed",
      sql`${table.state} in ('draft', 'approved', 'cancel')`,
    ),
    check("sales_tool_charge_month", sql`length(${table.chargeMonth}) = 7`),
    check(
      "sales_tool_charge_approval_shape",
      sql`(${table.state} = 'approved') = (${table.approvedBy} is not null and ${table.approvedAt} is not null)`,
    ),
    check(
      "sales_tool_charge_self_approval",
      sql`${table.approvedBy} is null or ${table.approvedBy} <> ${table.createdBy}`,
    ),
  ],
);

export const delivery = sqliteTable(
  "delivery",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    salesOrderId: text("sales_order_id")
      .notNull()
      .references(() => salesOrder.id),
    state: text("state").notNull().default("delivery_draft"),
    isReturn: integer("is_return", { mode: "boolean" })
      .notNull()
      .default(false),
    returnAgainst: text("return_against"),
    returnReason: text("return_reason"),
    photoKey: text("photo_key"),
    photoUploadedBy: text("photo_uploaded_by"),
    postedBy: text("posted_by"),
    postedAt: integer("posted_at", { mode: "timestamp" }),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("delivery_order").on(table.salesOrderId),
    index("delivery_return_against").on(table.returnAgainst),
    foreignKey({
      columns: [table.returnAgainst],
      foreignColumns: [table.id],
      name: "delivery_return_against",
    }),
    check(
      "delivery_state_allowed",
      sql`${table.state} in ('delivery_draft', 'delivery_done', 'cancel')`,
    ),
    check(
      "delivery_return_shape",
      sql`(${table.isReturn} = 0 and ${table.returnAgainst} is null) or (${table.isReturn} = 1 and ${table.returnAgainst} is not null and ${table.returnReason} is not null and length(trim(${table.returnReason})) > 0 and ${table.photoKey} is not null)`,
    ),
  ],
);

export const deliveryLine = sqliteTable(
  "delivery_line",
  {
    id: text("id").primaryKey(),
    deliveryId: text("delivery_id")
      .notNull()
      .references(() => delivery.id),
    salesOrderLineId: text("sales_order_line_id").notNull(),
    productId: text("product_id").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    unitPrice: integer("unit_price").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("delivery_line_delivery").on(table.deliveryId),
    index("delivery_line_order_line").on(table.salesOrderLineId),
    check("delivery_line_quantity_positive", sql`${table.quantityMicros} > 0`),
  ],
);
