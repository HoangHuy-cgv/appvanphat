import {
  CUSTOM_OWNED_GROUPS,
  allowsDecimalQuantity,
  formatMicrosQuantity,
  type PrintType,
  type ProductGroup,
} from "../model/order.ts";
import {
  QUOTATION_PRODUCT_GROUPS,
  parseQuoteQuantityMicros,
  type QuotationView,
} from "../model/quotation.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  GROUP_LABEL,
  GROUP_UNIT,
  PRINT_TYPE_LABEL,
  QUOTATION_STATE_LABEL,
} from "./labels.ts";

export type QuotationTab = "pending_price" | "priced" | "history";

export const QUOTATION_TABS: readonly {
  id: QuotationTab;
  label: string;
  testId: string;
}[] = [
  {
    id: "pending_price",
    label: QUOTATION_STATE_LABEL.pending_price,
    testId: "quote-tab-pending",
  },
  {
    id: "priced",
    label: QUOTATION_STATE_LABEL.priced,
    testId: "quote-tab-priced",
  },
  { id: "history", label: "Lịch sử", testId: "quote-tab-history" },
];

export const QUOTATION_GROUPS: readonly ProductGroup[] =
  QUOTATION_PRODUCT_GROUPS;

export function isCustomQuoteGroup(group: ProductGroup): boolean {
  return CUSTOM_OWNED_GROUPS.includes(group);
}

export function needsBottomGusset(pouchStyle: string): boolean {
  return pouchStyle === "stand_up_pouch" || pouchStyle === "flat_bottom_pouch";
}

export function needsSideGusset(pouchStyle: string): boolean {
  return (
    pouchStyle === "side_gusset" ||
    pouchStyle === "flat_bottom_pouch" ||
    pouchStyle === "quad_seal"
  );
}

export const QUOTE_POUCH_STYLE_LABEL: Record<string, string> = {
  stand_up_pouch: labelFor("pouch_style", "stand_up_pouch"),
  three_side_seal: labelFor("pouch_style", "three_side_seal"),
  pillow_bag: labelFor("pouch_style", "pillow_bag"),
  side_gusset: labelFor("pouch_style", "side_gusset"),
  flat_bottom_pouch: labelFor("pouch_style", "flat_bottom_pouch"),
  quad_seal: labelFor("pouch_style", "quad_seal"),
  t_shirt_bag: labelFor("pouch_style", "t_shirt_bag"),
  die_cut_handle: labelFor("pouch_style", "die_cut_handle"),
  adhesive_tape_bag: labelFor("pouch_style", "adhesive_tape_bag"),
  flat_open_bag: labelFor("pouch_style", "flat_open_bag"),
};

const QUOTE_SEAL_TYPE_LABEL: Record<string, string> = {
  back_center: labelFor("seal_type", "back_center"),
  back_offset: labelFor("seal_type", "back_offset"),
  none: labelFor("seal_type", "none"),
};

export const QUOTE_CLOSURE_CHIP_LABEL: Record<string, string> = {
  open: labelFor("closure", "open"),
  zipper: labelFor("closure", "zipper"),
  spout_10: labelFor("spout", "spout_10_center"),
  spout_16: labelFor("spout", "spout_16_corner"),
};

const QUOTE_CLOSURE_LABEL: Record<string, string> = {
  open: labelFor("closure", "open"),
  zipper: labelFor("closure", "zipper"),
  zipper_slider: labelFor("closure", "zipper_slider"),
  adhesive_tape: labelFor("closure", "adhesive_tape"),
  spout: labelFor("closure", "spout"),
};

