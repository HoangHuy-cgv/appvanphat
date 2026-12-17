import type { Env } from "../../platform/public.ts";
import { chunked, isOneOf, resultRows } from "../../platform/public.ts";

import { externalName, shortName } from "../model/naming.ts";
import type { MaterialGroup, MaterialUnit } from "../model/material.ts";
import type { PaymentMode, SupplierKind } from "../model/partner.ts";
import type { PrintToolLocation } from "../model/print-tool.ts";
import { FEATURES, type Feature } from "../model/product.ts";
import type {
  Closure,
  Colour,
  HandleType,
  PrintType,
  ProductGroup,
  ProductSpec,
  PouchStyle,
  SealType,
  SizeClass,
} from "../model/product.ts";

export type CatalogPartner = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  taxCode: string | null;
  contactPhone: string | null;
  shippingAddress: string | null;
  paymentMode: PaymentMode;
  salespersonId: string | null;
  brands: string[];
  isCustomer: boolean;
  isSupplier: boolean;
  supplierKind: SupplierKind | null;
  active: boolean;
};

export type CatalogProduct = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  productGroup: ProductGroup;
  printType: PrintType;
  sellingPrice: number | null;
  silkPrintPrice: number | null;
  customerId: string | null;
  pendingPlateFee: number;
  hasBom: boolean;
  hasTag: boolean;
  spec: ProductSpec;
  active: boolean;
};

type PartnerRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  tax_code: string | null;
  contact_phone: string | null;
  shipping_address: string | null;
  is_customer: number;
  is_supplier: number;
  payment_mode: PaymentMode | null;
  supplier_kind: SupplierKind | null;
  salesperson_id: string | null;
  brands_json: string;
  status: string;
};

type ProductRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  product_group: ProductGroup;
  print_type: PrintType;
  pouch_style: PouchStyle | null;
  seal_type: SealType | null;
  closure: Closure | null;
  features: string;
  handle_type: HandleType;
  cut_pitch_mm: number | null;
  web_width_mm: number | null;
  finished_width_mm: number | null;
  length_mm: number | null;
  width_mm: number | null;
  thickness_mic: number | null;
  bottom_gusset_mm: number | null;
  side_gusset_mm: number | null;
  size_class: SizeClass | null;
  colour: Colour | null;
  material_spec: string | null;
  selling_price: number | null;
  silk_print_price: number | null;
  customer_id: string | null;
  pending_plate_fee: number | null;
  status: string | null;
};

const PARTNER_COLUMNS =
  "id, code, name, full_name, tax_code, contact_phone, shipping_address, is_customer, is_supplier, payment_mode, supplier_kind, " +
  "salesperson_id, brands_json, status";

const PRODUCT_COLUMNS =
  "id, code, name, full_name, product_group, print_type, pouch_style, seal_type, closure, " +
  "features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, " +
  "width_mm, thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, material_spec, " +
  "selling_price, silk_print_price, customer_id, pending_plate_fee, status";

function parseBrandsJson(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((brand): brand is string => typeof brand === "string")
      : [];
  } catch (error) {
    throw new Error(`a partner brands column is not JSON: ${value}`, {
      cause: error,
    });
  }
}

function parseFeatures(value: string): Feature[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error(`a product features column is not JSON: ${value}`);
  }
  if (!Array.isArray(parsed)) {
    throw new Error(`a product features column is not JSON: ${value}`);
  }
  const features: Feature[] = [];
  for (const entry of parsed) {
    if (!isOneOf(FEATURES, entry)) {
      throw new Error(`a product features column is not JSON: ${value}`);
    }
    features.push(entry);
  }
  return features;
}

function toPartner(row: PartnerRow): CatalogPartner {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    taxCode: row.tax_code,
    contactPhone: row.contact_phone,
    shippingAddress: row.shipping_address,
    paymentMode: row.payment_mode ?? "prepaid",
    salespersonId: row.salesperson_id,
    brands: parseBrandsJson(row.brands_json),
    isCustomer: row.is_customer === 1,
    isSupplier: row.is_supplier === 1,
    supplierKind: row.supplier_kind,
    active: row.status === "active",
  };
}

