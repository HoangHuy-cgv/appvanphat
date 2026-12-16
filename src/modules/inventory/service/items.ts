import {
  externalName,
  listMaterials,
  listProducts,
  type CatalogMaterial,
  type CatalogProduct,
} from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import type { StockUnit } from "../../supply/public.ts";
import {
  InventoryError,
  formatItemId,
  itemIdParts,
  stockGroupOf,
  type StockGroup,
} from "../model/inventory.ts";

export type ItemCatalog = {
  materials: Map<string, CatalogMaterial>;
  products: Map<string, CatalogProduct>;
};

export type ItemIdentity = {
  materialId: string | null;
  productId: string | null;
  id: string;
  name: string;
  fullName: string;
  code: string;
  unit: StockUnit;
  group: StockGroup;
};

export async function loadItemCatalog(env: Env): Promise<ItemCatalog> {
  const [materials, products] = await Promise.all([
    listMaterials(env),
    listProducts(env),
  ]);
  return {
    materials: new Map(materials.map((material) => [material.id, material])),
    products: new Map(products.map((product) => [product.id, product])),
  };
}

export function itemName(
  material: CatalogMaterial | undefined,
  product: CatalogProduct | undefined,
): string {
  if (material !== undefined && product !== undefined)
    return `${product.name} · ${material.name}`;
  if (product !== undefined) return product.name;
  if (material !== undefined) return material.name;
  return "";
}

export function itemFullName(
  material: CatalogMaterial | undefined,
  product: CatalogProduct | undefined,
): string {
  const materialFull =
    material === undefined
      ? ""
      : externalName(material.fullName, material.name);
  const productFull =
    product === undefined ? "" : externalName(product.fullName, product.name);
  if (materialFull !== "" && productFull !== "")
    return `${productFull} · ${materialFull}`;
  if (productFull !== "") return productFull;
  return materialFull;
}

export function itemCode(
  material: CatalogMaterial | undefined,
  product: CatalogProduct | undefined,
): string {
  if (product !== undefined) return product.code;
  if (material !== undefined) return material.code;
  return "";
}

export function resolveItem(
  catalog: ItemCatalog,
  itemId: string,
  options: { allowPair: boolean },
): { materialId: string | null; productId: string | null } {
  const parts = itemIdParts(itemId);
  if (parts.length > 2 || parts.length === 0) {
    throw new InventoryError("item_not_found", `${itemId} names no stock item`);
  }
  if (parts.length === 2) {
    if (!options.allowPair)
      throw new InventoryError(
        "item_not_found",
        `${itemId} is a printed-film pair`,
      );
    const [materialId, productId] = parts;
    if (materialId === undefined || productId === undefined) {
      throw new InventoryError(
        "item_not_found",
        `${itemId} names no stock item`,
      );
    }
    if (
      !catalog.materials.has(materialId) ||
      !catalog.products.has(productId)
    ) {
      throw new InventoryError(
        "item_not_found",
        `${itemId} names no stock item`,
      );
    }
    return { materialId, productId };
  }
  const [only] = parts;
  if (only === undefined)
    throw new InventoryError("item_not_found", `${itemId} names no stock item`);
  if (catalog.materials.has(only)) return { materialId: only, productId: null };
  if (catalog.products.has(only)) return { materialId: null, productId: only };
  throw new InventoryError("item_not_found", `${itemId} names no stock item`);
}

export function identityOf(
  catalog: ItemCatalog,
  materialId: string | null,
  productId: string | null,
  warehouse: string,
  ledgerUnit: StockUnit | null,
): ItemIdentity {
  const material =
    materialId === null ? undefined : catalog.materials.get(materialId);
  const product =
    productId === null ? undefined : catalog.products.get(productId);
  const unit =
    material?.unit ?? ledgerUnit ?? (product === undefined ? null : "piece");
  if (unit === null) {
    throw new InventoryError(
      "item_unit_missing",
      `${formatItemId(materialId, productId)} carries no unit`,
    );
  }
  return {
    materialId,
    productId,
    id: formatItemId(materialId, productId),
    name: itemName(material, product),
    fullName: itemFullName(material, product),
    code: itemCode(material, product),
    unit,
    group: stockGroupOf(warehouse, {
      productGroup: product?.productGroup ?? null,
      materialGroup: material?.group ?? null,
      isPair: materialId !== null && productId !== null,
    }),
  };
}
