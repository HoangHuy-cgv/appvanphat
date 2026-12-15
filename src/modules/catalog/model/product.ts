import type { BomLineRow } from "./bom.ts";
import { displayName } from "./name.ts";
import { isOneOf, isRecord } from "../../platform/model/record.ts";
import { optionalText } from "./text.ts";

export const PRODUCT_GROUPS = [
  "laminated_pouch",
  "laminated_roll",
  "single_film_pouch",
  "tui_ngcs",
] as const;
export type ProductGroup = (typeof PRODUCT_GROUPS)[number];

export const PRINT_TYPES = [
  "no_print",
  "silk_screen",
  "rotogravure",
  "offset",
] as const;
export type PrintType = (typeof PRINT_TYPES)[number];

export const POUCH_STYLES = [
  "stand_up_pouch",
  "three_side_seal",
  "side_gusset",
  "flat_bottom_pouch",
  "quad_seal",
  "pillow_bag",
  "t_shirt_bag",
  "die_cut_handle",
  "adhesive_tape_bag",
  "flat_open_bag",
] as const;
export type PouchStyle = (typeof POUCH_STYLES)[number];

export const SEAL_TYPES = ["back_center", "back_offset", "none"] as const;
export type SealType = (typeof SEAL_TYPES)[number];

export const CLOSURES = [
  "open",
  "zipper",
  "zipper_slider",
  "adhesive_tape",
  "spout",
] as const;
export type Closure = (typeof CLOSURES)[number];

export const FEATURES = [
  "tear_notch",
  "hang_hole",
  "fold_over_header",
  "tag",
] as const;
export type Feature = (typeof FEATURES)[number];

export const HANDLE_TYPES = ["none", "fit_handle"] as const;
export type HandleType = (typeof HANDLE_TYPES)[number];

export const SIZE_CLASSES = ["large", "medium", "small"] as const;
export type SizeClass = (typeof SIZE_CLASSES)[number];

export const COLOURS = [
  "red",
  "black",
  "yellow",
  "pink",
  "purple",
  "blue",
  "sea_blue",
  "white",
  "silver",
] as const;
export type Colour = (typeof COLOURS)[number];

export const ACCESSORY_STEPS = ["fit_spout", "fit_handle", "fit_tag"] as const;
export type AccessoryStep = (typeof ACCESSORY_STEPS)[number];

const BOTTOM_GUSSET_STYLES: readonly PouchStyle[] = [
  "stand_up_pouch",
  "flat_bottom_pouch",
];
const SIDE_GUSSET_STYLES: readonly PouchStyle[] = [
  "side_gusset",
  "flat_bottom_pouch",
  "quad_seal",
];

const LAMINATED_STYLES: readonly PouchStyle[] = [
  "stand_up_pouch",
  "three_side_seal",
  "side_gusset",
  "flat_bottom_pouch",
  "quad_seal",
  "pillow_bag",
];

const SINGLE_FILM_STYLES: readonly PouchStyle[] = [
  "t_shirt_bag",
  "die_cut_handle",
  "adhesive_tape_bag",
  "flat_open_bag",
];

const SEALED_STYLES: readonly PouchStyle[] = ["pillow_bag", "side_gusset"];

const STAND_UP_CLOSURES: readonly Closure[] = [
  "open",
  "zipper",
  "zipper_slider",
  "spout",
];

const LAMINATED_CLOSURES: readonly Closure[] = [
  "open",
  "zipper",
  "zipper_slider",
];

const SINGLE_FILM_CLOSURES: Partial<Record<PouchStyle, readonly Closure[]>> = {
  t_shirt_bag: ["open"],
  die_cut_handle: ["open"],
  adhesive_tape_bag: ["adhesive_tape"],
  flat_open_bag: ["open", "zipper"],
};

const SPOUT_SIZES_MM: readonly number[] = [10, 16];

export type ProductInput = {
  name: string;
  fullName: string | null;
  productGroup: ProductGroup;
  printType: PrintType;
  pouchStyle: PouchStyle | null;
  sealType: SealType | null;
  closure: Closure | null;
  spoutMm: number | null;
  features: Feature[];
  handleType: HandleType;
  cutPitchMm: number | null;
  webWidthMm: number | null;
  finishedWidthMm: number | null;
  lengthMm: number | null;
  widthMm: number | null;
  thicknessMic: number | null;
  bottomGussetMm: number | null;
  sideGussetMm: number | null;
  sizeClass: SizeClass | null;
  colour: Colour | null;
  materialSpec: string | null;
  sellingPrice: number | null;
  silkPrintPrice: number | null;
  customerId: string | null;
  pendingPlateFee: number;
};

