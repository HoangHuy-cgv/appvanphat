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

describe("parseMaterialInput detail fields", () => {
  it("accepts empty detail fields as no value when the group is present", () => {
    const omitted = parseMaterialInput({ name: "Màng PET 12", group: "film" });
    expect(omitted).toEqual({ name: "Màng PET 12", group: "film" });
    expect(omitted.spec ?? null).toBeNull();
    expect(omitted.unit ?? null).toBeNull();
    expect(
      parseMaterialInput({
        name: "Màng PET 12",
        group: "film",
        spec: "  ",
        unit: null,
      }),
    ).toEqual({ name: "Màng PET 12", group: "film", spec: null, unit: null });
  });

  it("refuses a missing, empty, or whitespace-only group", () => {
    for (const group of [undefined, null, "", "   "]) {
      expect(refusal(() => parseMaterialInput({ name: "X", group }))).toBe(
        "invalid_material_group",
      );
    }
    expect(refusal(() => parseMaterialInput({ name: "X" }))).toBe(
      "invalid_material_group",
    );
  });

  it("accepts every group and unit code", () => {
    for (const group of [
      "film",
      "chemical",
      "accessory",
      "packaging",
      "scrap",
    ]) {
      expect(parseMaterialInput({ name: "X", group }).group).toBe(group);
    }
    for (const unit of ["meter", "kg", "piece", "roll"]) {
      expect(parseMaterialInput({ name: "X", group: "film", unit }).unit).toBe(
        unit,
      );
    }
  });

  it("trims the spec and keeps a 200-character spec", () => {
    expect(
      parseMaterialInput({ name: "X", group: "film", spec: "  khổ 560  " })
        .spec,
    ).toBe("khổ 560");
    expect(
      parseMaterialInput({
        name: "X",
        group: "film",
        spec: "s".repeat(200),
      }).spec,
    ).toBe("s".repeat(200));
  });

  it("refuses a group outside the five codes", () => {
    expect(
      refusal(() => parseMaterialInput({ name: "X", group: "fabric" })),
    ).toBe("invalid_material_group");
  });

  it("refuses a spec longer than 200 characters", () => {
    expect(
      refusal(() =>
        parseMaterialInput({
          name: "X",
          group: "film",
          spec: "s".repeat(201),
        }),
      ),
    ).toBe("invalid_material_spec");
  });

  it("refuses a unit outside the four codes", () => {
    expect(
      refusal(() =>
        parseMaterialInput({ name: "X", group: "film", unit: "box" }),
      ),
    ).toBe("invalid_material_unit");
  });

  it("accepts group-scoped structured attributes", () => {
    expect(
      parseMaterialInput({
        name: "Màng PET",
        group: "film",
        widthMm: 560,
        thicknessMic: 12,
      }),
    ).toEqual({
      name: "Màng PET",
      group: "film",
      widthMm: 560,
      thicknessMic: 12,
    });
    expect(
      parseMaterialInput({
        name: "Keo",
        group: "chemical",
        kind: "adhesive",
        packKg: 20,
        mixNote: "1:1",
      }),
    ).toMatchObject({ kind: "adhesive", packKg: 20, mixNote: "1:1" });
    expect(
      parseMaterialInput({
        name: "Phu gia",
        group: "chemical",
        kind: "additive",
      }),
    ).toMatchObject({ kind: "additive" });
    expect(
      parseMaterialInput({
        name: "Vòi",
        group: "accessory",
        kind: "spout",
        sizeMm: 10,
        colour: "đỏ",
      }),
    ).toMatchObject({ kind: "spout", sizeMm: 10, colour: "đỏ" });
    expect(
      parseMaterialInput({
        name: "Thùng",
        group: "packaging",
        kind: "carton",
        lengthMm: 400,
        widthMm: 300,
        heightMm: 200,
        ply: 5,
      }),
    ).toMatchObject({ kind: "carton", ply: 5 });
    expect(
      parseMaterialInput({ name: "Phế", group: "scrap", kind: "mono_film" }),
    ).toMatchObject({ kind: "mono_film" });
  });

  it("refuses a missing group before checking structured attributes", () => {
    expect(refusal(() => parseMaterialInput({ name: "X", widthMm: 560 }))).toBe(
      "invalid_material_group",
    );
    expect(
      refusal(() => parseMaterialInput({ name: "X", kind: "adhesive" })),
    ).toBe("invalid_material_group");
  });

  it("refuses attributes that do not belong to the material group", () => {
    expect(
      refusal(() =>
        parseMaterialInput({
          name: "X",
          group: "film",
          kind: "adhesive",
          widthMm: 560,
        }),
      ),
    ).toBe("invalid_material_attr");
    expect(
      refusal(() =>
        parseMaterialInput({
          name: "X",
          group: "chemical",
          widthMm: 560,
          kind: "adhesive",
        }),
      ),
    ).toBe("invalid_material_attr");
    expect(
      refusal(() =>
        parseMaterialInput({
          name: "X",
          group: "scrap",
          packKg: 5,
          kind: "mono_film",
        }),
      ),
    ).toBe("invalid_material_attr");
  });

  it("refuses non-positive dimensions and invalid ply", () => {
    expect(
      refusal(() =>
        parseMaterialInput({ name: "X", group: "film", widthMm: 0 }),
      ),
    ).toBe("invalid_material_attr");
    expect(
      refusal(() =>
        parseMaterialInput({
          name: "X",
          group: "packaging",
          kind: "carton",
          ply: 4,
        }),
      ),
    ).toBe("invalid_material_attr");
  });
});

describe("materialChanges detail fields", () => {
  it("writes one row per changed field", () => {
    expect(
      materialChanges(
        { name: "Màng PET", group: "film", spec: null, unit: null },
        { name: "Màng PET", group: "accessory", spec: "12mic", unit: "roll" },
      ),
    ).toEqual([
      { field: "group", before: "film", after: "accessory" },
      { field: "spec", before: null, after: "12mic" },
      { field: "unit", before: null, after: "roll" },
    ]);
  });

  it("writes a row when an optional field is cleared", () => {
    expect(
      materialChanges(
        { name: "Màng PET", group: "film", spec: "12mic", unit: "roll" },
        { name: "Màng PET", group: "film", spec: null, unit: null },
      ),
    ).toEqual([
      { field: "spec", before: "12mic", after: null },
      { field: "unit", before: "roll", after: null },
    ]);
  });

  it("writes nothing when the detail fields stay", () => {
    expect(
      materialChanges(
        { name: "Màng PET", group: "film", spec: "12mic", unit: "roll" },
        { name: "Màng PET", group: "film", spec: "12mic", unit: "roll" },
      ),
    ).toEqual([]);
  });

  it("writes snake_case rows for structured attributes", () => {
    expect(
      materialChanges(
        { name: "Màng PET", group: "film" },
        {
          name: "Màng PET",
          fullName: "Màng PET nhập khẩu",
          group: "film",
          widthMm: 560,
          thicknessMic: 12,
        },
      ),
    ).toEqual([
      { field: "full_name", before: null, after: "Màng PET nhập khẩu" },
      { field: "width_mm", before: null, after: "560" },
      { field: "thickness_mic", before: null, after: "12" },
    ]);
  });
});
