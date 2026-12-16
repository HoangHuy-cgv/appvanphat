import { labelFor, labelMap } from "../../../labels/index.ts";

const FIELD_LABELS: Readonly<Record<string, string>> = {
  account: labelFor("field", "account"),
  added: labelFor("field", "added"),
  allocation: labelFor("field", "allocation"),
  allocation_unlink: labelFor("field", "allocation_unlink"),
  amount: labelFor("field", "amount"),
  bom_line: labelFor("entity", "product_component"),
  brand: labelFor("entity", "brand"),
  brands: labelFor("entity", "brand"),
  buyer: labelFor("field", "film_buyer"),
  claim: labelFor("job_card_state", "claimed"),
  closure: labelFor("field", "closure"),
  code: labelFor("field", "print_tool_code"),
  colour: labelFor("field", "colour"),
  contact_name: labelFor("field", "contact_name"),
  contact_phone: labelFor("field", "contact_phone"),
  converted_order_id: labelFor("field", "order_code"),
  customer: labelFor("entity", "customer"),
  customer_id: labelFor("entity", "customer"),
  customer_payment_mode: labelFor("field", "payment_mode"),
  cut_pitch_mm: labelFor("field", "cut_pitch_mm"),
  cylinder_quantity: labelFor("field", "cylinder_quantity"),
  cylinder_unit_price: labelFor("field", "print_tool_price"),
  damaged: labelFor("return_reason", "damaged"),
  delivery_date: labelFor("field", "delivery_date"),
  design_file_key: labelFor("field", "design_file_key"),
  edit: labelFor("field", "edit"),
  features: labelFor("field", "features"),
  finished_width_mm: labelFor("field", "finished_width_mm"),
  full_name: labelFor("field", "full_name"),
  bottom_gusset_mm: labelFor("field", "bottom_gusset_mm"),
  side_gusset_mm: labelFor("field", "side_gusset_mm"),
  group: labelFor("field", "material_group"),
  handle_type: labelFor("field", "handle_type"),
  height_mm: labelFor("field", "material_height_mm"),
  invoice_number: labelFor("invoice", "invoice_number"),
  invoiced: labelFor("money", "invoiced"),
  kind: labelFor("field", "material_kind"),
  length_mm: labelFor("field", "length_mm"),
  line: labelFor("entity", "sales_order_line"),
  location: labelFor("field", "print_tool_location"),
  lockout: labelFor("field", "lockout"),
  material_id: labelFor("entity", "material"),
  material_spec: labelFor("field", "material_spec"),
  mix_note: labelFor("field", "mix_note"),
  moq_micros: labelFor("field", "moq_micros"),
  must_change_password: labelFor("action", "change_password"),
  name: labelFor("field", "name"),
  note: labelFor("field", "history_note"),
  opening_balance: labelFor("field", "opening_balance"),
  order_type: labelFor("field", "order_type"),
  pack_kg: labelFor("field", "pack_kg"),
  partner_id: labelFor("entity", "partner"),
  password_reset: labelFor("action", "reset_password"),
  pause: labelFor("job_card_state", "paused"),
  payment_mode: labelFor("field", "payment_mode"),
  pending_plate_fee: labelFor("field", "pending_plate_fee"),
  plate_fee: labelFor("field", "plate_fee"),
  ply: labelFor("field", "ply"),
  priority: labelFor("production_badge", "priority"),
  product: labelFor("entity", "product"),
  product_group: labelFor("field", "product_group"),
  print_type: labelFor("field", "print_type"),
  pouch_style: labelFor("field", "pouch_style"),
  proof_photo_key: labelFor("field", "proof_photo"),
  quantity: labelFor("field", "quantity"),
  quantity_micros: labelFor("field", "quantity"),
  removed: labelFor("field", "removed"),
  returned: labelFor("field", "returned_quantity"),
  role: labelFor("field", "role"),
  route: labelFor("field", "route"),
  salesperson_id: labelFor("field", "salesperson_id"),
  seal_type: labelFor("field", "seal_type"),
  selling_price: labelFor("field", "selling_price"),
  shipping_address: labelFor("field", "shipping_address"),
  silk_print_price: labelFor("field", "silk_print_price"),
  size_class: labelFor("field", "size_class"),
  size_mm: labelFor("field", "size_mm"),
  spec: labelFor("field", "material_spec"),
  spec_lines: labelFor("field", "spec_lines"),
  spout_mm: labelFor("field", "spout_mm"),
  state: labelFor("field", "state"),
  status: labelFor("field", "status"),
  supplier_kind: labelFor("field", "partner_kind"),
  supplier_payment_mode: labelFor("field", "payment_mode"),
  tax_code: labelFor("field", "tax_code"),
  thickness_mic: labelFor("field", "material_thickness_mic"),
  unit: labelFor("field", "unit"),
  unit_price: labelFor("field", "unit_price"),
  unit_price_vnd: labelFor("field", "unit_price"),
  web_width_mm: labelFor("field", "web_width_mm"),
  width_mm: labelFor("field", "width_mm"),
};

