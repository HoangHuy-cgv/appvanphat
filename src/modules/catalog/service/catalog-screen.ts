import type { EmployeeRole, EmployeeWithLockout } from "../../access/public.ts";
import type { Env } from "../../platform/public.ts";
import { resultRows } from "../../platform/public.ts";
import type { PrintToolLocation } from "../model/print-tool.ts";
import type { BomLineRow } from "../model/bom.ts";
import { formatBomQuantity } from "../model/bom.ts";
import type {
  MaterialGroup,
  MaterialUnit,
  MaterialRow,
} from "../model/material.ts";
import { externalName, shortName } from "../model/naming.ts";
import type {
  PartnerRow,
  PaymentMode,
  SupplierKind,
} from "../model/partner.ts";
import type {
  Closure,
  Colour,
  Feature,
  HandleType,
  PrintType,
  ProductGroup,
  ProductRow,
  PouchStyle,
  SealType,
  SizeClass,
} from "../model/product.ts";
import { accessorySteps, lanesOf } from "../model/product.ts";
import type { PrintToolRow } from "../model/print-tool.ts";
import {
  forbidden,
  json,
  mayOpen,
  sessionFor,
  unauthorized,
} from "./session.ts";

export type CatalogScreenData = {
  partners: PartnerRow[];
  salespeople: { id: string; name: string }[];
  materials: MaterialRow[];
  products: ProductRow[];
  printTools: PrintToolRow[];
  employees: EmployeeWithLockout[];
};

const PARTNER_COLUMNS =
  "id, code, name, full_name, tax_code, contact_name, contact_phone, shipping_address, " +
  "is_customer, payment_mode, salesperson_id, is_supplier, supplier_kind, brands_json, status, updated_at";

const MATERIAL_COLUMNS =
  "id, code, name, full_name, material_group, material_spec, material_unit, width_mm, " +
  "thickness_mic, is_offcut, kind, pack_kg, mix_note, size_mm, colour, length_mm, height_mm, ply, updated_at";

const PRODUCT_COLUMNS =
  "id, code, name, full_name, product_group, print_type, pouch_style, seal_type, closure, " +
  "features, handle_type, cut_pitch_mm, web_width_mm, finished_width_mm, length_mm, width_mm, " +
  "thickness_mic, bottom_gusset_mm, side_gusset_mm, size_class, colour, material_spec, " +
  "selling_price, silk_print_price, customer_id, pending_plate_fee, status, updated_at";

const LOCKOUT_WINDOW_MS = 15 * 60_000;
const LOCKOUT_THRESHOLD = 5;
const RECENT_ATTEMPT_LIMIT = 6;

type RawPartnerRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  tax_code: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  shipping_address: string | null;
  is_customer: number;
  payment_mode: PaymentMode | null;
  salesperson_id: string | null;
  is_supplier: number;
  supplier_kind: SupplierKind | null;
  brands_json: string;
  status: string;
  updated_at: number;
};

type RawMaterialRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  material_group: MaterialGroup;
  material_spec: string | null;
  material_unit: MaterialUnit | null;
  width_mm: number | null;
  thickness_mic: number | null;
  is_offcut: number;
  kind: string | null;
  pack_kg: number | null;
  mix_note: string | null;
  size_mm: number | null;
  colour: string | null;
  length_mm: number | null;
  height_mm: number | null;
  ply: number | null;
  updated_at: number;
};

type RawProductRow = {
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
  updated_at: number;
};

type RawComponentRow = {
  product_id: string;
  material_id: string;
  quantity_micros: number;
  material_code: string | null;
  material_name: string | null;
  material_full_name: string | null;
};

type RawPrintToolRow = {
  id: string;
  code: string;
  product: string;
  partner_id: string | null;
  location: PrintToolLocation;
  updated_at: number;
};

type RawEmployeeRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  phone: string;
  role: EmployeeRole;
  status: "active" | "inactive";
};

type RawAttemptRow = { phone: string; outcome: string };