export type ProductSpec = Omit<
  ProductInput,
  | "name"
  | "fullName"
  | "sellingPrice"
  | "silkPrintPrice"
  | "customerId"
  | "pendingPlateFee"
>;

export type ProductRow = ProductInput & {
  id: string;
  code: string;
  lanes: number | null;
  accessorySteps: AccessoryStep[];
  status: "active" | "inactive";
  bom: readonly BomLineRow[];
  updatedAt: string;
};

export type FieldChange = {
  field: string;
  before: string | null;
  after: string | null;
};

type ProductErrorCode =
  | "invalid_name"
  | "invalid_product_group"
  | "invalid_print_type"
  | "invalid_pouch_style"
  | "invalid_style_group"
  | "invalid_spout_size"
  | "pouch_style_required"
  | "laminated_roll_has_no_pouch_style"
  | "invalid_seal_type"
  | "invalid_closure"
  | "invalid_feature"
  | "invalid_handle_type"
  | "invalid_size_class"
  | "invalid_colour"
  | "invalid_dimension"
  | "invalid_width"
  | "invalid_cut_pitch"
  | "invalid_selling_price"
  | "invalid_silk_print_price"
  | "missing_dimension"
  | "bottom_gusset_required"
  | "side_gusset_required"
  | "tui_ngcs_needs_spout"
  | "tui_ngcs_needs_size_and_colour"
  | "tui_ngcs_style_fixed"
  | "tui_ngcs_print_fixed"
  | "tag_not_allowed"
  | "stock_fields_need_tui_ngcs"
  | "lanes_mismatch"
  | "invalid_lanes"
  | "duplicate_stock_product"
  | "invalid_customer_product"
  | "invalid_customer"
  | "invalid_material_spec"
  | "product_structure_immutable";

export class ProductError extends Error {
  readonly code: ProductErrorCode;

  constructor(code: ProductErrorCode, message: string) {
    super(message);
    this.name = "ProductError";
    this.code = code;
  }
}

export const NAME_LIMIT = 200;
const MATERIAL_SPEC_LIMIT = 200;

function foldSpecText(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function hasBrandInName(productName: string, brand: string): boolean {
  const target = foldSpecText(brand);
  if (target === "") return false;
  return foldSpecText(productName).includes(target);
}

export function physicalSpecsEqual(
  left: ProductSpec,
  right: ProductSpec,
): boolean {
  const leftFeatures = [...left.features].sort().join(",");
  const rightFeatures = [...right.features].sort().join(",");
  return (
    left.productGroup === right.productGroup &&
    left.printType === right.printType &&
    foldSpecText(left.materialSpec) === foldSpecText(right.materialSpec) &&
    left.pouchStyle === right.pouchStyle &&
    left.sealType === right.sealType &&
    left.closure === right.closure &&
    left.spoutMm === right.spoutMm &&
    left.handleType === right.handleType &&
    left.cutPitchMm === right.cutPitchMm &&
    left.webWidthMm === right.webWidthMm &&
    left.finishedWidthMm === right.finishedWidthMm &&
    left.lengthMm === right.lengthMm &&
    left.widthMm === right.widthMm &&
    left.thicknessMic === right.thicknessMic &&
    left.bottomGussetMm === right.bottomGussetMm &&
    left.sideGussetMm === right.sideGussetMm &&
    leftFeatures === rightFeatures
  );
}

function optionalInt(
  value: unknown,
  code: ProductErrorCode,
  label: string,
  min: number,
): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min) {
    throw new ProductError(
      code,
      `${label} is a whole number of at least ${min}`,
    );
  }
  return parsed;
}

function parseFeatures(value: unknown): Feature[] {
  if (value === null || value === undefined || value === "") return [];
  if (!Array.isArray(value)) {
    throw new ProductError(
      "invalid_feature",
      "features is a list of feature codes",
    );
  }
  const features: Feature[] = [];
  for (const entry of value) {
    if (!isOneOf(FEATURES, entry)) {
      throw new ProductError(
        "invalid_feature",
        `${String(entry)} is not a feature`,
      );
    }
    if (!features.includes(entry)) features.push(entry);
  }
  return features;
}

