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
  it("trims the name and full name", () => {
    expect(
      parseMaterialInput({
        name: "  Màng PET 12  ",
        fullName: "  Màng PET Đầy Đủ  ",
        group: "film",
      }),
    ).toEqual({
      name: "Màng PET 12",
      fullName: "Màng PET Đầy Đủ",
      group: "film",
    });
  });

  it("refuses an empty or missing name and full name", () => {
    for (const raw of [
      { name: "  ", fullName: "Màng PET Đầy Đủ", group: "film" },
      { name: "Màng PET 12", fullName: "", group: "film" },
      { name: "Màng PET 12", fullName: "   ", group: "film" },
      { name: "Màng PET 12", group: "film" },
    ]) {
      expect(refusal(() => parseMaterialInput(raw))).toBe("invalid_name");
    }
    expect(
      refusal(() =>
        parseMaterialInput({ name: "  ", fullName: "Màng PET", group: "film" }),
      ),
    ).toBe("invalid_name");
    expect(
      refusal(() =>
        parseMaterialInput({ name: "Màng PET", fullName: "  ", group: "film" }),
      ),
    ).toBe("invalid_name");
  });
});

describe("materialChanges", () => {
  it("returns one row when the name changes", () => {
    expect(
      materialChanges(
        { name: "Màng PET", fullName: "Màng PET", group: "film" },
        { name: "Màng PET 12", fullName: "Màng PET", group: "film" },
      ),
    ).toEqual([{ field: "name", before: "Màng PET", after: "Màng PET 12" }]);
  });

  it("returns nothing when the name stays", () => {
    expect(
      materialChanges(
        { name: "Màng PET", fullName: "Màng PET", group: "film" },
        { name: "Màng PET", fullName: "Màng PET", group: "film" },
      ),
    ).toEqual([]);
  });
});
