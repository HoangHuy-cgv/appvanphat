import { MICROS } from "../../platform/model/micros.ts";
import { MoneyError } from "./voucher.ts";

export const FILM_SALE_BUYERS = ["van_phat", "tue_nhi"] as const;
export type FilmBuyer = (typeof FILM_SALE_BUYERS)[number];

export const FILM_SALE_STATES = ["posted", "cancel"] as const;
export type FilmSaleState = (typeof FILM_SALE_STATES)[number];

export const FILM_SALE_VAT_RATE = 8;

export type FilmSaleParty =
  | { buyer: "van_phat"; partnerId: string | null }
  | { buyer: "tue_nhi"; partnerId: string };

export type FilmSaleCreate = FilmSaleParty & {
  materialId: string;
  quantityMicros: number;
  unitPrice: number;
  note: string | null;
};

export type FilmSaleView = {
  id: string;
  code: string;
  buyer: FilmBuyer;
  seller: FilmBuyer;
  partnerId: string | null;
  customerId: string | null;
  partnerName: string | null;
  partnerFullName?: string | null;
  customerName: string | null;
  materialId: string;
  materialName: string;
  materialFullName?: string | null;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  vatRate: typeof FILM_SALE_VAT_RATE;
  vat: number;
  total: number;
  state: FilmSaleState;
  invoiced: boolean;
  invoiceNumber: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  month: string;
};

export function filmSaleTotals(
  quantityMicros: number,
  unitPrice: number,
): { subtotal: number; vatAmount: number; total: number } {
  if (
    !Number.isSafeInteger(quantityMicros) ||
    !Number.isSafeInteger(unitPrice)
  ) {
    throw new MoneyError(
      "invalid_film_sale",
      "Số lượng hoặc đơn giá vượt quá giới hạn số nguyên an toàn",
    );
  }
  const subtotal = Math.round((quantityMicros * unitPrice) / MICROS);
  const vatAmount = Math.round((subtotal * FILM_SALE_VAT_RATE) / 100);
  const total = subtotal + vatAmount;
  if (
    !Number.isSafeInteger(subtotal) ||
    !Number.isSafeInteger(vatAmount) ||
    !Number.isSafeInteger(total)
  ) {
    throw new MoneyError(
      "invalid_film_sale",
      "Số lượng hoặc đơn giá vượt quá giới hạn số nguyên an toàn",
    );
  }
  return { subtotal, vatAmount, total };
}

export function parseFilmBuyer(value: unknown): FilmBuyer {
  for (const buyer of FILM_SALE_BUYERS) {
    if (value === buyer) return buyer;
  }
  throw new MoneyError(
    "invalid_film_sale",
    `${String(value)} is not a film sale buyer`,
  );
}

export function parseFilmSaleState(value: unknown): FilmSaleState {
  for (const state of FILM_SALE_STATES) {
    if (value === state) return state;
  }
  throw new MoneyError(
    "invalid_film_sale_state",
    `${String(value)} is not a film sale state`,
  );
}
