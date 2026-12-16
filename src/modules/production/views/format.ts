import { labelFor, labelMap } from "../../../labels/index.ts";

export function unitText(unit: string): string {
  if (
    unit === "meter" ||
    unit === "kg" ||
    unit === "piece" ||
    unit === "roll"
  ) {
    return labelFor("unit", unit);
  }
  return unit;
}

export function formatQuantity(value: number, unit: string): string {
  const text = new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 6,
  }).format(value);
  return `${text} ${unitText(unit)}`;
}

export function errorText(code: string | null | undefined): string {
  if (code === "concurrent_edit") return labelFor("refusal", "concurrent_edit");
  const table: Readonly<Record<string, string>> = labelMap("error");
  if (code === null || code === undefined)
    return labelFor("refusal", "unknown_error");
  return table[code] ?? labelFor("refusal", "unknown_error");
}
