import { describe, expect, it } from "vitest";

import { PAGE_DEFAULT, PAGE_MAX, paginate, parsePageQuery } from "./page.ts";

describe("money page query", () => {
  it("defaults to the first page and the default limit", () => {
    expect(parsePageQuery(new URLSearchParams())).toEqual({
      page: 1,
      limit: PAGE_DEFAULT,
      offset: 0,
    });
  });

  it("reads a valid page and limit and computes the offset", () => {
    expect(parsePageQuery(new URLSearchParams("page=3&limit=10"))).toEqual({
      page: 3,
      limit: 10,
      offset: 20,
    });
  });

  it("refuses a non-integer, a zero page, and a limit above the cap", () => {
    for (const search of [
      "page=0",
      "page=1.5",
      "limit=0",
      `limit=${String(PAGE_MAX + 1)}`,
    ]) {
      expect(() => parsePageQuery(new URLSearchParams(search))).toThrow(
        expect.objectContaining({ name: "MoneyError", code: "invalid_page" }),
      );
    }
  });

  it("keeps one page for an empty result", () => {
    expect(
      paginate([], parsePageQuery(new URLSearchParams("page=1&limit=20"))),
    ).toEqual({
      rows: [],
      total: 0,
      page: 1,
      limit: 20,
      pages: 1,
    });
  });

  it("returns the requested slice and the page count", () => {
    expect(
      paginate(
        [1, 2, 3, 4, 5],
        parsePageQuery(new URLSearchParams("page=2&limit=2")),
      ),
    ).toEqual({
      rows: [3, 4],
      total: 5,
      page: 2,
      limit: 2,
      pages: 3,
    });
  });
});