type LabelTable = Readonly<Record<string, string>>;

const STATE_TABLES: Readonly<Record<string, LabelTable>> = {
  blowing_film_sale: labelMap("cash_voucher_state"),
  cash_transfer: labelMap("cash_voucher_state"),
  cash_voucher: labelMap("cash_voucher_state"),
  film_purchase: labelMap("cash_voucher_state"),
  print_job: labelMap("print_job_state"),
  purchase_order: labelMap("purchase_order_state"),
  quotation: labelMap("quotation_state"),
  receipt: labelMap("receipt_state"),
  sales_order: labelMap("sales_order_state"),
  sales_tool_charge: labelMap("tool_charge_state"),
  work_order: labelMap("work_order_state"),
};

const ATTRIBUTE_TABLES: Readonly<Record<string, LabelTable>> = {
  closure: labelMap("closure"),
  colour: labelMap("colour"),
  handle_type: labelMap("handle_type"),
  pouch_style: labelMap("pouch_style"),
  print_type: labelMap("print_type"),
  product_group: labelMap("product_group"),
  seal_type: labelMap("seal_type"),
  size_class: labelMap("size_class"),
};

const FALLBACK_STATE_TABLES: readonly LabelTable[] = [
  labelMap("sales_order_state"),
  labelMap("quotation_state"),
  labelMap("purchase_order_state"),
  labelMap("receipt_state"),
  labelMap("print_job_state"),
  labelMap("work_order_state"),
  labelMap("cash_voucher_state"),
  labelMap("tool_charge_state"),
];

const FEATURE_TABLE: LabelTable = labelMap("feature");
const KIND_TABLES: readonly LabelTable[] = [
  labelMap("chemical_kind"),
  labelMap("accessory_kind"),
  labelMap("packaging_kind"),
  labelMap("scrap_kind"),
];
const UNIT_TABLES: readonly LabelTable[] = [
  labelMap("unit"),
  labelMap("accounting_unit"),
];
const GROUP_TABLES: readonly LabelTable[] = [
  labelMap("material_group"),
  labelMap("stock_group"),
];
const EMPLOYEE_STATUS_TABLE: LabelTable = labelMap("employee_status");
const PARTNER_STATUS_TABLE: LabelTable = labelMap("partner_status");
const ROLE_TABLE: LabelTable = labelMap("role");
const PAYMENT_MODE_TABLE: LabelTable = labelMap("payment_mode");
const ORDER_TYPE_TABLE: LabelTable = labelMap("order_type");
const ROUTE_TABLE: LabelTable = labelMap("route");
const SUPPLIER_KIND_TABLE: LabelTable = labelMap("supplier_kind");
const LOCATION_TABLE: LabelTable = labelMap("location");
const FILM_BUYER_TABLE: LabelTable = labelMap("film_sale_buyer");
const ACCOUNT_TABLE: LabelTable = labelMap("account");
const INVOICE_TABLE: LabelTable = labelMap("invoice");
const BADGE_TABLE: LabelTable = labelMap("production_badge");
const WORK_STEP_TABLE: LabelTable = labelMap("work_step");
const SALES_ORDER_STATE_TABLE: LabelTable = labelMap("sales_order_state");

