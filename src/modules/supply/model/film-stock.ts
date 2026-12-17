export type FilmStockPriority =
  "offcut" | "near_offcut" | "exact" | "slit" | "other";

export type FilmStockCandidate = {
  widthMm: number | null;
  isOffcut: boolean;
};

export type RankedFilmStock<T extends FilmStockCandidate> = T & {
  priority: FilmStockPriority;
};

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
    const tolerance = Math.min(50, targetWidthMm * 0.15);
    return Math.abs(difference) <= tolerance ? "near_offcut" : "other";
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
        const leftGap = Math.abs((left.item.widthMm ?? 0) - targetWidthMm);
        const rightGap = Math.abs((right.item.widthMm ?? 0) - targetWidthMm);
        if (leftGap !== rightGap) return leftGap - rightGap;
      }
      if (left.priority !== "other" && right.priority !== "other") {
        const widthDiff = (left.item.widthMm ?? 0) - (right.item.widthMm ?? 0);
        if (widthDiff !== 0) return widthDiff;
      }
      return left.index - right.index;
    })
    .map(({ item, priority }) => ({ ...item, priority }));
}
