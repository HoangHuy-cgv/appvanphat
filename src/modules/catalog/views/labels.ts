import { labelFor, labelMap } from "../../../labels/index.ts";
import type { BomUnit } from "../model/bom.ts";
import type { MaterialGroup, MaterialUnit } from "../model/material.ts";
import type {
  PartnerStatus,
  PaymentMode,
  SupplierKind,
} from "../model/partner.ts";
import type { PrintToolLocation } from "../model/print-tool.ts";
import type {
  AccessoryStep,
  Closure,
  Colour,
  Feature,
  HandleType,
  PrintType,
  ProductGroup,
  PouchStyle,
  SealType,
  SizeClass,
} from "../model/product.ts";

export const LABEL = {
  partner: labelFor("entity", "partner"),
  customer: labelFor("entity", "customer"),
  supplier: labelFor("entity", "supplier"),
  material: labelFor("entity", "material"),
  product: labelFor("entity", "product"),
  printTool: labelFor("entity", "print_tool"),
  employee: labelFor("entity", "employee"),
} as const;

export const PRINT_TOOL_LOCATION_LABEL: Record<PrintToolLocation, string> =
  labelMap("location");

export const PAYMENT_LABEL: Record<PaymentMode, string> =
  labelMap("payment_mode");

export const SUPPLIER_KIND_LABEL: Record<SupplierKind, string> =
  labelMap("supplier_kind");

export const STATUS_LABEL: Record<PartnerStatus, string> =
  labelMap("partner_status");

export const PRODUCT_GROUP_LABEL: Record<ProductGroup, string> =
  labelMap("product_group");

export const PRINT_TYPE_LABEL: Record<PrintType, string> =
  labelMap("print_type");

export const POUCH_STYLE_LABEL: Record<PouchStyle, string> =
  labelMap("pouch_style");

export const SEAL_TYPE_LABEL: Record<SealType, string> = labelMap("seal_type");

export const CLOSURE_LABEL: Record<Closure, string> = labelMap("closure");

export const FEATURE_LABEL: Record<Feature, string> = labelMap("feature");

export const HANDLE_TYPE_LABEL: Record<HandleType, string> =
  labelMap("handle_type");

export const SIZE_CLASS_LABEL: Record<SizeClass, string> =
  labelMap("size_class");

export const COLOUR_LABEL: Record<Colour, string> = labelMap("colour");

export const BOM_UNIT_LABEL: Record<BomUnit, string> = labelMap("unit");

export const MATERIAL_GROUP_LABEL: Record<MaterialGroup, string> = {
  film: labelFor("material_group", "film"),
  chemical: labelFor("material_group", "chemical"),
  packaging: labelFor("material_group", "packaging"),
  accessory: labelFor("stock_group", "accessory"),
  scrap: labelFor("stock_group", "scrap"),
};

export const MATERIAL_UNIT_LABEL: Record<MaterialUnit, string> =
  labelMap("unit");

const CHEMICAL_KIND_LABEL = labelMap("chemical_kind");
const ACCESSORY_KIND_LABEL = labelMap("accessory_kind");
const PACKAGING_KIND_LABEL = labelMap("packaging_kind");
const SCRAP_KIND_LABEL = labelMap("scrap_kind");

export function materialKindOptions(
  group: MaterialGroup | null,
): readonly { value: string; label: string }[] {
  if (group === "chemical") {
    return Object.entries(CHEMICAL_KIND_LABEL).map(([value, label]) => ({
      value,
      label,
    }));
  }
  if (group === "accessory") {
    return Object.entries(ACCESSORY_KIND_LABEL).map(([value, label]) => ({
      value,
      label,
    }));
  }
  if (group === "packaging") {
    return Object.entries(PACKAGING_KIND_LABEL).map(([value, label]) => ({
      value,
      label,
    }));
  }
  if (group === "scrap") {
    return Object.entries(SCRAP_KIND_LABEL).map(([value, label]) => ({
      value,
      label,
    }));
  }
  return [];
}

export function materialKindLabel(
  group: MaterialGroup | null,
  kind: string | null,
): string | null {
  if (kind === null || kind === "") return null;
  const match = materialKindOptions(group).find(
    (entry) => entry.value === kind,
  );
  return match ? match.label : kind;
}

export const ACCESSORY_STEP_LABEL: Record<AccessoryStep, string> =
  labelMap("work_step");

export const TERM = {
  create_partner: labelFor("action", "create_partner"),
  deactivate_partner: labelFor("action", "deactivate_partner"),
  save: labelFor("action", "save"),
  contact_name: labelFor("field", "contact_name"),
  contact_phone: labelFor("field", "contact_phone"),
  shipping_address: labelFor("field", "shipping_address"),
  material_full_name: labelFor("field", "material_full_name"),
  product_full_name: labelFor("field", "product_full_name"),
  material_group: labelFor("field", "material_group"),
  material_kind: labelFor("field", "material_kind"),
  material_spec: labelFor("field", "material_spec"),
  material_unit: labelFor("field", "unit"),
  material_width_mm: labelFor("field", "material_width_mm"),
  material_thickness_mic: labelFor("field", "material_thickness_mic"),
  material_length_mm: labelFor("field", "material_length_mm"),
  material_height_mm: labelFor("field", "material_height_mm"),
  material_colour: labelFor("field", "material_colour"),
  pack_kg: labelFor("field", "pack_kg"),
  mix_note: labelFor("field", "mix_note"),
  size_mm: labelFor("field", "size_mm"),
  ply: labelFor("field", "ply"),
  create_material: labelFor("action", "create_material"),
  product_name: labelFor("field", "product_name"),
  create_product: labelFor("action", "create_product"),
  product_group: labelFor("field", "product_group"),
  print_type: labelFor("field", "print_type"),
  pouch_style: labelFor("field", "pouch_style"),
  seal_type: labelFor("field", "seal_type"),
  closure: labelFor("field", "closure"),
  features: labelFor("field", "features"),
  handle_type: labelFor("field", "handle_type"),
  cut_pitch: labelFor("field", "cut_pitch_mm"),
  web_width: labelFor("field", "web_width_mm"),
  finished_width: labelFor("field", "finished_width_mm"),
  length: labelFor("field", "length_mm"),
  width: labelFor("field", "width_mm"),
  thickness: labelFor("field", "thickness_um"),
  bottom_gusset: labelFor("field", "bottom_gusset_mm"),
  side_gusset: labelFor("field", "side_gusset_mm"),
  size_class: labelFor("field", "size_class"),
  colour: labelFor("field", "colour"),
  material_spec_product_ref: labelFor("field", "material_spec_product_ref"),
  selling_price: labelFor("field", "selling_price"),
  bom: labelFor("entity", "bom"),
  bom_quantity: labelFor("field", "quantity"),
  bom_unit: labelFor("field", "unit"),
  bom_empty: labelFor("field", "bom_empty"),
  bom_add_line: labelFor("action", "bom_add_line"),
  bom_remove_line: labelFor("action", "bom_remove_line"),
  bom_save: labelFor("action", "bom_save"),
  price_refused: labelFor("refusal", "price_refused"),
  print_tool_code: labelFor("field", "print_tool_code"),
  print_tool_location: labelFor("field", "print_tool_location"),
  create_print_tool: labelFor("action", "create_print_tool"),
} as const;
