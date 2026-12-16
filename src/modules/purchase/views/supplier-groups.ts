import type { MaterialOption, SupplierOption } from "./types.ts";

function byName(left: SupplierOption, right: SupplierOption): number {
  return left.name.localeCompare(right.name, "vi");
}

function activeSuppliers(
  suppliers: SupplierOption[],
  kind: SupplierOption["supplierKind"],
): SupplierOption[] {
  return suppliers
    .filter((supplier) => supplier.supplierKind === kind)
    .sort(byName);
}

/** Mua theo đơn: every active printed-film supplier, routed by kind. */
export function orderFilmSuppliers(
  suppliers: SupplierOption[],
): SupplierOption[] {
  return activeSuppliers(suppliers, "printed_film");
}

/** Mua vật tư kho: every active materials supplier, routed by kind. */
export function stockMaterialSuppliers(
  suppliers: SupplierOption[],
): SupplierOption[] {
  return activeSuppliers(suppliers, "material");
}

function scopedMaterials(
  supplierName: string,
  materials: MaterialOption[],
): MaterialOption[] | null {
  switch (supplierName) {
    case "SUNGDO":
      return materials.filter((material) => material.group === "chemical");
    case "TIẾN PHÁT":
      return materials.filter((material) => material.group === "packaging");
    case "VÒI ACCESS":
      return materials.filter((material) => material.group === "accessory");
    case "TẠ MINH":
      return materials.filter(
        (material) => material.group === "film" && material.unit === "kg",
      );
    default:
      return null;
  }
}

export function materialsForSupplier(
  supplierName: string,
  materials: MaterialOption[],
): MaterialOption[] {
  const scoped = scopedMaterials(supplierName, materials);
  if (scoped === null || scoped.length === 0) return materials;
  return scoped;
}
