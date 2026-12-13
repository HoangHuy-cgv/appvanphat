import { pendingNames } from "./schema.mjs";

export const PRECONDITIONS = [
  {
    file: "0030_sales_order_line_quantity_micros_positive.sql",
    sql: "select count(*) as n from sales_order_line where quantity_micros <= 0",
    requirement: "sales_order_line.quantity_micros <= 0 must be 0",
    missingTableIsZero: true,
  },
  {
    file: "0031_drop_sales_quantity_lock.sql",
    sql: "select count(*) as n from sales_quantity_lock",
    requirement: "sales_quantity_lock must hold 0 rows",
    missingTableIsZero: true,
  },
];

export const REPORTS = [
  {
    file: "0032_print_tool_four_locations.sql",
    id: "0032 at_customer",
    sql: "select code from print_tool where location = 'at_customer' order by code",
    kind: "codes",
    missingTableIsEmpty: true,
  },
  {
    file: "0033_payment_modes_credit.sql",
    id: "0033 silk_postpaid",
    sql: "select count(*) as n from partner where supplier_kind = 'silk' and payment_mode <> 'credit'",
    kind: "count",
    missingTableIsEmpty: true,
  },
  {
    file: "0037_product_silk_print_price.sql",
    id: "0037 tui_ngcs_unsized",
    sql: "select code from product where product_group = 'tui_ngcs' and (size_class is null or size_class not in ('small', 'medium', 'large')) order by code",
    kind: "codes",
    missingTableIsEmpty: true,
  },
  {
    file: "0038_drop_purchase_noted.sql",
    id: "0038 purchase_noted",
    sql: "select code from sales_order where purchase_noted = 1 order by code",
    kind: "codes",
    missingTableIsEmpty: true,
  },
];

function parseJson(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error("cf returned malformed JSON");
  }
}

function listOf(payload, label) {
  const list = Array.isArray(payload) ? payload : payload?.result;
  if (!Array.isArray(list))
    throw new Error(`cf ${label} returned an unexpected shape`);
  return list;
}

function queryRows(payload) {
  const list = listOf(payload, "d1 query");
  const result = list[0];
  if (
    !result ||
    typeof result !== "object" ||
    result.success !== true ||
    !Array.isArray(result.results)
  ) {
    throw new Error("cf d1 query returned a failed result");
  }
  return result.results;
}

export function parseDatabaseId(stdout, name) {
  const matches = listOf(parseJson(stdout), "d1 list").filter(
    (entry) => entry?.name === name,
  );
  if (matches.length === 0)
    throw new Error(`cf d1 list has no database named ${name}`);
  if (matches.length > 1)
    throw new Error(`cf d1 list has ${matches.length} databases named ${name}`);
  const uuid = matches[0]?.uuid;
  if (typeof uuid !== "string")
    throw new Error(`cf d1 list has no uuid for ${name}`);
  return uuid;
}

export function parseCount(stdout) {
  const row = queryRows(parseJson(stdout))[0];
  if (!row || typeof row !== "object" || Array.isArray(row))
    throw new Error("cf d1 query returned no row");
  const cells = Object.values(row);
  if (
    cells.length !== 1 ||
    typeof cells[0] !== "number" ||
    !Number.isFinite(cells[0])
  ) {
    throw new Error("cf d1 query did not return one numeric cell");
  }
  return cells[0];
}

export function parseNames(stdout) {
  return queryRows(parseJson(stdout)).map((row) => {
    if (!row || typeof row !== "object" || typeof row.name !== "string") {
      throw new Error("cf d1 query returned a row without a name");
    }
    return row.name;
  });
}

export function parseCodes(stdout) {
  return queryRows(parseJson(stdout)).map((row) => {
    if (!row || typeof row !== "object" || typeof row.code !== "string") {
      throw new Error("cf d1 query returned a row without a code");
    }
    return row.code;
  });
}

export function parseMigrationNames(stdout) {
  return listOf(parseJson(stdout), "d1 migrations list").map((entry) => {
    if (typeof entry === "string") return entry;
    if (entry && typeof entry === "object" && typeof entry.Name === "string")
      return entry.Name;
    throw new Error("cf d1 migrations list returned an entry without a name");
  });
}

export function formatReportLine(report, value) {
  if (report.kind === "codes") {
    const codes = value;
    if (codes.length === 0) return `report ${report.id}: 0`;
    return `report ${report.id}: ${codes.length} ${codes.join(",")}`;
  }
  return `report ${report.id}: ${value}`;
}

export function preconditionFor(file) {
  return PRECONDITIONS.find((entry) => entry.file === file);
}

export function reportsFor(file) {
  return REPORTS.filter((entry) => entry.file === file);
}

function leadingNumber(file) {
  const match = /^(\d+)/.exec(file);
  return match ? Number(match[1]) : null;
}

function newestApplied(applied) {
  let newest = null;
  for (const file of applied) {
    const number = leadingNumber(file);
    if (number === null) continue;
    if (newest === null || number > newest.number) newest = { number, file };
  }
  return newest;
}

function sameSet(left, right) {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  if (leftSet.size !== rightSet.size) return false;
  for (const value of leftSet) if (!rightSet.has(value)) return false;
  return true;
}

function listed(names) {
  return names.length === 0 ? "none" : names.join(",");
}

export function preflight({
  files,
  bookkeepingExists,
  applied,
  appTableCount,
  cliPending,
  preconditionResults,
}) {
  const pending = pendingNames(files, applied);
  const failures = [];

  if (!bookkeepingExists && appTableCount > 0) {
    failures.push(
      `d1_migrations is missing but the database has ${appTableCount} application tables, so 0000 would re-run`,
    );
  }

  const newest = newestApplied(applied);
  for (const file of pending) {
    const number = leadingNumber(file);
    if (number === null) failures.push(`${file} has no numeric prefix`);
    else if (newest !== null && number <= newest.number)
      failures.push(`${file} is not newer than ${newest.file}`);
  }

  if (cliPending !== null && !sameSet(cliPending, pending)) {
    failures.push(
      `cf d1 migrations list reports ${listed(cliPending)} but drizzle/ minus d1_migrations is ${listed(pending)}`,
    );
  }

  for (const file of pending) {
    const precondition = preconditionFor(file);
    if (!precondition) continue;
    const result = preconditionResults.find((entry) => entry.file === file);
    if (!result) failures.push(`${file}: precondition was not evaluated`);
    else if ("error" in result) failures.push(`${file}: ${result.error}`);
    else if (result.count !== 0)
      failures.push(
        `${file}: ${precondition.requirement}, found ${result.count}`,
      );
  }

  return { pending: [...pending].sort(), failures };
}
