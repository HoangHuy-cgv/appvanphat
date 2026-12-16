export function getPageItems(
  current: number,
  total: number,
): (number | "...")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, "...", total];
  if (current >= total - 3)
    return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
  return [1, "...", current - 1, current, current + 1, "...", total];
}

export function Pagination({
  safePage,
  pageCount,
  pageItems,
  onPageChange,
  testId,
}: {
  safePage: number;
  pageCount: number;
  pageItems: (number | "...")[];
  onPageChange: (page: number) => void;
  testId?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <div className="catalog-pagination" data-testid={testId}>
      <div className="pagination-bar">
        <button
          type="button"
          className="pagination-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
        >
          Trước
        </button>
        {pageItems.map((item, idx) =>
          item === "..." ? (
            <span key={`dots-${idx}`} className="pagination-dots">
              …
            </span>
          ) : (
            <button
              key={`page-${item}`}
              type="button"
              className={`pagination-btn ${item === safePage ? "pagination-btn--active" : ""}`}
              onClick={() => onPageChange(Number(item))}
            >
              {item}
            </button>
          ),
        )}
        <button
          type="button"
          className="pagination-btn"
          disabled={safePage >= pageCount}
          onClick={() => onPageChange(Math.min(pageCount, safePage + 1))}
        >
          Sau
        </button>
      </div>
    </div>
  );
}
