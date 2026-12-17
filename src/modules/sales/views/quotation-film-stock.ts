import { labelFor } from "../../../labels/index.ts";
import { formatQuantityNumber } from "../../platform/public.ts";
import {
  type AvailableFilmStock,
  type FilmStockPriority,
  toQuantity,
} from "../../supply/public.ts";

type Match = Pick<AvailableFilmStock, "unit" | "quantityMicros"> & {
  priority: Exclude<FilmStockPriority, "other">;
  widthMm: number;
};

const MATCH_LABEL = {
  offcut: labelFor("field", "offcut_roll"),
  exact: "Sẵn",
  slit: "Chia",
};

const signedWidth = new Intl.NumberFormat("vi-VN", {
  signDisplay: "always",
  useGrouping: false,
  maximumFractionDigits: 6,
});

export function formatQuotationFilmMatch(film: Match, targetWidthMm: number) {
  return {
    badge:
      film.priority === "near_offcut"
        ? `Dư ${signedWidth.format(film.widthMm - targetWidthMm)}mm`
        : MATCH_LABEL[film.priority],
    width: `${formatQuantityNumber(film.widthMm)}mm`,
    quantity: `${formatQuantityNumber(toQuantity(film.quantityMicros))}${labelFor("unit", film.unit)}`,
  };
}
