function fold(text) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function uniqueNumber(values) {
  const found = [...new Set(values.filter((value) => Number.isFinite(value)))];
  return found.length === 1 ? found[0] : null;
}

function collectWidths(text) {
  const widths = [];
  for (const match of text.matchAll(/\bk\s*(\d{2,4})\b/g)) {
    widths.push(Number(match[1]));
  }
  for (const match of text.matchAll(/\bkho\s*(\d{2,4})\b/g)) {
    widths.push(Number(match[1]));
  }
  for (const match of text.matchAll(/(\d{2,4})\s*mm\b/g)) {
    widths.push(Number(match[1]));
  }
  return widths;
}

function collectThicknesses(text) {
  const thicknesses = [];
  for (const match of text.matchAll(/(\d{1,4})\s*mic(?:ron)?s?\b/g)) {
    thicknesses.push(Number(match[1]));
  }
  for (const match of text.matchAll(/(\d{1,4})\s*(?:um|µm)\b/g)) {
    thicknesses.push(Number(match[1]));
  }
  return thicknesses;
}

export function parseMaterialSpec(spec) {
  if (typeof spec !== "string") return {};
  const text = fold(spec.trim());
  if (text === "") return {};
  const parsed = {};
  const width = uniqueNumber(collectWidths(text));
  const thickness = uniqueNumber(collectThicknesses(text));
  if (width !== null) parsed.widthMm = width;
  if (thickness !== null) parsed.thicknessMic = thickness;
  return parsed;
}

function groupTargets(group) {
  if (group === "film") return ["widthMm", "thicknessMic"];
  return [];
}

function toSnake(field) {
  if (field === "widthMm") return "width_mm";
  if (field === "thicknessMic") return "thickness_mic";
  return field;
}

function rowNeedsParse(row) {
  const spec =
    typeof row.material_spec === "string" ? row.material_spec.trim() : "";
  if (spec === "") return false;
  const targets = groupTargets(row.material_group);
  if (targets.length === 0) return false;
  return targets.every((field) => row[toSnake(field)] == null);
}

function escapeSql(value) {
  return String(value).replaceAll("'", "''");
}

export function planMaterialSpecBackfill(rows) {
  let scanned = 0;
  let full = 0;
  let partial = 0;
  let unparsed = 0;
  const updates = [];
  for (const row of rows) {
    if (!rowNeedsParse(row)) continue;
    scanned += 1;
    const parsed = parseMaterialSpec(row.material_spec);
    const targets = groupTargets(row.material_group);
    const filled = targets.filter((field) => parsed[field] !== undefined);
    if (filled.length === 0) {
      unparsed += 1;
      continue;
    }
    if (filled.length === targets.length) full += 1;
    else partial += 1;
    const sets = filled.map(
      (field) => `${toSnake(field)} = ${Number(parsed[field])}`,
    );
    updates.push(
      `update material set ${sets.join(", ")} where id = '${escapeSql(row.id)}'`,
    );
  }
  return {
    updates,
    scanned,
    full,
    partial,
    unparsed,
    summary: `backfill material_spec: scanned ${scanned}, full ${full}, partial ${partial}, unparsed ${unparsed}`,
  };
}
