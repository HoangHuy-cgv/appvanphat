import { labelFor } from "../../../labels/index.ts";
import { downloadCsv, type CsvColumn } from "./csv.ts";

export function ExportCsvButton<T>({
  testId,
  filename,
  columns,
  rows,
}: {
  testId: string;
  filename: string;
  columns: ReadonlyArray<CsvColumn<T>>;
  rows: readonly T[];
}) {
  return (
    <button
      type="button"
      className="button button--secondary"
      data-testid={testId}
      onClick={() => downloadCsv(filename, columns, rows)}
    >
      {labelFor("action", "export_csv")}
    </button>
  );
}