export const QUOTE_EXCEPTION_LABEL: Record<string, string> = {
  no_handle: labelFor("quote_exception", "no_handle"),
  side_handle: labelFor("quote_exception", "side_handle"),
  add_fit_handle: labelFor("quote_exception", "add_fit_handle"),
  punch_side_handle: labelFor("quote_exception", "punch_side_handle"),
  hang_hole: labelFor("quote_exception", "hang_hole"),
  add_tag: labelFor("quote_exception", "add_tag"),
  tear_notch: labelFor("quote_exception", "tear_notch"),
  one_way_valve: labelFor("quote_exception", "one_way_valve"),
  offset_back_seal: labelFor("quote_exception", "offset_back_seal"),
  tin_tie: labelFor("quote_exception", "tin_tie"),
  deep_side_gusset: labelFor("quote_exception", "deep_side_gusset"),
  standing_bottom_gusset: labelFor("quote_exception", "standing_bottom_gusset"),
  folded_header: labelFor("quote_exception", "folded_header"),
  vent_holes: labelFor("quote_exception", "vent_holes"),
  zipper_mouth: labelFor("quote_exception", "zipper_mouth"),
  tube_side_gusset: labelFor("quote_exception", "tube_side_gusset"),
};

const QUOTE_HANDLE_LABEL: Record<string, string> = {
  none: "Không quai",
  fit_handle: labelFor("handle_type", "fit_handle"),
};

const QUOTE_FEATURE_LABEL: Record<string, string> = {
  tear_notch: labelFor("feature", "tear_notch"),
  hang_hole: labelFor("feature", "hang_hole"),
  fold_over_header: labelFor("feature", "fold_over_header"),
  tag: "Tem",
};

export const LAMINATED_STRUCTURE_LAYERS = [
  { key: "print", label: "Màng in", color: "#3b82f6", options: ["PET", "OPP"] },
  {
    key: "barrier",
    label: "Màng cản",
    color: "#a855f7",
    options: ["AL", "MPET"],
  },
  { key: "reinforce", label: "Gia cường", color: "#f59e0b", options: ["PA"] },
  {
    key: "seal",
    label: "Hàn dán",
    color: "#10b981",
    options: ["PE Sữa", "PE Trong", "CPP", "MCPP"],
  },
] as const;

export const SINGLE_FILM_MATERIALS = ["HD", "PP", "PE", "OPP", "HDPE"] as const;

export const QUOTE_POUCH_OPTIONS_BY_GROUP: Record<
  ProductGroup,
  readonly string[]
> = {
  laminated_pouch: [
    "stand_up_pouch",
    "three_side_seal",
    "pillow_bag",
    "side_gusset",
    "flat_bottom_pouch",
    "quad_seal",
  ],
  single_film_pouch: [
    "t_shirt_bag",
    "die_cut_handle",
    "adhesive_tape_bag",
    "flat_open_bag",
  ],
  laminated_roll: [],
  tui_ngcs: [],
};

export const SINGLE_FILM_DEFAULT_CLOSURE: Record<string, string> = {
  t_shirt_bag: "open",
  die_cut_handle: "open",
  adhesive_tape_bag: "adhesive_tape",
  flat_open_bag: "open",
};

export function allowedClosuresForStyle(pouchStyle: string): readonly string[] {
  if (pouchStyle === "stand_up_pouch")
    return ["open", "zipper", "spout_10", "spout_16"];
  if (
    pouchStyle === "three_side_seal" ||
    pouchStyle === "pillow_bag" ||
    pouchStyle === "side_gusset" ||
    pouchStyle === "flat_bottom_pouch" ||
    pouchStyle === "quad_seal"
  ) {
    return ["open", "zipper"];
  }
  return [SINGLE_FILM_DEFAULT_CLOSURE[pouchStyle] ?? "open"];
}

export function defaultUiClosureForStyle(pouchStyle: string): string {
  if (pouchStyle === "stand_up_pouch") return "open";
  if (
    pouchStyle === "three_side_seal" ||
    pouchStyle === "pillow_bag" ||
    pouchStyle === "side_gusset" ||
    pouchStyle === "flat_bottom_pouch" ||
    pouchStyle === "quad_seal"
  ) {
    return "open";
  }
  return SINGLE_FILM_DEFAULT_CLOSURE[pouchStyle] ?? "open";
}

export function uiClosureOf(
  spec: Pick<QuoteSpecDraft, "closure" | "spoutMm">,
): string {
  if (spec.closure !== "spout") return spec.closure;
  return spec.spoutMm === "16" ? "spout_16" : "spout_10";
}

export type SpecDefaults = Pick<
  QuoteSpecDraft,
  "sealType" | "closure" | "spoutMm" | "handleType" | "features"
