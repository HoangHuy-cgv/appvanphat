import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const stockAdjustment = sqliteTable(
  "stock_adjustment",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    materialId: text("material_id"),
    productId: text("product_id"),
    warehouse: text("warehouse").notNull(),
    unit: text("unit").notNull(),
    bookQuantityMicros: integer("book_quantity_micros").notNull(),
    actualQuantityMicros: integer("actual_quantity_micros").notNull(),
    deltaMicros: integer("delta_micros").notNull(),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("stock_adjustment_code_unique").on(table.code),
    index("stock_adjustment_item").on(
      table.materialId,
      table.productId,
      table.warehouse,
    ),
    check(
      "stock_adjustment_warehouse_allowed",
      sql`${table.warehouse} in ('van_phat', 'blowing_machine')`,
    ),
    check(
      "stock_adjustment_unit_allowed",
      sql`${table.unit} in ('meter', 'kg', 'piece', 'roll')`,
    ),
    check(
      "stock_adjustment_item",
      sql`${table.materialId} is not null or ${table.productId} is not null`,
    ),
    check("stock_adjustment_book", sql`${table.bookQuantityMicros} >= 0`),
    check("stock_adjustment_actual", sql`${table.actualQuantityMicros} >= 0`),
    check(
      "stock_adjustment_delta",
      sql`${table.deltaMicros} = ${table.actualQuantityMicros} - ${table.bookQuantityMicros}`,
    ),
    check("stock_adjustment_delta_nonzero", sql`${table.deltaMicros} <> 0`),
  ],
);

export const blowingOutput = sqliteTable(
  "blowing_output",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    materialId: text("material_id").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    unit: text("unit").notNull().default("kg"),
    warehouse: text("warehouse").notNull().default("blowing_machine"),
    note: text("note"),
    createdBy: text("created_by").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("blowing_output_created").on(table.createdAt),
    index("blowing_output_material").on(table.materialId),
    check("blowing_output_quantity_positive", sql`${table.quantityMicros} > 0`),
    check("blowing_output_unit", sql`${table.unit} = 'kg'`),
    check(
      "blowing_output_warehouse",
      sql`${table.warehouse} = 'blowing_machine'`,
    ),
  ],
);

export const stockMinStock = sqliteTable(
  "stock_min_stock",
  {
    itemId: text("item_id").notNull(),
    warehouse: text("warehouse").notNull(),
    minStock: integer("min_stock").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.itemId, table.warehouse] }),
    check(
      "stock_min_stock_warehouse_allowed",
      sql`${table.warehouse} in ('van_phat', 'blowing_machine')`,
    ),
    check("stock_min_stock_item", sql`length(${table.itemId}) > 0`),
    check("stock_min_stock_value", sql`${table.minStock} >= 0`),
  ],
);