function isoOf(epochSeconds: number): string {
  return new Date(Number(epochSeconds) * 1000).toISOString();
}

function toPartner(row: RawPartnerRow, redactSupplier: boolean): PartnerRow {
  const brands: unknown = JSON.parse(row.brands_json);
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    taxCode: row.tax_code,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    shippingAddress: row.shipping_address,
    brands: Array.isArray(brands)
      ? brands.filter((brand): brand is string => typeof brand === "string")
      : [],
    status: row.status === "inactive" ? "inactive" : "active",
    updatedAt: isoOf(row.updated_at),
    paymentMode: row.payment_mode ?? "prepaid",
    customer:
      row.is_customer === 1 ? { salespersonId: row.salesperson_id } : null,
    supplier:
      !redactSupplier && row.is_supplier === 1 && row.supplier_kind !== null
        ? { kind: row.supplier_kind }
        : null,
  };
}

function toMaterial(row: RawMaterialRow): MaterialRow {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    group: row.material_group,
    spec: row.material_spec,
    unit: row.material_unit,
    widthMm: row.width_mm,
    thicknessMic: row.thickness_mic,
    isOffcut: row.is_offcut === 1,
    kind: row.kind,
    packKg: row.pack_kg,
    mixNote: row.mix_note,
    sizeMm: row.size_mm,
    colour: row.colour,
    lengthMm: row.length_mm,
    heightMm: row.height_mm,
    ply: row.ply,
    updatedAt: isoOf(row.updated_at),
  };
}

function toProduct(row: RawProductRow, bom: readonly BomLineRow[]): ProductRow {
  const features = JSON.parse(row.features) as Feature[];
  const input = {
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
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
    materialSpec: row.material_spec ?? null,
    sellingPrice: row.selling_price,
    silkPrintPrice: row.silk_print_price ?? null,
    customerId: row.customer_id ?? null,
    pendingPlateFee: row.pending_plate_fee ?? 0,
  };
  return {
    id: row.id,
    code: row.code,
    ...input,
    lanes: lanesOf(input),
    accessorySteps: accessorySteps(input),
    status: row.status === "inactive" ? "inactive" : "active",
    bom,
    updatedAt: isoOf(row.updated_at),
  };
}

function toPrintTool(row: RawPrintToolRow): PrintToolRow {
  return {
    id: row.id,
    code: row.code,
    product: row.product,
    partnerId: row.partner_id,
    location: row.location,
    updatedAt: isoOf(row.updated_at),
  };
}

function normalizePhone(raw: string): string {
  const stripped = raw.replace(/[\s.\-()]/g, "");
  if (stripped.startsWith("+84")) return `0${stripped.slice(3)}`;
  if (stripped.startsWith("84") && stripped.length === 11) {
    return `0${stripped.slice(2)}`;
  }
  return stripped;
}

function isLockedAttempts(outcomes: readonly string[]): boolean {
  if (outcomes[0] === "unlock") return false;
  if (outcomes[0] === "account_locked") return true;
  let consecutive = 0;
  for (const outcome of outcomes) {
    if (outcome !== "wrong_password") break;
    consecutive += 1;
    if (consecutive >= LOCKOUT_THRESHOLD) return true;
  }
  return false;
}

function lockedPhones(rows: readonly RawAttemptRow[]): Set<string> {
  const recentByPhone = new Map<string, string[]>();
  for (const row of rows) {
    const outcomes = recentByPhone.get(row.phone) ?? [];
    if (outcomes.length >= RECENT_ATTEMPT_LIMIT) continue;
    outcomes.push(row.outcome);
    recentByPhone.set(row.phone, outcomes);
  }
  const locked = new Set<string>();
  for (const [phone, outcomes] of recentByPhone) {
    if (isLockedAttempts(outcomes)) locked.add(phone);
  }
  return locked;
}