>;

export function defaultsForStyleClosure(
  group: ProductGroup,
  pouchStyle: string,
  uiClosure: string,
): SpecDefaults {
  if (group === "single_film_pouch") {
    return {
      sealType: "none",
      closure: SINGLE_FILM_DEFAULT_CLOSURE[pouchStyle] ?? "open",
      spoutMm: "",
      handleType: "none",
      features: [],
    };
  }
  if (pouchStyle === "stand_up_pouch" && uiClosure === "spout_16") {
    return {
      sealType: "none",
      closure: "spout",
      spoutMm: "16",
      handleType: "fit_handle",
      features: [],
    };
  }
  if (pouchStyle === "stand_up_pouch" && uiClosure === "spout_10") {
    return {
      sealType: "none",
      closure: "spout",
      spoutMm: "10",
      handleType: "none",
      features: [],
    };
  }
  if (pouchStyle === "side_gusset" || pouchStyle === "pillow_bag") {
    return {
      sealType: "back_center",
      closure: uiClosure,
      spoutMm: "",
      handleType: "none",
      features: [],
    };
  }
  return {
    sealType: "none",
    closure: uiClosure,
    spoutMm: "",
    handleType: "none",
    features: [],
  };
}

export type ExceptionChipPatch = Partial<QuoteSpecDraft> & {
  toggleFeature?: string;
};

export type ExceptionChip = {
  key: string;
  label: string;
  testId: string;
  note: string;
  on: ExceptionChipPatch;
  off: ExceptionChipPatch;
};

function chip(
  key: string,
  on: ExceptionChipPatch = {},
  off: ExceptionChipPatch = {},
): ExceptionChip {
  const label = QUOTE_EXCEPTION_LABEL[key] ?? key;
  return { key, label, testId: `quote-exception-${key}`, note: label, on, off };
}

export function exceptionChipsFor(
  group: ProductGroup,
  pouchStyle: string,
  uiClosure: string,
): ExceptionChip[] {
  if (group === "single_film_pouch") {
    if (pouchStyle === "t_shirt_bag") return [chip("deep_side_gusset")];
    if (pouchStyle === "die_cut_handle")
      return [chip("standing_bottom_gusset")];
    if (pouchStyle === "adhesive_tape_bag") {
      return [chip("folded_header"), chip("hang_hole"), chip("vent_holes")];
    }
    return [
      chip("zipper_mouth", { closure: "zipper" }, { closure: "open" }),
      chip("tube_side_gusset"),
    ];
  }
  if (pouchStyle === "stand_up_pouch" && uiClosure === "spout_16") {
    return [
      chip("no_handle", { handleType: "none" }, { handleType: "fit_handle" }),
      chip("side_handle"),
    ];
  }
  if (pouchStyle === "stand_up_pouch" && uiClosure === "spout_10") {
    return [
      chip(
        "add_fit_handle",
        { handleType: "fit_handle" },
        { handleType: "none" },
      ),
    ];
  }
  if (pouchStyle === "stand_up_pouch") {
    return [chip("punch_side_handle"), chip("hang_hole")];
  }
  if (pouchStyle === "three_side_seal") {
    return [
      chip("add_tag", { toggleFeature: "tag" }, { toggleFeature: "tag" }),
      chip("hang_hole"),
      chip("tear_notch"),
    ];
  }
  if (pouchStyle === "side_gusset") {
    return [
      chip("add_tag", { toggleFeature: "tag" }, { toggleFeature: "tag" }),
      chip("one_way_valve"),
      chip("offset_back_seal"),
    ];
  }
  if (pouchStyle === "quad_seal") return [chip("one_way_valve")];
  if (pouchStyle === "flat_bottom_pouch")
    return [chip("one_way_valve"), chip("tin_tie")];
  return [chip("offset_back_seal"), chip("hang_hole"), chip("tear_notch")];
}

