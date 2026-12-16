import {
  listFilmSaleAllocations,
  listFilmSaleRecords,
  listLedgerBlowingRows,
  listSupplierAllocations,
  type BlowingVoucherRaw,
  type FilmSaleAllocation,
  type FilmSaleRow,
  type SupplierAllocation,
} from "../../cash/public.ts";
import {
  listMaterials,
  listPartners,
  type CatalogMaterial,
  type CatalogPartner,
} from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import { listOrderViews, type OrderView } from "../../sales/public.ts";
import {
  listSupplierDocuments,
  type SupplierDocument,
} from "../../supply/public.ts";

/** Every whole-table read the money board needs, fetched once per board load. */
export type BoardReads = {
  partners: CatalogPartner[];
  orderViews: OrderView[];
  supplierDocuments: SupplierDocument[];
  supplierAllocations: SupplierAllocation[];
  filmSaleRecords: FilmSaleRow[];
  filmSaleAllocations: FilmSaleAllocation[];
  materials: CatalogMaterial[];
  blowingLedgerRows: BlowingVoucherRaw[];
};

export async function loadBoardReads(env: Env): Promise<BoardReads> {
  const [
    partners,
    orderViews,
    supplierDocuments,
    supplierAllocations,
    filmSaleRecords,
    filmSaleAllocations,
    materials,
    blowingLedgerRows,
  ] = await Promise.all([
    listPartners(env),
    listOrderViews(env),
    listSupplierDocuments(env),
    listSupplierAllocations(env),
    listFilmSaleRecords(env),
    listFilmSaleAllocations(env),
    listMaterials(env),
    listLedgerBlowingRows(env),
  ]);
  return {
    partners,
    orderViews,
    supplierDocuments,
    supplierAllocations,
    filmSaleRecords,
    filmSaleAllocations,
    materials,
    blowingLedgerRows,
  };
}