function parseStyle(
  record: Record<string, unknown>,
  group: ProductGroup,
): PouchStyle | null {
  const value = optionalText(record.pouchStyle);
  if (group === "laminated_roll") {
    if (value !== null) {
      throw new ProductError(
        "laminated_roll_has_no_pouch_style",
        "a laminated roll carries no pouch style",
      );
    }
    return null;
  }
  if (value === null) {
    throw new ProductError(
      "pouch_style_required",
      "a pouch needs a pouch style",
    );
  }
  if (!isOneOf(POUCH_STYLES, value)) {
    throw new ProductError(
      "invalid_pouch_style",
      `${value} is not a pouch style`,
    );
  }
  return value;
}

function requireDimensions(input: ProductInput): void {
  if (input.pouchStyle === null) return;
  if (
    input.lengthMm === null ||
    input.widthMm === null ||
    input.thicknessMic === null
  ) {
    throw new ProductError(
      "missing_dimension",
      "every pouch style needs length, width, and thickness",
    );
  }
  if (
    BOTTOM_GUSSET_STYLES.includes(input.pouchStyle) &&
    input.bottomGussetMm === null
  ) {
    throw new ProductError(
      "bottom_gusset_required",
      `${input.pouchStyle} needs a bottom gusset`,
    );
  }
  if (
    SIDE_GUSSET_STYLES.includes(input.pouchStyle) &&
    input.sideGussetMm === null
  ) {
    throw new ProductError(
      "side_gusset_required",
      `${input.pouchStyle} needs a side gusset`,
    );
  }
}

function assertGroupRules(input: ProductInput): void {
  if (input.pouchStyle !== null) {
    if (
      input.productGroup === "laminated_pouch" &&
      !LAMINATED_STYLES.includes(input.pouchStyle)
    ) {
      throw new ProductError(
        "invalid_style_group",
        `${input.pouchStyle} is not a laminated_pouch style`,
      );
    }
    if (
      input.productGroup === "single_film_pouch" &&
      !SINGLE_FILM_STYLES.includes(input.pouchStyle)
    ) {
      throw new ProductError(
        "invalid_style_group",
        `${input.pouchStyle} is not a single_film_pouch style`,
      );
    }
  }
  if (input.spoutMm !== null) {
    if (
      input.closure !== "spout" ||
      input.pouchStyle !== "stand_up_pouch" ||
      !SPOUT_SIZES_MM.includes(input.spoutMm)
    ) {
      throw new ProductError(
        "invalid_spout_size",
        "a spout size is 10 or 16 mm on a stand_up_pouch with a spout closure",
      );
    }
  }
  if (input.productGroup === "tui_ngcs") {
    if (input.pouchStyle !== "stand_up_pouch") {
      throw new ProductError(
        "tui_ngcs_style_fixed",
        "a tui_ngcs product is a stand_up_pouch",
      );
    }
    if (input.printType !== "silk_screen") {
      throw new ProductError(
        "tui_ngcs_print_fixed",
        "a tui_ngcs product is printed by silk screen",
      );
    }
    if (input.closure !== "spout") {
      throw new ProductError(
        "tui_ngcs_needs_spout",
        "a tui_ngcs product closes with a spout",
      );
    }
    if (input.sizeClass === null || input.colour === null) {
      throw new ProductError(
        "tui_ngcs_needs_size_and_colour",
        "a tui_ngcs product carries one size class and one colour",
      );
    }
    if (input.features.includes("tag")) {
      throw new ProductError(
        "tag_not_allowed",
        "a tui_ngcs product never carries a tag",
      );
    }
    return;
  }
  if (input.productGroup === "laminated_roll") {
    if (input.finishedWidthMm === null) {
      throw new ProductError(
        "missing_dimension",
        "a roll needs a finished width",
      );
    }
    if (input.closure !== null && input.closure !== "open") {
      throw new ProductError("invalid_closure", "a roll carries no closure");
    }
    if (input.sealType !== null && input.sealType !== "none") {
      throw new ProductError(
        "invalid_seal_type",
        "a roll carries no seal type",
      );
    }
    if (input.handleType === "fit_handle") {
      throw new ProductError("invalid_handle_type", "a roll carries no handle");
    }
    return;
  }
  const style = input.pouchStyle;
  if (style === null) return;
  if (
    input.productGroup === "laminated_pouch" &&
    input.sealType !== null &&
    input.sealType !== "none" &&
    !SEALED_STYLES.includes(style)
  ) {
    throw new ProductError(
      "invalid_seal_type",
      `${style} seals none; only a pillow_bag or a side_gusset seals back`,
    );
  }
  if (input.productGroup === "single_film_pouch") {
    const allowed = SINGLE_FILM_CLOSURES[style] ?? [];
    if (input.closure !== null && !allowed.includes(input.closure)) {
      throw new ProductError(
        "invalid_closure",
        `${style} closes ${allowed.length > 0 ? allowed.join(" or ") : "nothing"}`,
      );
    }
  } else if (input.productGroup === "laminated_pouch") {
    const allowed =
      style === "stand_up_pouch" ? STAND_UP_CLOSURES : LAMINATED_CLOSURES;
    if (input.closure !== null && !allowed.includes(input.closure)) {
      throw new ProductError(
        "invalid_closure",
        `${style} closes ${allowed.join(", ")}`,
      );
    }
  }
  if (input.closure === "spout" && style !== "stand_up_pouch") {
    throw new ProductError(
      "invalid_closure",
      "only a stand_up_pouch closes with a spout",
    );
  }
  if (input.handleType === "fit_handle" && style !== "stand_up_pouch") {
    throw new ProductError(
      "invalid_handle_type",
      "only a stand_up_pouch fits a handle",
    );
  }
  if (
    input.productGroup === "single_film_pouch" &&
    input.features.includes("tag")
  ) {
    throw new ProductError(
      "tag_not_allowed",
      "a single_film_pouch product never carries a tag",
    );
  }
  if (input.sizeClass !== null || input.colour !== null) {
    throw new ProductError(
      "stock_fields_need_tui_ngcs",
      "only a tui_ngcs product carries a size class and a colour",
    );
  }
  if (input.productGroup === "single_film_pouch" && input.customerId !== null) {
    throw new ProductError(
      "invalid_customer_product",
      "a single_film_pouch bulk product cannot belong to one customer",
    );
  }
}

