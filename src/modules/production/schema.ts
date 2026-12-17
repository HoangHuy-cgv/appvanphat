import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";
import { salesOrderLine } from "../sales/public.ts";
import { purchaseOrder } from "../supply/public.ts";
import type { PrepEntry, PrepTrack } from "./model/material-prep.ts";

export const pouchMaterialPrep = sqliteTable(
  "pouch_material_prep",
  {
    salesOrderLineId: text("sales_order_line_id")
      .notNull()
      .references(() => salesOrderLine.id, { onDelete: "cascade" }),
    track: text("track").$type<PrepTrack>().notNull(),
    status: text("status").$type<PrepEntry["status"]>().notNull(),
    note: text("note"),
    widthMm: integer("width_mm"),
    purchaseOrderId: text("purchase_order_id").references(
      () => purchaseOrder.id,
    ),
  },
  (table) => [
    primaryKey({ columns: [table.salesOrderLineId, table.track] }),
    index("pouch_material_prep_purchase_order").on(table.purchaseOrderId),
    check(
      "pouch_material_prep_status_allowed",
      sql`
      (${table.track} = 'printedFilm' and ${table.status} in ('pending', 'ordered', 'ready')) or
      (${table.track} = 'plainFilmSlitting' and ${table.status} in ('pending', 'planned', 'ready')) or
      (${table.track} = 'bottomFilm' and ${table.status} in ('pending', 'reserved', 'ready'))
    `,
    ),
    check(
      "pouch_material_prep_printed_details",
      sql`
      (${table.widthMm} is null or (${table.track} = 'printedFilm' and ${table.widthMm} > 0)) and
      (${table.purchaseOrderId} is null or ${table.track} = 'printedFilm')
    `,
    ),
  ],
);
