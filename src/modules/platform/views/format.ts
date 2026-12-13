const TABLE_MONEY = new Intl.NumberFormat("vi-VN");
const VI_MONEY = new Intl.NumberFormat("vi-VN");
const VI_INTEGER = new Intl.NumberFormat("vi-VN");
const VI_QUANTITY = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 6,
});

export function formatDong(amount: number): string {
  return `${VI_MONEY.format(amount)} đ`;
}

export function formatNumber(value: number): string {
  return VI_INTEGER.format(value);
}

export function formatQuantityNumber(value: number): string {
  return VI_QUANTITY.format(value);
}

export function formatTableMoney(
  amount: number | null | undefined,
): string | null {
  if (
    amount === null ||
    amount === undefined ||
    !Number.isFinite(amount) ||
    amount === 0
  ) {
    return null;
  }
  return TABLE_MONEY.format(amount);
}

export function formatGroupedInput(raw: string, allowDecimal: boolean): string {
  if (raw === "") return "";
  if (!allowDecimal) {
    const digits = raw.replace(/\D/g, "");
    if (digits === "") return "";
    return Number(digits).toLocaleString("vi-VN");
  }
  const hasTrailingDot = raw.endsWith(".");
  const [intPart = "", decPart] = raw.split(".");
  const cleanInt = intPart.replace(/\D/g, "");
  const formattedInt =
    cleanInt === "" ? "" : Number(cleanInt).toLocaleString("vi-VN");
  if (decPart !== undefined) {
    return `${formattedInt || "0"},${decPart.replace(/\D/g, "")}`;
  }
  return hasTrailingDot ? `${formattedInt || "0"},` : formattedInt;
}

export function parseGroupedInput(
  input: string,
  allowDecimal: boolean,
): string {
  if (input === "") return "";
  if (!allowDecimal) {
    return input.replace(/\D/g, "");
  }
  if (input.includes(",")) {
    const [intPart = "", ...rest] = input.split(",");
    const cleanInt = intPart.replace(/\D/g, "");
    const cleanDec = rest.join("").replace(/\D/g, "");
    return cleanDec === "" && input.endsWith(",")
      ? `${cleanInt}.`
      : `${cleanInt}.${cleanDec}`;
  }
  const dotParts = input.split(".");
  if (dotParts.length > 2) return input.replace(/\D/g, "");
  if (dotParts.length === 2) {
    const [intRaw = "", decRaw = ""] = dotParts as [string, string];
    const cleanInt = intRaw.replace(/\D/g, "");
    const cleanDec = decRaw.replace(/\D/g, "");
    if (decRaw === "" && input.endsWith(".")) return `${cleanInt}.`;
    if (cleanDec.length === 0) return input.replace(/\D/g, "");
    if (cleanDec.length === 1) return `${cleanInt}.${cleanDec}`;
    if (cleanDec.length === 2 && cleanDec !== "00")
      return `${cleanInt}.${cleanDec}`;
    return input.replace(/\D/g, "");
  }
  return input.replace(/\D/g, "");
}