export function lanesOf(
  input: Pick<ProductInput, "webWidthMm" | "finishedWidthMm">,
): number | null {
  if (input.webWidthMm === null || input.finishedWidthMm === null) return null;
  const floor = Math.floor(input.webWidthMm / input.finishedWidthMm);
  if (floor < 1) {
    throw new ProductError(
      "invalid_lanes",
      `${input.webWidthMm} / ${input.finishedWidthMm} is fewer than 1 lane`,
    );
  }
  return floor;
}

function assertLanes(raw: unknown, input: ProductInput): void {
  const derived = lanesOf(input);
  if (!isRecord(raw)) return;
  const typed = optionalInt(raw.lanes, "invalid_width", "lanes", 1);
  if (typed === null || derived === null) return;
  if (typed !== derived) {
    throw new ProductError(
      "lanes_mismatch",
      `lanes is ${derived}, not the typed ${typed}`,
    );
  }
}

export function parseProductInput(raw: unknown): ProductInput {
  if (!isRecord(raw)) {
    throw new ProductError("invalid_name", "a product is an object");
  }
  const record = raw;
  const rawFullName = optionalText(record.fullName);
  const fullName = rawFullName === null ? null : displayName(rawFullName);
  if (
    fullName === null ||
    fullName.length === 0 ||
    fullName.length > NAME_LIMIT
  ) {
    throw new ProductError(
      "invalid_name",
      `a product full name is 1 to ${NAME_LIMIT} characters`,
    );
  }
  if (
    record.name !== undefined &&
    record.name !== null &&
    typeof record.name !== "string"
  ) {
    throw new ProductError("invalid_name", "a product name is text");
  }
  const rawName = typeof record.name === "string" ? record.name.trim() : "";
  const name = displayName(rawName);
  if (name === "" || name.length > NAME_LIMIT) {
    throw new ProductError(
      "invalid_name",
      `a product name is 1 to ${NAME_LIMIT} characters`,
    );
  }
  if (!isOneOf(PRODUCT_GROUPS, record.productGroup)) {
    throw new ProductError(
      "invalid_product_group",
      `${String(record.productGroup)} is not a product group`,
    );
  }
  const productGroup = record.productGroup;
  if (!isOneOf(PRINT_TYPES, record.printType)) {
    throw new ProductError(
      "invalid_print_type",
      `${String(record.printType)} is not a print type`,
    );
  }
  const sealType = optionalText(record.sealType);
  if (sealType !== null && !isOneOf(SEAL_TYPES, sealType)) {
    throw new ProductError(
      "invalid_seal_type",
      `${sealType} is not a seal type`,
    );
  }
  const closure = optionalText(record.closure);
  if (closure !== null && !isOneOf(CLOSURES, closure)) {
    throw new ProductError("invalid_closure", `${closure} is not a closure`);
  }
  const sizeClass = optionalText(record.sizeClass);
  if (sizeClass !== null && !isOneOf(SIZE_CLASSES, sizeClass)) {
    throw new ProductError(
      "invalid_size_class",
      `${sizeClass} is not a size class`,
    );
  }
  const colour = optionalText(record.colour);
  if (colour !== null && !isOneOf(COLOURS, colour)) {
    throw new ProductError(
      "invalid_colour",
      `${colour} is not a catalogue colour`,
    );
  }
  const handleType = optionalText(record.handleType) ?? "none";
  if (!isOneOf(HANDLE_TYPES, handleType)) {
    throw new ProductError(
      "invalid_handle_type",
      `${handleType} is not a handle type`,
    );
  }
  const rawMaterial = optionalText(record.materialSpec);
  const materialSpec = rawMaterial === null ? null : displayName(rawMaterial);
  if (materialSpec !== null && materialSpec.length > MATERIAL_SPEC_LIMIT) {
    throw new ProductError(
      "invalid_material_spec",
      `material spec is at most ${MATERIAL_SPEC_LIMIT} characters`,
    );
  }

  const input: ProductInput = {
    name,
    fullName,
    productGroup,
    printType: record.printType,
    pouchStyle: parseStyle(record, productGroup),
    sealType,
    closure,
    spoutMm: optionalInt(record.spoutMm, "invalid_spout_size", "spout size", 1),
    features: parseFeatures(record.features),
    handleType,
    cutPitchMm: optionalInt(
      record.cutPitchMm,
      "invalid_cut_pitch",
      "cut pitch",
      1,
    ),
    webWidthMm: optionalInt(record.webWidthMm, "invalid_width", "web width", 1),
    finishedWidthMm: optionalInt(
      record.finishedWidthMm,
      "invalid_width",
      "finished width",
      1,
    ),
    lengthMm: optionalInt(record.lengthMm, "invalid_dimension", "length", 1),
    widthMm: optionalInt(record.widthMm, "invalid_dimension", "width", 1),
    thicknessMic: optionalInt(
      record.thicknessMic,
      "invalid_dimension",
      "thickness",
      1,
    ),
    bottomGussetMm: optionalInt(
      record.bottomGussetMm,
      "invalid_dimension",
      "bottom gusset",
      1,
    ),
    sideGussetMm: optionalInt(
      record.sideGussetMm,
      "invalid_dimension",
      "side gusset",
      1,
    ),
    sizeClass,
    colour,
    materialSpec,
    sellingPrice: optionalInt(
      record.sellingPrice,
      "invalid_selling_price",
      "selling price",
      1,
    ),
    silkPrintPrice: optionalInt(
      record.silkPrintPrice,
      "invalid_silk_print_price",
      "silk print price",
      0,
    ),
    customerId: optionalText(record.customerId),
    pendingPlateFee:
      optionalInt(
        record.pendingPlateFee,
        "invalid_selling_price",
        "pending plate fee",
        0,
      ) ?? 0,
  };

  if (input.silkPrintPrice !== null && input.productGroup !== "tui_ngcs") {
    throw new ProductError(
      "invalid_silk_print_price",
      "only a tui_ngcs stock product carries a silk print price",
    );
  }
  if (input.productGroup === "tui_ngcs" && input.customerId !== null) {
    throw new ProductError(
      "invalid_customer_product",
      "a tui_ngcs stock product cannot belong to one customer",
    );
  }
  requireDimensions(input);
  assertGroupRules(input);
  assertLanes(record, input);
  return input;
}