function toProduct(
  row: ProductRow,
  withBom: ReadonlySet<string>,
): CatalogProduct {
  const features = parseFeatures(row.features);
  const spec: ProductSpec = {
    productGroup: row.product_group,
    printType: row.print_type,
    pouchStyle: row.pouch_style,
    sealType: row.seal_type,
    closure: row.closure,
    spoutMm: null,
    features,
    handleType: row.handle_type,
    cutPitchMm: row.cut_pitch_mm,
    webWidthMm: row.web_width_mm,
    finishedWidthMm: row.finished_width_mm,
    lengthMm: row.length_mm,
    widthMm: row.width_mm,
    thicknessMic: row.thickness_mic,
    bottomGussetMm: row.bottom_gusset_mm,
    sideGussetMm: row.side_gusset_mm,
    sizeClass: row.size_class,
    colour: row.colour,
    materialSpec: row.material_spec,
  };
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    productGroup: row.product_group,
    printType: row.print_type,
    sellingPrice: row.selling_price,
    silkPrintPrice: row.silk_print_price,
    customerId: row.customer_id,
    pendingPlateFee: row.pending_plate_fee ?? 0,
    hasBom: withBom.has(row.id),
    hasTag: features.includes("tag"),
    spec,
    active: (row.status ?? "active") === "active",
  };
}

async function productsWithBom(
  env: Env,
  productIds: string[],
): Promise<Set<string>> {
  const withBom = new Set<string>();
  const unique = [...new Set(productIds.filter((id) => id !== ""))];
  if (unique.length === 0) return withBom;
  for (const chunk of chunked(unique)) {
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `select product_id from product_component where product_id in (${marks}) group by product_id`,
    )
      .bind(...chunk)
      .all<{ product_id: string }>();
    for (const row of result.results ?? []) {
      if (typeof row.product_id === "string") withBom.add(row.product_id);
    }
  }
  return withBom;
}

export type CatalogReadStatements = {
  customers: D1PreparedStatement;
  products: D1PreparedStatement;
  boms: D1PreparedStatement;
};

export function catalogReadStatements(env: Env): CatalogReadStatements {
  return {
    customers: env.DB.prepare(
      `select ${PARTNER_COLUMNS} from partner where is_customer = 1 order by code`,
    ),
    products: env.DB.prepare(
      `select ${PRODUCT_COLUMNS} from product order by code`,
    ),
    boms: env.DB.prepare("select distinct product_id from product_component"),
  };
}

export function catalogSnapshotFromStatements(input: {
  customers: unknown;
  products: unknown;
  boms: unknown;
}): { customers: CatalogPartner[]; products: CatalogProduct[] } {
  const withBom = new Set<string>();
  for (const row of resultRows<{ product_id?: unknown }>(input.boms)) {
    if (typeof row.product_id === "string") withBom.add(row.product_id);
  }
  return {
    customers: resultRows<PartnerRow>(input.customers).map(toPartner),
    products: resultRows<ProductRow>(input.products).map((row) =>
      toProduct(row, withBom),
    ),
  };
}

export async function readCatalogSnapshot(
  env: Env,
): Promise<{ customers: CatalogPartner[]; products: CatalogProduct[] }> {
  const statements = catalogReadStatements(env);
  const results = await env.DB.batch([
    statements.customers,
    statements.products,
    statements.boms,
  ]);
  return catalogSnapshotFromStatements({
    customers: results[0],
    products: results[1],
    boms: results[2],
  });
}

export async function readCustomer(
  env: Env,
  customerId: string,
): Promise<CatalogPartner | null> {
  const row = await env.DB.prepare(
    `select ${PARTNER_COLUMNS} from partner where id = ?`,
  )
    .bind(customerId)
    .first<PartnerRow>();
  if (row === null) return null;
  if (row.is_customer !== 1) return null;
  return toPartner(row);
}

export async function listCustomers(env: Env): Promise<CatalogPartner[]> {
  const result = await env.DB.prepare(
    `select ${PARTNER_COLUMNS} from partner where is_customer = 1 order by code`,
  ).all<PartnerRow>();
  return (result.results ?? []).map(toPartner);
}

export async function readPartner(
  env: Env,
  partnerId: string,
): Promise<CatalogPartner | null> {
  const row = await env.DB.prepare(
    `select ${PARTNER_COLUMNS} from partner where id = ?`,
  )
    .bind(partnerId)
    .first<PartnerRow>();
  if (row === null) return null;
  return toPartner(row);
}

export async function listPartners(env: Env): Promise<CatalogPartner[]> {
  const result = await env.DB.prepare(
    `select ${PARTNER_COLUMNS} from partner order by code`,
  ).all<PartnerRow>();
  return (result.results ?? []).map(toPartner);
}

