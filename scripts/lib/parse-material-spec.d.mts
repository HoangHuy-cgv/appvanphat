export type MaterialSpecParse = {
  widthMm?: number;
  thicknessMic?: number;
};

export type MaterialSpecBackfillRow = {
  id: string;
  material_group: string | null;
  material_spec: string | null;
  width_mm?: number | null;
  thickness_mic?: number | null;
};

export type MaterialSpecBackfillPlan = {
  updates: string[];
  scanned: number;
  full: number;
  partial: number;
  unparsed: number;
  summary: string;
};

export declare function parseMaterialSpec(
  spec: string | null | undefined,
): MaterialSpecParse;

export declare function planMaterialSpecBackfill(
  rows: MaterialSpecBackfillRow[],
): MaterialSpecBackfillPlan;