export function accessorySteps(
  input: Pick<ProductInput, "closure" | "handleType" | "features">,
): AccessoryStep[] {
  const steps: AccessoryStep[] = [];
  if (input.closure === "spout") steps.push("fit_spout");
  if (input.handleType === "fit_handle") steps.push("fit_handle");
  if (input.features.includes("tag")) steps.push("fit_tag");
  return steps;
}

function textOf(value: string | number | null): string | null {
  return value === null ? null : String(value);
}

export function productChanges(
  before: ProductInput,
  after: ProductInput,
): FieldChange[] {
  const changes: FieldChange[] = [];
  const push = (
    field: string,
    from: string | number | null,
    to: string | number | null,
  ) => {
    const left = textOf(from);
    const right = textOf(to);
    if (left !== right) changes.push({ field, before: left, after: right });
  };
  push("name", before.name, after.name);
  push("full_name", before.fullName, after.fullName);
  push("product_group", before.productGroup, after.productGroup);
  push("print_type", before.printType, after.printType);
  push("pouch_style", before.pouchStyle, after.pouchStyle);
  push("seal_type", before.sealType, after.sealType);
  push("closure", before.closure, after.closure);
  push("spout_mm", before.spoutMm, after.spoutMm);
  push("features", before.features.join(","), after.features.join(","));
  push("handle_type", before.handleType, after.handleType);
  push("cut_pitch_mm", before.cutPitchMm, after.cutPitchMm);
  push("web_width_mm", before.webWidthMm, after.webWidthMm);
  push("finished_width_mm", before.finishedWidthMm, after.finishedWidthMm);
  push("length_mm", before.lengthMm, after.lengthMm);
  push("width_mm", before.widthMm, after.widthMm);
  push("thickness_mic", before.thicknessMic, after.thicknessMic);
  push("bottom_gusset_mm", before.bottomGussetMm, after.bottomGussetMm);
  push("side_gusset_mm", before.sideGussetMm, after.sideGussetMm);
  push("size_class", before.sizeClass, after.sizeClass);
  push("colour", before.colour, after.colour);
  push("material_spec", before.materialSpec, after.materialSpec);
  push("selling_price", before.sellingPrice, after.sellingPrice);
  push("silk_print_price", before.silkPrintPrice, after.silkPrintPrice);
  push("customer_id", before.customerId, after.customerId);
  push("pending_plate_fee", before.pendingPlateFee, after.pendingPlateFee);
  return changes;
}

