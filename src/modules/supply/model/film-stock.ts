export type FilmStockPriority = "offcut" | "exact" | "slit" | "other";

export type FilmStockCandidate = {
  widthMm: number | null;
  isOffcut: boolean;
};

export type RankedFilmStock<T extends FilmStockCandidate> = T & {
  priority: FilmStockPriority;
};

const PRIORITY_RANK: Record<FilmStockPriority, number> = {
  offcut: 0,
  exact: 1,
  slit: 2,
  other: 3,
};

function priorityOf(
  item: FilmStockCandidate,
  targetWidthMm: number,
): FilmStockPriority {
  if (targetWidthMm <= 0 || item.widthMm === null) return "other";
  if (item.isOffcut && item.widthMm >= targetWidthMm) return "offcut";
  if (!item.isOffcut && item.widthMm === targetWidthMm) return "exact";
  if (!item.isOffcut && item.widthMm > targetWidthMm) return "slit";
  return "other";
}

/** Ranks available film stock for a target width, prioritizing reusable offcuts first. */
export function rankFilmStockForWidth<T extends FilmStockCandidate>(
  stock: readonly T[],
  targetWidthMm: number,
): RankedFilmStock<T>[] {
  return stock
    .map((item, index) => ({
      item,
      index,
      priority: priorityOf(item, targetWidthMm),
    }))
    .sort((left, right) => {
      const rankDiff =
        PRIORITY_RANK[left.priority] - PRIORITY_RANK[right.priority];
      if (rankDiff !== 0) return rankDiff;
      if (left.priority !== "other" && right.priority !== "other") {
        const widthDiff = (left.item.widthMm ?? 0) - (right.item.widthMm ?? 0);
        if (widthDiff !== 0) return widthDiff;
      }
      return left.index - right.index;
    })
    .map(({ item, priority }) => ({ ...item, priority }));
}
