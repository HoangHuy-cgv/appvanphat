import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

import type { MaterialGroup, MaterialUnit } from "./model/material.ts";
import type {
  PartnerStatus,
  PaymentMode,
  SupplierKind,
} from "./model/partner.ts";
import type { PrintToolLocation } from "./model/print-tool.ts";
import type {
  Closure,
  Colour,
  Feature,
  HandleType,
  PrintType,
  ProductGroup,
  PouchStyle,
  SealType,
  SizeClass,
} from "./model/product.ts";

export const partner = sqliteTable(
  "partner",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    nameKey: text("name_key"),
    fullName: text("full_name"),
    taxCode: text("tax_code"),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    shippingAddress: text("shipping_address"),
    isCustomer: integer("is_customer", { mode: "boolean" }).notNull(),
    paymentMode: text("payment_mode").$type<PaymentMode>().notNull(),
    salespersonId: text("salesperson_id"),
    isSupplier: integer("is_supplier", { mode: "boolean" }).notNull(),
    supplierKind: text("supplier_kind").$type<SupplierKind>(),
    brandsJson: text("brands_json", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    status: text("status").$type<PartnerStatus>().notNull().default("active"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("partner_status_code").on(table.status, table.code),
    uniqueIndex("partner_name_key_unique").on(table.nameKey),
    check(
      "partner_has_role",
      sql`${table.isCustomer} = 1 or ${table.isSupplier} = 1`,
    ),
    check("partner_payment_mode", sql`${table.paymentMode} is not null`),
    check(
      "partner_payment_mode_allowed",
      sql`${table.paymentMode} in ('prepaid', 'postpaid', 'credit')`,
    ),
    check(
      "partner_salesperson_needs_customer",
      sql`${table.isCustomer} = 1 or ${table.salespersonId} is null`,
    ),
    check(
      "partner_supplier_kind",
      sql`(${table.isSupplier} = 1) = (${table.supplierKind} is not null)`,
    ),
    check(
      "partner_kind_allowed",
      sql`${table.supplierKind} in ('printed_film', 'material', 'silk')`,
    ),
    check(
      "partner_silk_credit",
      sql`${table.supplierKind} <> 'silk' or ${table.paymentMode} = 'credit'`,
    ),
    check(
      "partner_shipping_customer_only",
      sql`${table.isCustomer} = 1 or ${table.shippingAddress} is null`,
    ),
    check(
      "partner_status_allowed",
      sql`${table.status} in ('active', 'inactive')`,
    ),
  ],
);

export const material = sqliteTable(
  "material",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    nameKey: text("name_key"),
    fullName: text("full_name"),
    materialGroup: text("material_group").$type<MaterialGroup>().notNull(),
    materialSpec: text("material_spec"),
    materialUnit: text("material_unit").$type<MaterialUnit>(),
    widthMm: integer("width_mm"),
    thicknessMic: integer("thickness_mic"),
    isOffcut: integer("is_offcut", { mode: "boolean" })
      .notNull()
      .default(false),
    kind: text("kind"),
    packKg: integer("pack_kg"),
    mixNote: text("mix_note"),
    sizeMm: integer("size_mm"),
    colour: text("colour"),
    lengthMm: integer("length_mm"),
    heightMm: integer("height_mm"),
    ply: integer("ply"),
    status: text("status").$type<PartnerStatus>().notNull().default("active"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("material_name_key_unique").on(table.nameKey),
    check(
      "material_group_allowed",
      sql`${table.materialGroup} in ('film', 'chemical', 'accessory', 'packaging', 'scrap')`,
    ),
  ],
);

export const productComponent = sqliteTable(
  "product_component",
  {
    id: text("id").primaryKey(),
    productId: text("product_id").notNull(),
    materialId: text("material_id").notNull(),
    quantityMicros: integer("quantity_micros").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    uniqueIndex("product_component_line_unique").on(
      table.productId,
      table.materialId,
    ),
    check(
      "product_component_quantity_positive",
      sql`${table.quantityMicros} > 0`,
    ),
  ],
);

export const product = sqliteTable(
  "product",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    nameKey: text("name_key"),
    fullName: text("full_name"),
    productGroup: text("product_group").$type<ProductGroup>().notNull(),
    printType: text("print_type").$type<PrintType>().notNull(),
    pouchStyle: text("pouch_style").$type<PouchStyle>(),
    sealType: text("seal_type").$type<SealType>(),
    closure: text("closure").$type<Closure>(),
    features: text("features", { mode: "json" }).$type<Feature[]>().notNull(),
    handleType: text("handle_type")
      .$type<HandleType>()
      .notNull()
      .default("none"),
    cutPitchMm: integer("cut_pitch_mm"),
    webWidthMm: integer("web_width_mm"),
    finishedWidthMm: integer("finished_width_mm"),
    lengthMm: integer("length_mm"),
    widthMm: integer("width_mm"),
    thicknessMic: integer("thickness_mic"),
    bottomGussetMm: integer("bottom_gusset_mm"),
    sideGussetMm: integer("side_gusset_mm"),
    sizeClass: text("size_class").$type<SizeClass>(),
    colour: text("colour").$type<Colour>(),
    materialSpec: text("material_spec"),
    sellingPrice: integer("selling_price"),
    silkPrintPrice: integer("silk_print_price"),
    customerId: text("customer_id"),
    pendingPlateFee: integer("pending_plate_fee").notNull().default(0),
    status: text("status").$type<PartnerStatus>().notNull().default("active"),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("product_group_colour").on(table.productGroup, table.colour),
    index("product_customer").on(table.customerId),
    uniqueIndex("product_name_key_unique").on(table.nameKey),
    uniqueIndex("product_stock_unique")
      .on(table.productGroup, table.sizeClass, table.colour)
      .where(sql`${table.productGroup} = 'tui_ngcs'`),
    check(
      "product_group_allowed",
      sql`${table.productGroup} in ('laminated_pouch', 'laminated_roll', 'single_film_pouch', 'tui_ngcs')`,
    ),
    check(
      "product_print_type_allowed",
      sql`${table.printType} in ('no_print', 'silk_screen', 'rotogravure', 'offset')`,
    ),
    check(
      "product_pouch_style_allowed",
      sql`${table.pouchStyle} is null or ${table.pouchStyle} in ('stand_up_pouch', 'three_side_seal', 'side_gusset', 'flat_bottom_pouch', 'quad_seal', 'pillow_bag', 't_shirt_bag', 'die_cut_handle', 'adhesive_tape_bag', 'flat_open_bag')`,
    ),
    check(
      "product_pouch_style_shape",
      sql`${table.productGroup} <> 'laminated_roll' or ${table.pouchStyle} is null`,
    ),
    check(
      "product_seal_type_allowed",
      sql`${table.sealType} is null or ${table.sealType} in ('back_center', 'back_offset', 'none')`,
    ),
    check(
      "product_closure_allowed",
      sql`${table.closure} is null or ${table.closure} in ('open', 'zipper', 'zipper_slider', 'adhesive_tape', 'spout')`,
    ),
    check(
      "product_handle_type_allowed",
      sql`${table.handleType} in ('none', 'fit_handle')`,
    ),
    check(
      "product_size_class_allowed",
      sql`${table.sizeClass} is null or ${table.sizeClass} in ('large', 'medium', 'small')`,
    ),
    check(
      "product_colour_allowed",
      sql`${table.colour} is null or ${table.colour} in ('red', 'black', 'yellow', 'pink', 'purple', 'blue', 'sea_blue', 'white', 'silver')`,
    ),
    check(
      "product_tui_ngcs_spout",
      sql`${table.productGroup} <> 'tui_ngcs' or ${table.closure} = 'spout'`,
    ),
    check(
      "product_tui_ngcs_stock",
      sql`${table.productGroup} <> 'tui_ngcs' or (${table.sizeClass} is not null and ${table.colour} is not null)`,
    ),
    check(
      "product_tui_ngcs_style",
      sql`${table.productGroup} <> 'tui_ngcs' or ${table.pouchStyle} = 'stand_up_pouch'`,
    ),
    check(
      "product_tui_ngcs_print",
      sql`${table.productGroup} <> 'tui_ngcs' or ${table.printType} = 'silk_screen'`,
    ),
    check(
      "product_tag_scope",
      sql`${table.productGroup} not in ('single_film_pouch', 'tui_ngcs') or instr(${table.features}, '"tag"') = 0`,
    ),
    check(
      "product_stock_fields",
      sql`${table.productGroup} = 'tui_ngcs' or (${table.sizeClass} is null and ${table.colour} is null)`,
    ),
    check(
      "product_cut_pitch",
      sql`${table.cutPitchMm} is null or ${table.cutPitchMm} > 0`,
    ),
    check(
      "product_web_width",
      sql`${table.webWidthMm} is null or ${table.webWidthMm} > 0`,
    ),
    check(
      "product_finished_width",
      sql`${table.finishedWidthMm} is null or ${table.finishedWidthMm} > 0`,
    ),
    check(
      "product_lanes_at_least_one",
      sql`${table.webWidthMm} is null or ${table.finishedWidthMm} is null or ${table.webWidthMm} / ${table.finishedWidthMm} >= 1`,
    ),
    check(
      "product_dimensions",
      sql`(${table.lengthMm} is null or ${table.lengthMm} > 0) and (${table.widthMm} is null or ${table.widthMm} > 0) and (${table.thicknessMic} is null or ${table.thicknessMic} > 0) and (${table.bottomGussetMm} is null or ${table.bottomGussetMm} > 0) and (${table.sideGussetMm} is null or ${table.sideGussetMm} > 0)`,
    ),
    check(
      "product_selling_price",
      sql`${table.sellingPrice} is null or ${table.sellingPrice} > 0`,
    ),
    check(
      "product_silk_print_price",
      sql`${table.silkPrintPrice} is null or (${table.silkPrintPrice} >= 0 and ${table.productGroup} = 'tui_ngcs')`,
    ),
    check("product_pending_plate_fee", sql`${table.pendingPlateFee} >= 0`),
  ],
);

export const printTool = sqliteTable(
  "print_tool",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull().unique(),
    partnerId: text("partner_id").references(() => partner.id),
    product: text("product").notNull(),
    location: text("location").$type<PrintToolLocation>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp" }).notNull(),
  },
  (table) => [
    index("print_tool_partner").on(table.partnerId),
    check(
      "print_tool_product",
      sql`length(${table.product}) between 1 and 200`,
    ),
    check(
      "print_tool_location_allowed",
      sql`${table.location} in ('vanphat', 'trang_tin', 'kien_tam', 'tue_nhi')`,
    ),
  ],
);
