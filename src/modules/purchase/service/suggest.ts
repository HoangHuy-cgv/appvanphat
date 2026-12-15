import type { CatalogMaterial } from "../../catalog/public.ts";
import { MICROS } from "../../platform/public.ts";
import type { OrderLineView } from "../../sales/public.ts";
import { type PurchaseLineKind, type StockUnit } from "../../supply/public.ts";

const PRINTED_FILM_WASTE_PERCENT = 2;

type LineNeed =
  | { kind: "printed_film"; unit: StockUnit }
  | { kind: "pouch"; unit: StockUnit }
  | { kind: "none" }
  | { kind: "missing_route" };

export function needOf(
  line: Pick<OrderLineView, "productGroup" | "route">,
): LineNeed {
  if (line.productGroup === "laminated_roll")
    return { kind: "printed_film", unit: "meter" };
  if (line.productGroup === "single_film_pouch")
    return { kind: "pouch", unit: "kg" };
  if (line.productGroup !== "laminated_pouch") return { kind: "none" };
  if (line.route === null) return { kind: "missing_route" };
  if (line.route === "in_house") return { kind: "printed_film", unit: "meter" };
  return { kind: "pouch", unit: "piece" };
}

type SuggestedLine = {
  kind: PurchaseLineKind;
  salesOrderLineId: string;
  productId: string;
  materialId: string | null;
  name: string;
  fullName: string | null;
  unit: StockUnit;
  quantity: number;
};

export function filmMaterials(
  bom: readonly { materialId: string }[],
  materials: ReadonlyMap<string, CatalogMaterial>,
): CatalogMaterial[] {
  return bom.flatMap((entry) => {
    const material = materials.get(entry.materialId);
    return material !== undefined && material.group === "film"
      ? [material]
      : [];
  });
}

function printedFilmMicros(orderedMicros: number, bomMicros: number): number {
  return Math.ceil(
    (orderedMicros * bomMicros * (100 + PRINTED_FILM_WASTE_PERCENT)) /
      (100 * MICROS),
  );
}

export function printedFilmNames(
  material: Pick<CatalogMaterial, "name" | "fullName">,
  product: { name: string; fullName?: string | null },
): { name: string; fullName: string } {
  const base = material.name.trim().split(/\s+/)[0] ?? material.name;
  return {
    name: `${base} ${product.name}`,
    fullName: `${material.fullName?.trim() || material.name} · ${product.fullName?.trim() || product.name}`,
  };
}

export function suggestLines(
  lines: readonly OrderLineView[],
  bomByProduct: ReadonlyMap<
    string,
    readonly { materialId: string; quantityMicros: number }[]
  >,
  materials: ReadonlyMap<string, CatalogMaterial>,
): { blockedBy: "missing_route" | null; lines: SuggestedLine[] } {
  const suggested: SuggestedLine[] = [];
  let blockedBy: "missing_route" | null = null;
  for (const line of lines) {
    const need = needOf(line);
    if (need.kind === "missing_route") {
      blockedBy = "missing_route";
      continue;
    }
    if (need.kind === "none") continue;
    if (need.kind === "pouch") {
      suggested.push({
        kind: "pouch",
        salesOrderLineId: line.id,
        productId: line.productId,
        materialId: null,
        name: line.productName,
        fullName: line.productFullName?.trim() || line.productName,
        unit: need.unit,
        quantity: line.quantityMicros / MICROS,
      });
      continue;
    }
    const bom = bomByProduct.get(line.productId) ?? [];
    const film = filmMaterials(bom, materials)[0];
    const entry =
      film === undefined
        ? undefined
        : bom.find((item) => item.materialId === film.id);
    if (film === undefined || entry === undefined) continue;
    const names = printedFilmNames(film, {
      name: line.productName,
      fullName: line.productFullName,
    });
    suggested.push({
      kind: "printed_film",
      salesOrderLineId: line.id,
      productId: line.productId,
      materialId: film.id,
      name: names.name,
      fullName: names.fullName,
      unit: need.unit,
      quantity:
        printedFilmMicros(line.quantityMicros, entry.quantityMicros) / MICROS,
    });
  }
  return { blockedBy, lines: blockedBy === null ? suggested : [] };
}
