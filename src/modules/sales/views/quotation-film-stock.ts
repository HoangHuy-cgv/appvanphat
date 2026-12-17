import { labelFor } from "../../../labels/index.ts";
import { formatQuantityNumber } from "../../platform/public.ts";
import {
  type AvailableFilmStock,
  type FilmStockPriority,
  toQuantity,
} from "../../supply/public.ts";

type Match = Pick<
  AvailableFilmStock,
  "unit" | "quantityMicros" | "thicknessMic"
> & {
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

function formatThickness(thicknessMic: number | null): string | null {
  return thicknessMic === null
    ? null
    : `${formatQuantityNumber(thicknessMic)}mic`;
}

export function summarizeQuotationFilmThickness(
  films: readonly Pick<AvailableFilmStock, "thicknessMic">[],
): { sharedThickness: string | null; showRowThickness: boolean } {
  const first = films[0];
  if (!first) return { sharedThickness: null, showRowThickness: false };
  const uniform = films.every(
    (film) => film.thicknessMic === first.thicknessMic,
  );
  if (uniform) {
    return {
      sharedThickness: formatThickness(first.thicknessMic),
      showRowThickness: false,
    };
  }
  return { sharedThickness: null, showRowThickness: true };
}

export function formatQuotationFilmMatch(film: Match, targetWidthMm: number) {
  return {
    badge:
      film.priority === "near_offcut"
        ? `Dư ${signedWidth.format(film.widthMm - targetWidthMm)}mm`
        : MATCH_LABEL[film.priority],
    width: `${formatQuantityNumber(film.widthMm)}mm`,
    thickness: formatThickness(film.thicknessMic),
    quantity: `${formatQuantityNumber(toQuantity(film.quantityMicros))}${labelFor("unit", film.unit)}`,
  };
}
