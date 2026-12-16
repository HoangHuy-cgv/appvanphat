import { useCallback, useState } from "react";
import { useSearchParams } from "react-router";

import { getPageItems } from "./Pagination.tsx";
import { useFitPagination } from "./fit-page.ts";

export function parsePageParam(raw: string | null): number {
  if (raw === null || !/^[1-9]\d*$/.test(raw)) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function nextPageSearchParams(
  prev: URLSearchParams,
  page: number,
): URLSearchParams {
  const next = new URLSearchParams(prev);
  if (page <= 1) {
    next.delete("page");
  } else {
    next.set("page", String(page));
  }
  return next;
}

export function matchesQuery(
  query: string,
  values: (string | null | undefined)[],
): boolean {
  const q = query.trim().toLowerCase();
  if (q === "") return true;
  return values.some((value) => value?.toLowerCase().includes(q) ?? false);
}

export function useTablePage(rowCount: number, query: string) {
  const [params, setParams] = useSearchParams();
  const rawUrlPage = parsePageParam(params.get("page"));
  const [tracked, setTracked] = useState<{
    query: string;
    staleUrlPage: number | null;
  }>({
    query,
    staleUrlPage: null,
  });
  if (tracked.query !== query) {
    setTracked({ query, staleUrlPage: rawUrlPage > 1 ? rawUrlPage : null });
  }
  const activePage =
    tracked.staleUrlPage !== null && rawUrlPage === tracked.staleUrlPage
      ? 1
      : rawUrlPage;

  const { wrapRef, pageSize, padY } = useFitPagination(
    true,
    `${query}:${rowCount}`,
  );
  const pageCount = Math.max(1, Math.ceil(rowCount / pageSize));
  const safePage = Math.min(activePage, pageCount);
  const start = (safePage - 1) * pageSize;

  const setPage = useCallback(
    (next: number) => {
      const clamped = Math.max(1, Math.min(next, pageCount));
      setTracked({ query, staleUrlPage: null });
      setParams((prev) => nextPageSearchParams(prev, clamped), {
        replace: true,
      });
    },
    [pageCount, query, setParams],
  );

  return {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems: getPageItems(safePage, pageCount),
  };
}
