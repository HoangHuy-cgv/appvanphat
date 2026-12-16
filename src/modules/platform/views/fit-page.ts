import { useLayoutEffect, useRef, useState } from "react";

const FIT_SAFETY_BUFFER = 6;
const ROW_BASE = 49;
const ROW_CONTENT = 21;
const MIN_PAD_Y = 10;
const MAX_PAD_Y = 16;
const MIN_ROWS = 8;
const MAX_ROWS = 30;
const THEAD_FALLBACK = 37;
const FALLBACK = { pageSize: 14, padY: 12 };

export function computeFit(
  availH: number,
  theadH: number,
): { pageSize: number; padY: number } {
  const avail = availH - theadH - FIT_SAFETY_BUFFER;
  if (avail <= 0) return { pageSize: MIN_ROWS, padY: 0 };
  const pageSize = Math.min(
    MAX_ROWS,
    Math.max(MIN_ROWS, Math.floor(avail / ROW_BASE)),
  );
  const rawPad = (avail / pageSize - ROW_CONTENT - 1) / 2;
  return { pageSize, padY: Math.min(MAX_PAD_Y, Math.max(MIN_PAD_Y, rawPad)) };
}

type FitRow = { content: number; detail: boolean };

export function fitRows(
  availH: number,
  theadH: number,
  rows: readonly FitRow[],
  _previousPageSize?: number,
): { pageSize: number; padY: number } {
  const avail = availH - theadH - FIT_SAFETY_BUFFER;
  if (avail <= 0) return { pageSize: MIN_ROWS, padY: 0 };
  const detailRows = rows.filter((row) => row.detail);
  const contents = rows
    .filter((row) => !row.detail && row.content > 0 && row.content < 80)
    .map((row) => row.content);
  const detailContent = detailRows.reduce((sum, row) => sum + row.content, 0);
  const detailMinHeight = detailRows.reduce(
    (sum, row) => sum + Math.max(ROW_BASE, row.content + 2 * MIN_PAD_Y),
    0,
  );
  const usable = Math.max(0, avail - detailMinHeight);
  const minRowStep = (c: number) => Math.max(ROW_BASE, c + 2 * MIN_PAD_Y);
  const avgStep =
    contents.length > 0
      ? contents.reduce((s, c) => s + minRowStep(c), 0) / contents.length
      : ROW_BASE;
  const minPage = detailRows.length > 0 ? 1 : MIN_ROWS;
  const pageSize = Math.min(
    MAX_ROWS,
    Math.max(minPage, Math.floor(usable / avgStep)),
  );
  const totalSlots = pageSize + detailRows.length;
  const avgContent =
    contents.length > 0
      ? contents.reduce((s, c) => s + c, 0) / contents.length
      : ROW_CONTENT;
  const totalContent = detailContent + avgContent * pageSize;
  const rawPad = (avail - totalContent) / (2 * Math.max(1, totalSlots));
  const padY = Math.min(MAX_PAD_Y, Math.max(MIN_PAD_Y, rawPad));
  return { pageSize, padY };
}

export function useFitPagination(active: boolean, watch = "") {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState(FALLBACK);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!active || !el) return;
    let raf = 0;
    const fitOnce = () => {
      const table = el.querySelector("table");
      const theadH =
        table?.tHead?.getBoundingClientRect().height || THEAD_FALLBACK;
      const body = table?.tBodies[0];
      const rows: FitRow[] = body
        ? [...body.rows].map((row) => {
            const cell = row.querySelector("td");
            const livePad = cell
              ? Number.parseFloat(getComputedStyle(cell).paddingTop) || 0
              : 0;
            return {
              content: row.getBoundingClientRect().height - 2 * livePad,
              detail:
                row.querySelector("table") !== null ||
                row.hasAttribute("data-detail"),
            };
          })
        : [];
      const next = fitRows(el.clientHeight, theadH, rows, fit.pageSize);
      setFit((prev) =>
        prev.pageSize === next.pageSize && Math.abs(prev.padY - next.padY) < 0.1
          ? prev
          : next,
      );
    };
    fitOnce();
    const schedule = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(fitOnce);
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    const table = el.querySelector("table");
    if (table) ro.observe(table);
    window.addEventListener("resize", schedule);
    if (document.fonts?.ready) void document.fonts.ready.then(schedule);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(raf);
    };
  }, [active, watch, fit.pageSize, fit.padY]);

  return { wrapRef, pageSize: fit.pageSize, padY: fit.padY };
}
