import { describe, expect, it } from "vitest";

import { escapeCsvCell, toCsv } from "../../src/modules/platform/public.ts";

describe("csv export", () => {
  it("starts the file with a UTF-8 BOM so Excel keeps Vietnamese diacritics", () => {
    const output = toCsv(
      [{ header: "Khách hàng", value: () => "Vạn Phát" }],
      [null],
    );
    expect(output.charCodeAt(0)).toBe(0xfeff);
    expect(output).toContain("Vạn Phát");
  });

  it("emits one header row plus one row per record with CRLF endings", () => {
    const output = toCsv(
      [
        { header: "a", value: (row: number) => row },
        { header: "b", value: (row: number) => row * 2 },
      ],
      [1, 2],
    );
    expect(output).toBe("\uFEFFa,b\r\n1,2\r\n2,4\r\n");
  });

  it("escapes commas, quotes, and newlines per RFC 4180", () => {
    expect(escapeCsvCell("a,b")).toBe('"a,b"');
    expect(escapeCsvCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCsvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCsvCell("plain")).toBe("plain");
    expect(escapeCsvCell(1500000)).toBe("1500000");
  });

  it("renders null and undefined as empty cells", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
  });

  it("neutralizes spreadsheet formula injection without dropping the text", () => {
    for (const payload of ["=cmd", "+cmd", "-cmd", "@cmd"]) {
      const cell = escapeCsvCell(payload);
      expect(cell.startsWith("'")).toBe(true);
      expect(cell).toContain(payload);
      expect(/^[=+\-@]/.test(cell)).toBe(false);
    }
  });
});

describe.each([
  ["Catalog", "Đối tác"],
  ["Quotations", "Khách hàng"],
])("%s CSV serialization", (_screen, header) => {
  const columns = [{ header, value: (value: string) => value }];

  it("writes only the BOM and header when the current filter matches no rows", () => {
    expect(toCsv(columns, [])).toBe(`\uFEFF${header}\r\n`);
  });

  it("preserves Vietnamese text, commas, quotes and multiline values together", () => {
    expect(toCsv(columns, ['Vạn Phát, "Giao gấp"\nCổng phụ'])).toBe(
      `\uFEFF${header}\r\n"Vạn Phát, ""Giao gấp""\nCổng phụ"\r\n`,
    );
  });

  it("neutralizes formula prefixes in the complete CSV output", () => {
    expect(toCsv(columns, ["=SUM(1,2)", "+1", "-1", "@A1"])).toBe(
      `\uFEFF${header}\r\n"'=SUM(1,2)"\r\n'+1\r\n'-1\r\n'@A1\r\n`,
    );
  });
});
