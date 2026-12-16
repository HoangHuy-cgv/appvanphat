import { describe, expect, it } from "vitest";

import {
  displayName,
  isNameKeyConflict,
  isThanhTung,
  legalName,
  nameKey,
} from "./name.ts";

describe("name fields", () => {
  it("keeps the typed case and collapses spacing", () => {
    expect(displayName("  Công ty   An Phát ")).toBe("Công ty An Phát");
    expect(displayName("PET  K560   12mic")).toBe("PET K560 12mic");
  });

  it("folds a name to one key whatever its case and spacing", () => {
    expect(nameKey("Công ty An Phát")).toBe("công ty an phát");
    expect(nameKey("  CÔNG TY   AN PHÁT ")).toBe("công ty an phát");
    expect(nameKey("NGCS Đỏ Lớn")).toBe("ngcs đỏ lớn");
  });

  it("recognizes the sole silk shop whatever the case, accents or suffix", () => {
    expect(isThanhTung("Cơ sở in Thanh Tùng")).toBe(true);
    expect(isThanhTung("In Thanh Tung 1723456789")).toBe(true);
    expect(isThanhTung("ANH TÙNG")).toBe(true);
    expect(isThanhTung("Anh Tung")).toBe(true);
    expect(isThanhTung("Xuong In Lua")).toBe(false);
    expect(isThanhTung("Thanh")).toBe(false);
  });

  it("writes the legal name in capitals", () => {
    expect(legalName("  công ty tnhh an phát ")).toBe("CÔNG TY TNHH AN PHÁT");
  });

  it("reads a name key conflict through a wrapped database error", () => {
    const inner = new Error("UNIQUE constraint failed: partner.name_key");
    const wrapped = new Error("insert failed", { cause: inner });
    expect(isNameKeyConflict(wrapped)).toBe(true);
    expect(
      isNameKeyConflict(new Error("UNIQUE constraint failed: partner.code")),
    ).toBe(false);
    expect(isNameKeyConflict(new Error("no such table: partner"))).toBe(false);
  });
});