function featuresKey(features: readonly Feature[]): string {
  return [...features].sort().join(",");
}

export function productStructureChanges(
  before: ProductInput,
  after: ProductInput,
): FieldChange[] {
  const changes: FieldChange[] = [];
  const push = (field: string, from: string | null, to: string | null) => {
    if (from !== to) changes.push({ field, before: from, after: to });
  };
  push("product_group", before.productGroup, after.productGroup);
  push("print_type", before.printType, after.printType);
  push("pouch_style", before.pouchStyle, after.pouchStyle);
  push("seal_type", before.sealType, after.sealType);
  push("closure", before.closure, after.closure);
  push(
    "spout_mm",
    before.spoutMm === null ? null : String(before.spoutMm),
    after.spoutMm === null ? null : String(after.spoutMm),
  );
  push("handle_type", before.handleType, after.handleType);
  push("features", featuresKey(before.features), featuresKey(after.features));
  push("customer_id", before.customerId, after.customerId);
  return changes;
}

export function assertProductStructureImmutable(
  before: ProductInput,
  after: ProductInput,
): void {
  if (productStructureChanges(before, after).length > 0) {
    throw new ProductError(
      "product_structure_immutable",
      "product structure cannot change on an existing product",
    );
  }
}

const PRICE_FIELDS: ReadonlySet<string> = new Set([
  "selling_price",
  "silk_print_price",
]);

type ProductActions = { spec: boolean; price: boolean };

type ProductSavePlan = {
  changes: FieldChange[];
  specRefused: boolean;
  priceRefused: boolean;
};

export function productSavePlan(
  before: ProductInput,
  after: ProductInput,
  actions: ProductActions,
): ProductSavePlan {
  const changes = productChanges(before, after);
  const specChanges = changes.filter(
    (change) => !PRICE_FIELDS.has(change.field),
  );
  const priceChanged = changes.some((change) => PRICE_FIELDS.has(change.field));
  if (priceChanged && !actions.price) {
    return { changes: [], specRefused: false, priceRefused: true };
  }
  if (specChanges.length > 0 && !actions.spec) {
    return { changes: [], specRefused: true, priceRefused: false };
  }
  return { changes, specRefused: false, priceRefused: false };
}

export function isDuplicateStockProduct(
  rows: readonly {
    id: string;
    productGroup: ProductGroup;
    sizeClass: SizeClass | null;
    colour: Colour | null;
  }[],
  input: Pick<ProductInput, "productGroup" | "sizeClass" | "colour">,
  exceptId: string | null = null,
): boolean {
  if (input.productGroup !== "tui_ngcs") return false;
  return rows.some(
    (row) =>
      row.id !== exceptId &&
      row.productGroup === input.productGroup &&
      row.sizeClass === input.sizeClass &&
      row.colour === input.colour,
  );
}
