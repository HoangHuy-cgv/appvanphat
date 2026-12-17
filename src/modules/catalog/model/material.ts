import { displayName } from "./name.ts";
import { isOneOf, isRecord } from "../../platform/model/record.ts";

export const MATERIAL_GROUPS = [
  "film",
  "chemical",
  "accessory",
  "packaging",
  "scrap",
] as const;

export type MaterialGroup = (typeof MATERIAL_GROUPS)[number];

export const MATERIAL_UNITS = ["meter", "kg", "piece", "roll"] as const;

export type MaterialUnit = (typeof MATERIAL_UNITS)[number];

const CHEMICAL_KINDS = [
  "adhesive",
  "hardener",
  "solvent",
  "resin",
  "additive",
] as const;
const ACCESSORY_KINDS = [
  "spout",
  "zipper",
  "fit_handle",
  "tape",
  "valve",
  "label",
] as const;
const PACKAGING_KINDS = ["carton", "core", "pp_sack", "carton_tape"] as const;
const SCRAP_KINDS = ["laminated_film", "mono_film", "blown_plastic"] as const;
export const PLY_VALUES = [3, 5] as const;

export type MaterialInput = {
  name: string;
  fullName?: string | null;
  group: MaterialGroup;
  spec?: string | null;
  unit?: MaterialUnit | null;
  widthMm?: number | null;
  thicknessMic?: number | null;
  isOffcut?: boolean;
  kind?: string | null;
  packKg?: number | null;
  mixNote?: string | null;
  sizeMm?: number | null;
  colour?: string | null;
  lengthMm?: number | null;
  heightMm?: number | null;
  ply?: number | null;
};

export type MaterialRow = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  group: MaterialGroup;
  spec: string | null;
  unit: MaterialUnit | null;
  widthMm: number | null;
  thicknessMic: number | null;
  isOffcut: boolean;
  kind: string | null;
  packKg: number | null;
  mixNote: string | null;
  sizeMm: number | null;
  colour: string | null;
  lengthMm: number | null;
  heightMm: number | null;
  ply: number | null;
  updatedAt: string;
};

export type FieldChange = {
  field: string;
  before: string | null;
  after: string | null;
};

type MaterialErrorCode =
  | "invalid_name"
  | "invalid_material_group"
  | "invalid_material_spec"
  | "invalid_material_unit"
  | "invalid_material_attr";

export class MaterialError extends Error {
  readonly code: MaterialErrorCode;

  constructor(code: MaterialErrorCode, message: string) {
    super(message);
    this.name = "MaterialError";
    this.code = code;
  }
}

export const NAME_LIMIT = 200;
export const SPEC_LIMIT = 200;

export const MATERIAL_ATTRIBUTE_KEYS = [
  "widthMm",
  "thicknessMic",
  "kind",
  "packKg",
  "mixNote",
  "sizeMm",
  "colour",
  "lengthMm",
  "heightMm",
  "ply",
] as const;

type StructuredKey = (typeof MATERIAL_ATTRIBUTE_KEYS)[number];

const GROUP_ATTRS: Record<MaterialGroup, readonly StructuredKey[]> = {
  film: ["widthMm", "thicknessMic"],
  chemical: ["kind", "packKg", "mixNote"],
  accessory: ["kind", "sizeMm", "colour"],
  packaging: ["kind", "lengthMm", "widthMm", "heightMm", "ply"],
  scrap: ["kind"],
};

const GROUP_KINDS: Record<MaterialGroup, readonly string[] | null> = {
  film: null,
  chemical: CHEMICAL_KINDS,
  accessory: ACCESSORY_KINDS,
  packaging: PACKAGING_KINDS,
  scrap: SCRAP_KINDS,
};

function isGroup(value: string): value is MaterialGroup {
  return isOneOf(MATERIAL_GROUPS, value);
}

function isUnit(value: string): value is MaterialUnit {
  return isOneOf(MATERIAL_UNITS, value);
}

function attrError(message: string): never {
  throw new MaterialError("invalid_material_attr", message);
}

function parseGroup(value: unknown): MaterialGroup {
  if (typeof value !== "string" || value.trim() === "") {
    throw new MaterialError(
      "invalid_material_group",
      "a material group is required and is one of the five codes",
    );
  }
  const group = value.trim();
  if (!isGroup(group)) {
    throw new MaterialError(
      "invalid_material_group",
      "a material group is one of the five codes",
    );
  }
  return group;
}

function parseSpec(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new MaterialError("invalid_material_spec", "a material spec is text");
  }
  const spec = displayName(value);
  if (spec === "") return null;
  if (spec.length > SPEC_LIMIT) {
    throw new MaterialError(
      "invalid_material_spec",
      `a material spec is at most ${SPEC_LIMIT} characters`,
    );
  }
  return spec;
}

function parseUnit(value: unknown): MaterialUnit | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const unit = value.trim();
  if (!isUnit(unit)) {
    throw new MaterialError(
      "invalid_material_unit",
      "a material unit is one of the four codes",
    );
  }
  return unit;
}

function parseFullName(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    attrError("a material full name is text or empty");
  }
  const trimmed = displayName(value);
  if (trimmed === "") return null;
  if (trimmed.length > NAME_LIMIT) {
    attrError(`a material full name is at most ${NAME_LIMIT} characters`);
  }
  return trimmed;
}

function parseOptionalText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    attrError("a material attribute note is text or empty");
  }
  const trimmed = displayName(value);
  if (trimmed === "") return null;
  if (trimmed.length > SPEC_LIMIT) {
    attrError(`a material attribute note is at most ${SPEC_LIMIT} characters`);
  }
  return trimmed;
}

function parsePositiveInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    attrError("a material dimension is a positive whole number or empty");
  }
  return parsed;
}

function parsePly(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || !isOneOf(PLY_VALUES, parsed)) {
    attrError("ply is 3, 5, or empty");
  }
  return parsed;
}

function parseKind(value: unknown, allowed: readonly string[]): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.trim() === "") return null;
  const kind = value.trim();
  if (!allowed.includes(kind)) {
    attrError(`${kind} is not a kind for this material group`);
  }
  return kind;
}

function structuredValue(input: MaterialInput, key: StructuredKey): unknown {
  if (key === "widthMm") return input.widthMm ?? null;
  if (key === "thicknessMic") return input.thicknessMic ?? null;
  if (key === "kind") return input.kind ?? null;
  if (key === "packKg") return input.packKg ?? null;
  if (key === "mixNote") return input.mixNote ?? null;
  if (key === "sizeMm") return input.sizeMm ?? null;
  if (key === "colour") return input.colour ?? null;
  if (key === "lengthMm") return input.lengthMm ?? null;
  if (key === "heightMm") return input.heightMm ?? null;
  return input.ply ?? null;
}

function assertGroupAttrs(group: MaterialGroup, input: MaterialInput): void {
  const setKeys = MATERIAL_ATTRIBUTE_KEYS.filter(
    (key) => structuredValue(input, key) !== null,
  );
  const allowed = new Set(GROUP_ATTRS[group]);
  for (const key of setKeys) {
    if (!allowed.has(key)) {
      attrError(`${key} does not belong to material group ${group}`);
    }
  }
  const kinds = GROUP_KINDS[group];
  if (
    kinds !== null &&
    input.kind !== undefined &&
    input.kind !== null &&
    !kinds.includes(input.kind)
  ) {
    attrError(`${input.kind} is not a kind for material group ${group}`);
  }
}

function parseField(
  record: Record<string, unknown>,
  key: string,
  parse: (value: unknown) => unknown,
): { key: string; value: unknown } | null {
  if (!(key in record)) return null;
  return { key, value: parse(record[key]) };
}

export function parseMaterialInput(raw: unknown): MaterialInput {
  if (!isRecord(raw)) {
    throw new MaterialError("invalid_name", "a material is an object");
  }
  const record = raw;
  const fullName = parseFullName(record.fullName);
  if (fullName === null) {
    throw new MaterialError(
      "invalid_name",
      `a material full name is 1 to ${NAME_LIMIT} characters`,
    );
  }
  const name = typeof record.name === "string" ? displayName(record.name) : "";
  if (name === "" || name.length > NAME_LIMIT) {
    throw new MaterialError(
      "invalid_name",
      `a material name is 1 to ${NAME_LIMIT} characters`,
    );
  }

  const group =
    "group" in record ? parseGroup(record.group) : parseGroup(undefined);
  const parsed: MaterialInput = { name, fullName, group };
  const extra: Record<string, unknown> = parsed;

  const optional = [
    parseField(record, "spec", parseSpec),
    parseField(record, "unit", parseUnit),
    parseField(record, "widthMm", parsePositiveInt),
    parseField(record, "thicknessMic", parsePositiveInt),
    parseField(record, "packKg", parsePositiveInt),
    parseField(record, "sizeMm", parsePositiveInt),
    parseField(record, "lengthMm", parsePositiveInt),
    parseField(record, "heightMm", parsePositiveInt),
    parseField(record, "mixNote", parseOptionalText),
    parseField(record, "colour", parseOptionalText),
    parseField(record, "ply", parsePly),
  ];
  for (const entry of optional) {
    if (entry) extra[entry.key] = entry.value;
  }
  if ("kind" in record) {
    parsed.kind = parseKind(record.kind, GROUP_KINDS[group] ?? []);
  }
  if ("isOffcut" in record) {
    if (typeof record.isOffcut !== "boolean") {
      attrError("isOffcut must be a boolean");
    }
    if (record.isOffcut && group !== "film") {
      attrError(`isOffcut does not belong to material group ${group}`);
    }
    parsed.isOffcut = record.isOffcut;
  }

  assertGroupAttrs(group, parsed);
  return parsed;
}

function logValue(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return String(value);
  return value;
}

export function materialChanges(
  before: MaterialInput,
  after: MaterialInput,
): FieldChange[] {
  const changes: FieldChange[] = [];
  const pairs: [string, string | number | null, string | number | null][] = [
    ["name", before.name, after.name],
    ["full_name", before.fullName ?? null, after.fullName ?? null],
    ["group", before.group, after.group],
    ["spec", before.spec ?? null, after.spec ?? null],
    ["unit", before.unit ?? null, after.unit ?? null],
    ["width_mm", before.widthMm ?? null, after.widthMm ?? null],
    ["thickness_mic", before.thicknessMic ?? null, after.thicknessMic ?? null],
    ["is_offcut", before.isOffcut ? "1" : "0", after.isOffcut ? "1" : "0"],
    ["kind", before.kind ?? null, after.kind ?? null],
    ["pack_kg", before.packKg ?? null, after.packKg ?? null],
    ["mix_note", before.mixNote ?? null, after.mixNote ?? null],
    ["size_mm", before.sizeMm ?? null, after.sizeMm ?? null],
    ["colour", before.colour ?? null, after.colour ?? null],
    ["length_mm", before.lengthMm ?? null, after.lengthMm ?? null],
    ["height_mm", before.heightMm ?? null, after.heightMm ?? null],
    ["ply", before.ply ?? null, after.ply ?? null],
  ];
  for (const [field, left, right] of pairs) {
    if (left !== right) {
      changes.push({
        field,
        before: logValue(left),
        after: logValue(right),
      });
    }
  }
  return changes;
}
