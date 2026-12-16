export type CsvValue = string | number | null | undefined;

export type CsvColumn<T> = {
  header: string;
  value: (row: T) => CsvValue;
};

const BOM = "\uFEFF";

function neutralizeFormula(text: string): string {
  if (/^[=+\-@\t\r]/.test(text)) return `'${text}`;
  return text;
}

export function escapeCsvCell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  const text = neutralizeFormula(String(value));
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv<T>(
  columns: ReadonlyArray<CsvColumn<T>>,
  rows: readonly T[],
): string {
  const head = columns.map((column) => escapeCsvCell(column.header)).join(",");
  const body = rows.map((row) =>
    columns.map((column) => escapeCsvCell(column.value(row))).join(","),
  );
  return `${BOM}${[head, ...body].join("\r\n")}\r\n`;
}

export function downloadCsv<T>(
  filename: string,
  columns: ReadonlyArray<CsvColumn<T>>,
  rows: readonly T[],
): void {
  const blob = new Blob([toCsv(columns, rows)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
