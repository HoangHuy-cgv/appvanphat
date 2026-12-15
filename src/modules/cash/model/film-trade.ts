import type { FilmSaleState } from "./film-sale.ts";
import { MoneyError } from "./voucher.ts";

export const FILM_PURCHASE_SELLERS = ["blowing_machine", "tue_nhi"] as const;
export type FilmPurchaseSeller = (typeof FILM_PURCHASE_SELLERS)[number];

export function parseFilmPurchaseSeller(value: unknown): FilmPurchaseSeller {
  for (const seller of FILM_PURCHASE_SELLERS) {
    if (value === seller) return seller;
  }
  throw new MoneyError(
    "invalid_film_sale",
    `${String(value)} is not a film purchase seller`,
  );
}

export type FilmPurchaseFromSale = {
  seller: "blowing_machine";
  partnerId: null;
  filmSaleId: string;
  materialId: string;
  quantityMicros: number;
  unitPrice: number;
  note: string | null;
};

export type FilmPurchaseDirect = {
  seller: "tue_nhi";
  partnerId: string;
  filmSaleId: null;
  materialId: string;
  quantityMicros: number;
  unitPrice: number;
  note: string | null;
};

export type FilmPurchaseCreate = FilmPurchaseFromSale | FilmPurchaseDirect;

export type FilmTradeView = {
  id: string;
  kind: "purchase";
  code: string;
  seller: FilmPurchaseSeller;
  partnerId: string | null;
  partnerName: string | null;
  partnerFullName?: string | null;
  filmSaleId: string | null;
  materialId: string;
  materialName: string;
  materialFullName?: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  vatRate: number;
  vat: number;
  total: number;
  state: FilmSaleState;
  note: string | null;
  createdAt: string;
  month: string;
};