function toEmployee(
  row: RawEmployeeRow,
  locked: ReadonlySet<string>,
): EmployeeWithLockout {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    status: row.status,
    isLocked: locked.has(normalizePhone(row.phone)),
  };
}

function bomRowsByProduct(
  rows: readonly RawComponentRow[],
): Map<string, BomLineRow[]> {
  const byProduct = new Map<string, BomLineRow[]>();
  for (const row of rows) {
    const lines = byProduct.get(row.product_id) ?? [];
    const quantityMicros = Number(row.quantity_micros);
    lines.push({
      materialId: row.material_id,
      code: row.material_code ?? "",
      name:
        row.material_name === null
          ? ""
          : shortName(row.material_name, row.material_full_name),
      quantityMicros,
      quantity: formatBomQuantity(quantityMicros),
    });
    byProduct.set(row.product_id, lines);
  }
  for (const lines of byProduct.values()) {
    lines.sort((left, right) => left.code.localeCompare(right.code));
  }
  return byProduct;
}

async function readCatalogScreenData(
  env: Env,
  session: NonNullable<Awaited<ReturnType<typeof sessionFor>>>,
): Promise<CatalogScreenData> {
  if (session.role === "sales") {
    const results = await env.DB.batch([
      env.DB.prepare(
        `select ${PARTNER_COLUMNS} from partner where status = 'active' and is_customer = 1 and salesperson_id = ? order by code`,
      ).bind(session.employeeId),
      env.DB.prepare(
        "select id, name from employee where id = ? and role = 'sales' and status = 'active'",
      ).bind(session.employeeId),
    ]);
    return {
      partners: resultRows<RawPartnerRow>(results[0]).map((row) =>
        toPartner(row, true),
      ),
      salespeople: resultRows<{ id: string; name: string }>(results[1]),
      materials: [],
      products: [],
      printTools: [],
      employees: [],
    };
  }

  const cutoffSeconds = Math.floor((Date.now() - LOCKOUT_WINDOW_MS) / 1000);
  const results = await env.DB.batch([
    env.DB.prepare(
      `select ${PARTNER_COLUMNS} from partner where status = 'active' order by code`,
    ),
    env.DB.prepare(`select ${MATERIAL_COLUMNS} from material order by code`),
    env.DB.prepare(`select ${PRODUCT_COLUMNS} from product order by code`),
    env.DB.prepare(
      "select pc.product_id, pc.material_id, pc.quantity_micros, " +
        "m.code as material_code, m.name as material_name, m.full_name as material_full_name " +
        "from product_component pc left join material m on m.id = pc.material_id",
    ),
    env.DB.prepare(
      "select id, code, product, partner_id, location, updated_at from print_tool order by code",
    ),
    env.DB.prepare(
      "select id, code, name, full_name, phone, role, status from employee order by name",
    ),
    env.DB.prepare(
      "select phone, outcome from sign_in_attempt where attempted_at >= ? order by id desc",
    ).bind(cutoffSeconds),
  ]);

  const boms = bomRowsByProduct(resultRows<RawComponentRow>(results[3]));
  const locked = lockedPhones(resultRows<RawAttemptRow>(results[6]));
  const employees = resultRows<RawEmployeeRow>(results[5]).map((row) =>
    toEmployee(row, locked),
  );
  return {
    partners: resultRows<RawPartnerRow>(results[0]).map((row) =>
      toPartner(row, false),
    ),
    salespeople: employees
      .filter((row) => row.role === "sales" && row.status === "active")
      .map((row) => ({ id: row.id, name: row.name })),
    materials: resultRows<RawMaterialRow>(results[1]).map(toMaterial),
    products: resultRows<RawProductRow>(results[2]).map((row) =>
      toProduct(row, boms.get(row.id) ?? []),
    ),
    printTools: resultRows<RawPrintToolRow>(results[4]).map(toPrintTool),
    employees,
  };
}

export async function catalogScreen(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (!mayOpen(session.role)) return forbidden();
  return json(await readCatalogScreenData(env, session), 200);
}
