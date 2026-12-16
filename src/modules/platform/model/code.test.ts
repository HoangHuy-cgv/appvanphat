import { describe, expect, it } from "vitest";

import {
  CodeError,
  DOCUMENT_LIMIT,
  DOCUMENT_PREFIXES,
  MASTER_LIMIT,
  MASTER_PREFIXES,
  assertCodeValue,
  formatCode,
  resolveSeries,
  yearMonthAt,
} from "./code.ts";

const master = (prefix: "SP" | "NV") =>
  resolveSeries({ kind: "master", prefix }, new Date());
const document = (prefix: "DH" | "PC", at: Date) =>
  resolveSeries({ kind: "document", prefix }, at);

describe("code series", () => {
  it("keeps the prefixes listed in glossary section 15", () => {
    expect(MASTER_PREFIXES).toEqual(["SP", "DT", "NV", "NVL"]);
    expect(DOCUMENT_PREFIXES).toEqual([
      "BG",
      "DH",
      "PO",
      "PN",
      "PX",
      "SX",
      "IN",
      "PT",
      "PC",
      "TR",
      "KK",
      "BM",
      "SL",
      "TC",
    ]);
  });

  it("refuses the retired CTI master prefix", () => {
    expect(() =>
      resolveSeries({ kind: "master", prefix: "CTI" as never }, new Date()),
    ).toThrow(CodeError);
  });

  it("formats a master code as the prefix and five digits", () => {
    expect(formatCode(master("SP"), 1)).toBe("SP-00001");
    expect(formatCode(master("NV"), 42)).toBe("NV-00042");
  });

  it("formats a document code as the prefix, the month, and three digits", () => {
    const series = document("DH", new Date("2026-11-15T03:00:00Z"));
    expect(series.key).toBe("DH-2611");
    expect(formatCode(series, 1)).toBe("DH-2611-001");
  });

  it("resets the document series on the month boundary in Vietnam", () => {
    const before = new Date("2026-11-30T16:59:59.999Z");
    const after = new Date("2026-11-30T17:00:00.000Z");
    expect(yearMonthAt(before)).toBe("2611");
    expect(yearMonthAt(after)).toBe("2612");
    expect(document("DH", before).key).toBe("DH-2611");
    expect(document("DH", after).key).toBe("DH-2612");
  });

  it("gives one master series that never carries a month", () => {
    const january = resolveSeries(
      { kind: "master", prefix: "SP" },
      new Date("2026-01-31T17:00:00Z"),
    );
    const december = resolveSeries(
      { kind: "master", prefix: "SP" },
      new Date("2026-12-31T17:00:00Z"),
    );
    expect(january.key).toBe("SP");
    expect(december.key).toBe("SP");
    expect(january.yearMonth).toBeNull();
    expect(MASTER_LIMIT).toBe(99_999);
    expect(DOCUMENT_LIMIT).toBe(999);
  });

  it("refuses a prefix that is not in the glossary", () => {
    expect(() =>
      resolveSeries({ kind: "document", prefix: "ZZ" as "DH" }, new Date()),
    ).toThrow(CodeError);
    expect(() =>
      resolveSeries({ kind: "master", prefix: "ABC" as "SP" }, new Date()),
    ).toThrow(CodeError);
  });

  it("refuses a number outside the series width", () => {
    expect(() => formatCode(master("SP"), 0)).toThrow(CodeError);
    expect(() => formatCode(master("SP"), 100_000)).toThrow(CodeError);
    expect(() => formatCode(document("DH", new Date()), 1_000)).toThrow(
      CodeError,
    );
    expect(() => formatCode(document("DH", new Date()), 2.5)).toThrow(
      CodeError,
    );
  });

  it("guards a reserved value with the same rule the formatter uses", () => {
    expect(assertCodeValue("NV", MASTER_LIMIT, 7)).toBe(7);
    expect(() => assertCodeValue("NV", MASTER_LIMIT, 0)).toThrow(
      "NV takes 1 to 99999, not 0",
    );
    expect(() => assertCodeValue("NV", MASTER_LIMIT, 100_000)).toThrow(
      CodeError,
    );
    expect(() => assertCodeValue("NV", MASTER_LIMIT, 2.5)).toThrow(CodeError);
  });

  it("never renders a document code with a missing month", () => {
    expect(
      formatCode(document("DH", new Date("2026-11-15T03:00:00Z")), 1),
    ).toBe("DH-2611-001");
  });
});
