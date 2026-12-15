import { describe, expect, it } from "vitest";

import {
  MaterialError,
  materialChanges,
  parseMaterialInput,
} from "./material.ts";

function refusal(run: () => void): string | null {
  try {
    run();
    return null;
  } catch (error) {
    return error instanceof MaterialError ? error.code : "not_a_material_error";
  }
}

describe("parseMaterialInput", () => {
  it("trims the name", () => {
    expect(
      parseMaterialInput({ name: "  Màng PET 12  ", group: "film" }),
    ).toEqual({ name: "Màng PET 12", group: "film" });
  });

  it("refuses an empty name", () => {
    expect(refusal(() => parseMaterialInput({ name: "  " }))).toBe(
      "invalid_name",
    );
  });

  it("defaults the short name from fullName when name is blank or omitted", () => {
    const omitted = parseMaterialInput({
      group: "film",
      fullName: "Màng PET Đầy Đủ",
    });
    expect(omitted.name).toBe("Màng PET Đầy Đủ");
    expect(omitted.fullName).toBe("Màng PET Đầy Đủ");
    const blank = parseMaterialInput({
      name: "   ",
      group: "film",
      fullName: "Màng PET Đầy Đủ",
    });
    expect(blank.name).toBe("Màng PET Đầy Đủ");
  });
});

describe("materialChanges", () => {
  it("returns one row when the name changes", () => {
    expect(
      materialChanges(
        { name: "Màng PET", group: "film" },
        { name: "Màng PET 12", group: "film" },
      ),
    ).toEqual([{ field: "name", before: "Màng PET", after: "Màng PET 12" }]);
  });

  it("returns nothing when the name stays", () => {
    expect(
      materialChanges(
        { name: "Màng PET", group: "film" },
        { name: "Màng PET", group: "film" },
      ),
    ).toEqual([]);
  });
});