function lookupFirst(
  tables: readonly LabelTable[],
  code: string,
): string | null {
  for (const table of tables) {
    const hit = table[code];
    if (hit !== undefined) return hit;
  }
  return null;
}

/**
 * Concise Vietnamese label for a stored history field code.
 * Line rows arrive as `<product name> · <field>`; the caller localizes the
 * suffix and keeps the product name untouched.
 */
export function changeFieldLabel(
  field: string,
  entity?: string | null,
): string {
  if (field === "full_name" && entity === "material") {
    return labelFor("field", "material_full_name");
  }
  if (field === "full_name" && entity === "product") {
    return labelFor("field", "product_full_name");
  }
  return FIELD_LABELS[field] ?? field;
}

/**
 * Concise Vietnamese text for a stored before/after value.
 * Free text (names, numbers, dates, reasons, ids) passes through untouched.
 */
export function changeValueText(
  field: string,
  value: string | null,
  entity?: string | null,
): string {
  if (value === null || value === "") return "—";
  if (field === "design_file_key") return "Đã có tệp";
  if (field === "proof_photo_key") return "Đã có ảnh";
  const cancelReason = /^cancel:\s*(.+)$/.exec(value);
  if (cancelReason !== null) {
    const table =
      (entity !== null && entity !== undefined
        ? STATE_TABLES[entity]
        : undefined) ?? SALES_ORDER_STATE_TABLE;
    return `${table["cancel"] ?? "Đã hủy"}: ${cancelReason[1]}`;
  }
  if (field === "state") {
    if (entity !== null && entity !== undefined) {
      return STATE_TABLES[entity]?.[value] ?? value;
    }
    return lookupFirst(FALLBACK_STATE_TABLES, value) ?? value;
  }
  if (field === "status") {
    if (entity === "employee") return EMPLOYEE_STATUS_TABLE[value] ?? value;
    return PARTNER_STATUS_TABLE[value] ?? value;
  }
  if (field === "role") return ROLE_TABLE[value] ?? value;
  if (
    field === "payment_mode" ||
    field === "customer_payment_mode" ||
    field === "supplier_payment_mode"
  ) {
    return PAYMENT_MODE_TABLE[value] ?? value;
  }
  if (field === "order_type") return ORDER_TYPE_TABLE[value] ?? value;
  if (field === "route") return ROUTE_TABLE[value] ?? value;
  if (field === "supplier_kind") {
    return SUPPLIER_KIND_TABLE[value] ?? value;
  }
  if (field === "unit") return lookupFirst(UNIT_TABLES, value) ?? value;
  if (field === "group") return lookupFirst(GROUP_TABLES, value) ?? value;
  if (field === "kind") return lookupFirst(KIND_TABLES, value) ?? value;
  const attributeTable = ATTRIBUTE_TABLES[field];
  if (attributeTable !== undefined) return attributeTable[value] ?? value;
  if (field === "features") {
    return value
      .split(",")
      .map((code) => FEATURE_TABLE[code.trim()] ?? code.trim())
      .join(", ");
  }
  if (field === "location") return LOCATION_TABLE[value] ?? value;
  if (field === "buyer") return FILM_BUYER_TABLE[value] ?? value;
  if (field === "account") return ACCOUNT_TABLE[value] ?? value;
  if (field === "lockout") {
    if (value === "locked") return EMPLOYEE_STATUS_TABLE["locked"] ?? value;
    return labelFor("action", "unlock");
  }
  if (field === "password_reset") {
    return labelFor("action", "reset_password");
  }
  if (field === "invoiced") {
    return INVOICE_TABLE[value === "true" ? "issued" : "not_issued"] ?? value;
  }
  if (field === "must_change_password" || field === "priority") {
    const key = value === "true" || value === "1" ? "on" : "off";
    return BADGE_TABLE[key] ?? value;
  }
  if (field === "claim") return WORK_STEP_TABLE[value] ?? value;
  if (field === "allocation" && (value === "previous" || value === "edited")) {
    return value === "previous" ? "Trước đó" : "Đã sửa";
  }
  if (field === "edit" && value === "lines") {
    return labelFor("entity", "sales_order_line");
  }
  if (value === "true") return "Có";
  if (value === "false") return "Không";
  return value;
}
