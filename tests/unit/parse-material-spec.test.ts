import { describe, expect, it } from "vitest";

import {
  parseMaterialSpec,
  planMaterialSpecBackfill,
} from "../../scripts/lib/parse-material-spec.mjs";

describe("parseMaterialSpec", () => {
  it("reads width and thickness patterns from legacy spec text", () => {
    expect(parseMaterialSpec("khổ 560")).toEqual({ widthMm: 560 });
    expect(parseMaterialSpec("K460 60mic")).toEqual({
      widthMm: 460,
      thicknessMic: 60,
    });
    expect(parseMaterialSpec("460mm x 60mic")).toEqual({
      widthMm: 460,
      thicknessMic: 60,
    });
    expect(parseMaterialSpec("60 mic")).toEqual({ thicknessMic: 60 });
    expect(parseMaterialSpec("kho 1000 70mic")).toEqual({
      widthMm: 1000,
      thicknessMic: 70,
    });
    expect(parseMaterialSpec("PE 6000m/cuon")).toEqual({});
    expect(parseMaterialSpec("K460 K560 60mic")).toEqual({ thicknessMic: 60 });
    expect(parseMaterialSpec("")).toEqual({});
    expect(parseMaterialSpec("   ")).toEqual({});
    expect(parseMaterialSpec("pack 40 60mic")).toEqual({ thicknessMic: 60 });
    expect(parseMaterialSpec("check 400")).toEqual({});
  });
});

describe("planMaterialSpecBackfill", () => {
  const film = (overrides: Record<string, unknown>) => ({
    id: "mat-1",
    material_group: "film",
    material_spec: "K460 60mic",
    width_mm: null,
    thickness_mic: null,
    ...overrides,
  });

  it("counts scanned, full, partial, and unparsed rows and emits update SQL", () => {
    const plan = planMaterialSpecBackfill([
      film({}),
      film({ id: "mat-2", material_spec: "no numbers" }),
      film({ id: "mat-3", material_spec: "60 mic" }),
      {
        id: "mat-4",
        material_group: "chemical",
        material_spec: "K460 60mic",
        width_mm: null,
        thickness_mic: null,
      },
      film({
        id: "mat-5",
        material_spec: "",
        width_mm: null,
        thickness_mic: null,
      }),
    ]);
    expect(plan.scanned).toBe(3);
    expect(plan.full).toBe(1);
    expect(plan.partial).toBe(1);
    expect(plan.unparsed).toBe(1);
    expect(plan.updates).toEqual([
      "update material set width_mm = 460, thickness_mic = 60 where id = 'mat-1'",
      "update material set thickness_mic = 60 where id = 'mat-3'",
    ]);
    expect(plan.summary).toContain("scanned 3");
  });

  it("skips rows that already have structured fields set", () => {
    const plan = planMaterialSpecBackfill([
      film({ width_mm: 460, thickness_mic: 60 }),
      film({ id: "mat-2", width_mm: 460, thickness_mic: null }),
    ]);
    expect(plan.scanned).toBe(0);
    expect(plan.updates).toEqual([]);
  });
});