export async function readProducts(
  env: Env,
  productIds: string[],
): Promise<Map<string, CatalogProduct>> {
  const found = new Map<string, CatalogProduct>();
  const unique = [...new Set(productIds.filter((id) => id !== ""))];
  if (unique.length === 0) return found;
  const rows: ProductRow[] = [];
  for (const chunk of chunked(unique)) {
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `select ${PRODUCT_COLUMNS} from product where id in (${marks})`,
    )
      .bind(...chunk)
      .all<ProductRow>();
    rows.push(...(result.results ?? []));
  }
  const withBom = await productsWithBom(
    env,
    rows.map((row) => row.id),
  );
  for (const row of rows) found.set(row.id, toProduct(row, withBom));
  return found;
}

export async function listProducts(env: Env): Promise<CatalogProduct[]> {
  const result = await env.DB.prepare(
    `select ${PRODUCT_COLUMNS} from product order by code`,
  ).all<ProductRow>();
  const rows = result.results ?? [];
  const withBom = await productsWithBom(
    env,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toProduct(row, withBom));
}

export type CatalogMaterial = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  group: MaterialGroup;
  unit: MaterialUnit | null;
  widthMm: number | null;
  thicknessMic: number | null;
  isOffcut: boolean;
  kind: string | null;
  active: boolean;
};

type MaterialRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  material_group: MaterialGroup;
  material_unit: MaterialUnit | null;
  width_mm: number | null;
  thickness_mic: number | null;
  is_offcut: number;
  kind: string | null;
  status: string;
};

export async function listMaterials(env: Env): Promise<CatalogMaterial[]> {
  const result = await env.DB.prepare(
    "select id, code, name, full_name, material_group, material_unit, width_mm, thickness_mic, is_offcut, kind, status from material order by code",
  ).all<MaterialRow>();
  return (result.results ?? []).map((row) => {
    return {
      id: row.id,
      code: row.code,
      name: shortName(row.name, row.full_name),
      fullName: externalName(row.full_name, "") || null,
      group: row.material_group,
      unit: row.material_unit,
      widthMm: row.width_mm,
      thicknessMic: row.thickness_mic,
      isOffcut: row.is_offcut === 1,
      kind: row.kind,
      active: row.status === "active",
    };
  });
}

export type CatalogPrintTool = {
  id: string;
  code: string;
  product: string;
  partnerId: string | null;
  location: PrintToolLocation;
};

type PrintToolReadRow = {
  id: string;
  code: string;
  product: string;
  partner_id: string | null;
  location: PrintToolLocation;
};

export async function readPrintToolsByIds(
  env: Env,
  printToolIds: readonly string[],
): Promise<Map<string, CatalogPrintTool>> {
  const found = new Map<string, CatalogPrintTool>();
  const unique = [...new Set(printToolIds.filter((id) => id !== ""))];
  if (unique.length === 0) return found;
  for (const chunk of chunked(unique)) {
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `select id, code, product, partner_id, location from print_tool where id in (${marks})`,
    )
      .bind(...chunk)
      .all<PrintToolReadRow>();
    for (const row of result.results ?? []) {
      found.set(row.id, {
        id: row.id,
        code: row.code,
        product: row.product,
        partnerId: row.partner_id,
        location: row.location,
      });
    }
  }
  return found;
}

export async function listPrintTools(env: Env): Promise<CatalogPrintTool[]> {
  const result = await env.DB.prepare(
    "select id, code, product, partner_id, location from print_tool order by code",
  ).all<PrintToolReadRow>();
  return (result.results ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    product: row.product,
    partnerId: row.partner_id,
    location: row.location,
  }));
}

export async function readBomLines(
  env: Env,
  productIds: readonly string[],
): Promise<Map<string, { materialId: string; quantityMicros: number }[]>> {
  const lines = new Map<
    string,
    { materialId: string; quantityMicros: number }[]
  >();
  const unique = [...new Set(productIds.filter((id) => id !== ""))];
  if (unique.length === 0) return lines;
  for (const chunk of chunked(unique)) {
    const marks = chunk.map(() => "?").join(",");
    const result = await env.DB.prepare(
      `select product_id, material_id, quantity_micros from product_component where product_id in (${marks}) order by created_at, id`,
    )
      .bind(...chunk)
      .all<{
        product_id: string;
        material_id: string;
        quantity_micros: number;
      }>();
    for (const row of result.results ?? []) {
      const list = lines.get(row.product_id) ?? [];
      list.push({
        materialId: row.material_id,
        quantityMicros: Number(row.quantity_micros),
      });
      lines.set(row.product_id, list);
    }
  }
  return lines;
}
