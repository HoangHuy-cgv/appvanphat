export { partnerLegalName } from "./model/partner.ts";
export { externalName, shortName } from "./model/naming.ts";
export type { SupplierKind } from "./model/partner.ts";
export { optionalText } from "./model/text.ts";
export type { MaterialRow } from "./model/material.ts";
export type { ProductInput, ProductRow, ProductSpec } from "./model/product.ts";
export {
  FEATURES,
  hasBrandInName,
  parseProductInput,
  physicalSpecsEqual,
  ProductError,
} from "./model/product.ts";
export { isNameKeyConflict, isThanhTung } from "./model/name.ts";
export type { BomLineRow } from "./model/bom.ts";
export { bomUnits } from "./model/bom.ts";
export { PRINT_TOOL_LOCATIONS } from "./model/print-tool.ts";
export {
  bindCustomProductCustomerIfNull,
  checkProductNameExists,
  clearProductPendingPlateFees,
  mintOrPriceCatalogProductFromQuote,
} from "./service/products.ts";
export type {
  CatalogMaterial,
  CatalogPartner,
  CatalogPrintTool,
  CatalogProduct,
} from "./service/catalog-read.ts";
export {
  listCustomers,
  listMaterials,
  listPartners,
  listPrintTools,
  listProducts,
  readCustomer,
  readPrintToolsByIds,
  readBomLines,
  readPartner,
  readProducts,
} from "./service/catalog-read.ts";
export { seedPrintToolBaseline } from "./service/reset.ts";