export function parseLayerChips(
  materialSpec: string,
): Record<string, string | null> {
  const out: Record<string, string | null> = {
    print: null,
    barrier: null,
    reinforce: null,
    seal: null,
  };
  const parts = materialSpec
    .split(/[/+]/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  for (const part of parts) {
    for (const layer of LAMINATED_STRUCTURE_LAYERS) {
      const matched = layer.options.find((opt) => part === opt.toLowerCase());
      if (matched) out[layer.key] = matched;
    }
  }
  return out;
}

export function toggleLaminatedMaterial(
  current: string,
  layerKey: string,
  option: string,
): string {
  const selected = parseLayerChips(current);
  selected[layerKey] = selected[layerKey] === option ? null : option;
  return LAMINATED_STRUCTURE_LAYERS.map((layer) => selected[layer.key])
    .filter((entry): entry is string => Boolean(entry))
    .join(" / ");
}

function fold(text: string): string {
  return text.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

type QuotationRowView = {
  id: string;
  code: string;
  tab: QuotationTab;
  createdAt: string;
  customerName: string;
  groupLabel: string;
  printLabel: string;
  lineCountLabel: string;
  expiresAt: string | null;
  state: QuotationView["effectiveState"];
  stateLabel: string;
  searchText: string;
};

function placeQuotation(
  quote: Pick<QuotationView, "effectiveState">,
): QuotationTab {
  if (quote.effectiveState === "pending_price") return "pending_price";
  if (quote.effectiveState === "priced") return "priced";
  return "history";
}

export function projectQuotations(
  quotations: QuotationView[],
  query: string,
): QuotationRowView[] {
  const needle = fold(query);
  const rows: QuotationRowView[] = [];
  for (const quote of quotations) {
    const searchText = fold(
      [
        quote.code,
        quote.customer.code,
        quote.customer.name,
        quote.brand ?? "",
        quote.convertedOrderCode ?? "",
        ...quote.lines.map((line) => line.productName),
      ].join(" "),
    );
    if (needle !== "" && !searchText.includes(needle)) continue;
    rows.push({
      id: quote.id,
      code: quote.code,
      tab: placeQuotation(quote),
      createdAt: quote.createdAt,
      customerName: quote.customer.name,
      groupLabel: GROUP_LABEL[quote.productGroup],
      printLabel: PRINT_TYPE_LABEL[quote.printType],
      lineCountLabel:
        quote.lines.length === 1
          ? quote.lines[0]!.productName
          : `${quote.lines[0]?.productName ?? "—"} (+${quote.lines.length - 1})`,
      expiresAt: quote.expiresAt,
      state: quote.effectiveState,
      stateLabel: QUOTATION_STATE_LABEL[quote.effectiveState],
      searchText,
    });
  }
  return rows;
}

export function quoteQtyLabel(quantity: number, group: ProductGroup): string {
  return `${quantity.toLocaleString("vi-VN", { maximumFractionDigits: 6 })} ${GROUP_UNIT[group]}`;
}

export function formatQuoteMaterial(spec: Record<string, unknown>): string {
  const val =
    typeof spec.materialSpec === "string" ? spec.materialSpec.trim() : "";
  return val === "" ? "—" : val;
}

export function formatQuotePouchSummary(
  spec: Record<string, unknown>,
  group: ProductGroup,
): string {
  if (group === "laminated_roll")
    return labelFor("product_group", "laminated_roll");
  const parts: string[] = [];
  if (typeof spec.pouchStyle === "string" && spec.pouchStyle !== "") {
    parts.push(QUOTE_POUCH_STYLE_LABEL[spec.pouchStyle] ?? spec.pouchStyle);
  }
  if (
    typeof spec.sealType === "string" &&
    spec.sealType !== "" &&
    spec.sealType !== "none"
  ) {
    parts.push(QUOTE_SEAL_TYPE_LABEL[spec.sealType] ?? spec.sealType);
  }
  if (typeof spec.closure === "string" && spec.closure !== "") {
    if (spec.closure === "spout") {
      const mm: "spout_16_corner" | "spout_10_center" =
        spec.spoutMm === 16 || spec.spoutMm === "16"
          ? "spout_16_corner"
          : "spout_10_center";
      parts.push(labelFor("spout", mm));
    } else {
      parts.push(QUOTE_CLOSURE_LABEL[spec.closure] ?? spec.closure);
    }
  }
  if (
    typeof spec.handleType === "string" &&
    spec.handleType !== "" &&
    spec.handleType !== "none"
  ) {
    parts.push(QUOTE_HANDLE_LABEL[spec.handleType] ?? spec.handleType);
  }
  if (Array.isArray(spec.features) && spec.features.length > 0) {
    const featLabels = spec.features
      .filter((entry): entry is string => typeof entry === "string")
      .map((entry) => QUOTE_FEATURE_LABEL[entry] ?? entry);
    if (featLabels.length > 0) parts.push(...featLabels);
  }
  return parts.join(" · ") || "—";
}

export function formatQuoteSizeSummary(
  spec: Record<string, unknown>,
  group: ProductGroup,
): string {
  if (group === "laminated_roll") {
    const parts: string[] = [];
    if (spec.cutPitchMm) parts.push(`Bước cắt ${String(spec.cutPitchMm)} mm`);
    if (spec.webWidthMm && spec.finishedWidthMm) {
      const lanes = Math.floor(
        Number(spec.webWidthMm) / Number(spec.finishedWidthMm),
      );
      parts.push(
        `Khổ ${String(spec.webWidthMm)} / ${String(spec.finishedWidthMm)} mm (${lanes} làn)`,
      );
    }
    if (spec.thicknessMic) parts.push(`${String(spec.thicknessMic)} mic`);
    return parts.join(" · ") || "—";
  }
  const dims: string[] = [];
  if (spec.lengthMm && spec.widthMm) {
    let base = `${String(spec.lengthMm)} × ${String(spec.widthMm)}`;
    if (spec.bottomGussetMm) base += ` × đáy ${String(spec.bottomGussetMm)}`;
    if (spec.sideGussetMm) base += ` × hông ${String(spec.sideGussetMm)}`;
    dims.push(`${base} mm`);
  }
  if (spec.thicknessMic) dims.push(`(${String(spec.thicknessMic)} mic)`);
  return dims.join(" ") || "—";
}

/** Printed spec lines for a quotation line in v1 printSpecs order. */
export function quotationSpecLines(
  spec: Record<string, unknown>,
  group: ProductGroup,
): string[] {
  const out: string[] = [];
  const size = formatQuoteSizeSummary(spec, group);
  if (size !== "" && size !== "—") out.push(size);
  const material = formatQuoteMaterial(spec);
  if (material !== "" && material !== "—") out.push(`Chất liệu: ${material}`);
  const pouch = formatQuotePouchSummary(spec, group);
  if (pouch !== "" && pouch !== "—") out.push(`Kiểu dáng: ${pouch}`);
  return out;
}

export type QuoteSpecDraft = {
  strictSize: boolean;
  materialSpec: string;
  pouchStyle: string;
  sealType: string;
  closure: string;
  spoutMm: string;
  features: string[];
  handleType: string;
  lengthMm: string;
  widthMm: string;
  thicknessMic: string;
  bottomGussetMm: string;
  sideGussetMm: string;
  cutPitchMm: string;
  webWidthMm: string;
  finishedWidthMm: string;
};

export type QuoteDraftLine = QuoteSpecDraft & {
  key: string;
  productId: string | null;
  productName: string;
  quantity: string;
};

export type QuoteDraft = {
  quotationId: string | null;
  updatedAt: string | null;
  customerId: string;
  brand: string;
  productGroup: ProductGroup;
  printType: PrintType;
  hasCylinder: boolean;
  colorCount: string;
  designFileKey: string;
  note: string;
  primaryName: string;
  primaryQty: string;
  spec: QuoteSpecDraft;
  lines: QuoteDraftLine[];
};

export function defaultSpecForGroup(group: ProductGroup): QuoteSpecDraft {
  if (group === "single_film_pouch") {
    return {
      strictSize: false,
      materialSpec: "PE",
      pouchStyle: "t_shirt_bag",
      sealType: "none",
      closure: "open",
      spoutMm: "",
      features: [],
      handleType: "none",
      lengthMm: "300",
      widthMm: "200",
      thicknessMic: "60",
      bottomGussetMm: "40",
      sideGussetMm: "30",
      cutPitchMm: "250",
      webWidthMm: "700",
      finishedWidthMm: "350",
    };
  }
  return {
    strictSize: false,
    materialSpec: "PET / MPET / PE Sữa",
    pouchStyle: "stand_up_pouch",
    sealType: "none",
    closure: "open",
    spoutMm: "",
    features: [],
    handleType: "none",
    lengthMm: "220",
    widthMm: "150",
    thicknessMic: "80",
    bottomGussetMm: "40",
    sideGussetMm: "30",
    cutPitchMm: "250",
    webWidthMm: "700",
    finishedWidthMm: "350",
  };
}

export function defaultQtyFor(group: ProductGroup): string {
  return allowsDecimalQuantity(group) ? "50" : "1000";
}

export function emptyQuoteLine(group: ProductGroup): QuoteDraftLine {
  return {
    key: `ql-${Date.now()}-${Math.random()}`,
    productId: null,
    productName: "",
    quantity: defaultQtyFor(group),
    ...defaultSpecForGroup(group),
  };
}

export function emptyQuoteDraft(): QuoteDraft {
  return {
    quotationId: null,
    updatedAt: null,
    customerId: "",
    brand: "",
    productGroup: "laminated_pouch",
    printType: "rotogravure",
    hasCylinder: false,
    colorCount: "4",
    designFileKey: "",
    note: "",
    primaryName: "",
    primaryQty: "1000",
    spec: defaultSpecForGroup("laminated_pouch"),
    lines: [],
  };
}

function lineFromView(line: QuotationView["lines"][number]): QuoteDraftLine {
  return {
    key: line.id,
    strictSize: line.spec.strictSize === true,
    productId: line.productId,
    productName: line.productName,
    quantity: formatMicrosQuantity(line.quantityMicros),
    materialSpec:
      typeof line.spec.materialSpec === "string" ? line.spec.materialSpec : "",
    pouchStyle: String(line.spec.pouchStyle ?? "stand_up_pouch"),
    sealType: String(line.spec.sealType ?? "none"),
    closure: String(line.spec.closure ?? "open"),
    spoutMm:
      line.spec.spoutMm === 10 || line.spec.spoutMm === "10"
        ? "10"
        : line.spec.spoutMm === 16 || line.spec.spoutMm === "16"
          ? "16"
          : "",
    features: Array.isArray(line.spec.features)
      ? line.spec.features.map(String)
      : [],
    handleType: String(line.spec.handleType ?? "none"),
    lengthMm: line.spec.lengthMm ? String(line.spec.lengthMm) : "",
    widthMm: line.spec.widthMm ? String(line.spec.widthMm) : "",
    thicknessMic: line.spec.thicknessMic ? String(line.spec.thicknessMic) : "",
    bottomGussetMm: line.spec.bottomGussetMm
      ? String(line.spec.bottomGussetMm)
      : "",
    sideGussetMm: line.spec.sideGussetMm ? String(line.spec.sideGussetMm) : "",
    cutPitchMm: line.spec.cutPitchMm ? String(line.spec.cutPitchMm) : "",
    webWidthMm: line.spec.webWidthMm ? String(line.spec.webWidthMm) : "",
    finishedWidthMm: line.spec.finishedWidthMm
      ? String(line.spec.finishedWidthMm)
      : "",
  };
}

export function quoteDraftFromView(view: QuotationView): QuoteDraft {
  const mappedLines = view.lines.map(lineFromView);
  const first = mappedLines[0];
  return {
    quotationId: view.id,
    updatedAt: view.updatedAt,
    customerId: view.customer.id,
    brand: view.brand ?? "",
    productGroup: view.productGroup,
    printType: view.printType,
    hasCylinder: view.hasCylinder ?? false,
    colorCount: view.colorCount !== null ? String(view.colorCount) : "4",
    designFileKey: view.designFileKey ?? "",
    note: view.note ?? "",
    primaryName: mappedLines.length === 1 && first ? first.productName : "",
    primaryQty:
      mappedLines.length === 1 && first
        ? first.quantity
        : defaultQtyFor(view.productGroup),
    spec: first
      ? {
          strictSize: first.strictSize,
          materialSpec: first.materialSpec,
          pouchStyle: first.pouchStyle,
          sealType: first.sealType,
          closure: first.closure,
          spoutMm: first.spoutMm,
          features: first.features,
          handleType: first.handleType,
          lengthMm: first.lengthMm,
          widthMm: first.widthMm,
          thicknessMic: first.thicknessMic,
          bottomGussetMm: first.bottomGussetMm,
          sideGussetMm: first.sideGussetMm,
          cutPitchMm: first.cutPitchMm,
          webWidthMm: first.webWidthMm,
          finishedWidthMm: first.finishedWidthMm,
        }
      : defaultSpecForGroup(view.productGroup),
    lines:
      mappedLines.length > 1 || (first && first.productId !== null)
        ? mappedLines
        : [],
  };
}

function serializeSpecLine(
  productName: string,
  quantityRaw: string,
  spec: QuoteSpecDraft,
  draft: QuoteDraft,
  productId: string | null = null,
  strictSize = spec.strictSize,
): Record<string, unknown> {
  let qty: number;
  const rawClean = quantityRaw?.trim() ?? "";
  try {
    qty =
      parseQuoteQuantityMicros(
        rawClean || defaultQtyFor(draft.productGroup),
        draft.productGroup,
      ) / 1_000_000;
  } catch {
    qty =
      Number(rawClean) ||
      (allowsDecimalQuantity(draft.productGroup) ? 50 : 1000);
  }
  if (productId) {
    return { productId, quantity: qty, strictSize };
  }
  const finalName = productName.trim();
  if (draft.productGroup === "laminated_roll") {
    return {
      productName: finalName,
      quantity: qty,
      strictSize,
      materialSpec: spec.materialSpec.trim() || null,
      cutPitchMm: spec.cutPitchMm || null,
      webWidthMm: spec.webWidthMm || null,
      finishedWidthMm: spec.finishedWidthMm || null,
      thicknessMic: spec.thicknessMic || null,
    };
  }
  const needsBottom = needsBottomGusset(spec.pouchStyle);
  const needsSide = needsSideGusset(spec.pouchStyle);
  return {
    productName: finalName,
    quantity: qty,
    strictSize,
    materialSpec: spec.materialSpec.trim() || null,
    pouchStyle: spec.pouchStyle,
    sealType: spec.sealType,
    closure: spec.closure,
    spoutMm:
      spec.closure === "spout" && spec.spoutMm !== ""
        ? Number(spec.spoutMm)
        : null,
    features: spec.features,
    handleType: spec.handleType,
    lengthMm: spec.lengthMm || null,
    widthMm: spec.widthMm || null,
    thicknessMic: spec.thicknessMic || null,
    bottomGussetMm: needsBottom ? spec.bottomGussetMm || null : null,
    sideGussetMm: needsSide ? spec.sideGussetMm || null : null,
  };
}

export function buildQuotePayload(draft: QuoteDraft): string {
  const isCustom = isCustomQuoteGroup(draft.productGroup);
  const effectiveLines =
    draft.lines.length > 0
      ? draft.lines.map((line) =>
          serializeSpecLine(
            line.productName,
            line.quantity,
            isCustom ? draft.spec : line,
            draft,
            line.productId,
            line.strictSize,
          ),
        )
      : draft.primaryName.trim() !== ""
        ? [
            serializeSpecLine(
              draft.primaryName,
              draft.primaryQty,
              draft.spec,
              draft,
              null,
            ),
          ]
        : [];
  return JSON.stringify({
    customerId: draft.customerId,
    brand: draft.brand.trim() || null,
    productGroup: draft.productGroup,
    printType: draft.printType,
    hasCylinder: draft.printType === "rotogravure" ? draft.hasCylinder : null,
    colorCount:
      draft.printType === "rotogravure" && draft.colorCount.trim() !== ""
        ? Number(draft.colorCount)
        : null,
    designFileKey:
      draft.printType === "no_print"
        ? null
        : draft.designFileKey.trim() || null,
    note: draft.note.trim() || null,
    lines: effectiveLines,
  });
}
