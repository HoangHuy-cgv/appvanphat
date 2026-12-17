export type FilmStockPriority =
  "offcut" | "near_offcut" | "exact" | "slit" | "other";

export type FilmStockCandidate = {
  widthMm: number | null;
  isOffcut: boolean;
};

export type RankedFilmStock<T extends FilmStockCandidate> = T & {
  priority: FilmStockPriority;
};

const QUOTATION_NEAR_OFFCUT_WIDER_MM = 30;
const QUOTATION_NEAR_OFFCUT_NARROWER_MM = 20;

const PRIORITY_RANK: Record<FilmStockPriority, number> = {
  offcut: 0,
  near_offcut: 1,
  exact: 2,
  slit: 3,
  other: 4,
};

function priorityOf(
  item: FilmStockCandidate,
  targetWidthMm: number,
  mode: "production" | "quotation",
): FilmStockPriority {
  if (
    !Number.isFinite(targetWidthMm) ||
    targetWidthMm <= 0 ||
    item.widthMm === null
  ) {
    return "other";
  }
  if (item.isOffcut) {
    const difference = item.widthMm - targetWidthMm;
    if (mode === "production") return difference >= 0 ? "offcut" : "other";
    if (difference === 0) return "offcut";
    return difference >= -QUOTATION_NEAR_OFFCUT_NARROWER_MM &&
      difference <= QUOTATION_NEAR_OFFCUT_WIDER_MM
      ? "near_offcut"
      : "other";
  }
  if (item.widthMm === targetWidthMm) return "exact";
  if (item.widthMm > targetWidthMm) return "slit";
  return "other";
}

/** Ranks available film stock for a target width, prioritizing reusable offcuts first. */
export function rankFilmStockForWidth<T extends FilmStockCandidate>(
  stock: readonly T[],
  targetWidthMm: number,
  mode: "production" | "quotation" = "production",
): RankedFilmStock<T>[] {
  return stock
    .map((item, index) => ({
      item,
      index,
      priority: priorityOf(item, targetWidthMm, mode),
    }))
    .sort((left, right) => {
      const rankDiff =
        PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority];
      if (rankDiff !== 0) return rankDiff;
      if (left.priority === "near_offcut") {
        const leftDiff = (left.item.widthMm ?? 0) - targetWidthMm;
        const rightDiff = (right.item.widthMm ?? 0) - targetWidthMm;
        const leftSide = leftDiff > 0 ? 0 : 1;
        const rightSide = rightDiff > 0 ? 0 : 1;
        if (leftSide !== rightSide) return leftSide - rightSide;
        const gapDiff = Math.abs(leftDiff) - Math.abs(rightDiff);
        if (gapDiff !== 0) return gapDiff;
      }
      if (left.priority !== "other" && right.priority !== "other") {
        const widthDiff = (left.item.widthMm ?? 0) - (right.item.widthMm ?? 0);
        if (widthDiff !== 0) return widthDiff;
      }
      return left.index - right.index;
    })
    .map(({ item, priority }) => ({ ...item, priority }));
}

/** Picks the reusable offcuts inside the quotation width band. */
export function matchQuotationOffcuts<
  T extends FilmStockCandidate & { name: string },
>(stock: readonly T[], targetWidth: number, materials: readonly string[]) {
  const layers = materials.map((material) => material.toUpperCase());
  return rankFilmStockForWidth(
    stock.filter(
      (item) =>
        item.isOffcut &&
        (layers.length === 0 ||
          layers.some((layer) => item.name.toUpperCase().includes(layer))),
    ),
    targetWidth,
    "quotation",
  ).filter(
    (item) => item.priority === "offcut" || item.priority === "near_offcut",
  );
}
