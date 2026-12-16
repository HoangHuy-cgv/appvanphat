import { MoneyError } from "./voucher.ts";

export const PAGE_DEFAULT = 20;
export const PAGE_MAX = 100;

export type PageQuery = { page: number; limit: number; offset: number };

export function parsePageQuery(search: URLSearchParams): PageQuery {
  const rawPage = search.get("page");
  const rawLimit = search.get("limit");
  const page = rawPage === null || rawPage === "" ? 1 : Number(rawPage);
  const limit =
    rawLimit === null || rawLimit === "" ? PAGE_DEFAULT : Number(rawLimit);
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > PAGE_MAX
  ) {
    throw new MoneyError(
      "invalid_page",
      `page ${String(rawPage)} limit ${String(rawLimit)} out of range`,
    );
  }
  return { page, limit, offset: (page - 1) * limit };
}

export function paginate<T>(
  rows: readonly T[],
  query: PageQuery,
): {
  rows: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
} {
  const total = rows.length;
  return {
    rows: rows.slice(query.offset, query.offset + query.limit),
    total,
    page: query.page,
    limit: query.limit,
    pages: Math.max(1, Math.ceil(total / query.limit)),
  };
}
