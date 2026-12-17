import { expect, it } from "vitest";
import { rankFilmStockForWidth } from "./film-stock.ts";

it("ranks offcut >= target, exact, slit, then remaining stock", () => {
  const stock = [
    { id: "narrow", widthMm: 300, isOffcut: false },
    { id: "wide-slit", widthMm: 1000, isOffcut: false },
    { id: "exact", widthMm: 500, isOffcut: false },
    { id: "offcut-narrow", widthMm: 450, isOffcut: true },
    { id: "offcut-wider", widthMm: 620, isOffcut: true },
    { id: "offcut-fit", widthMm: 520, isOffcut: true },
    { id: "null-width", widthMm: null, isOffcut: false },
  ];

  const ranked = rankFilmStockForWidth(stock, 500);
  expect(ranked.map((item) => [item.id, item.priority])).toEqual([
    ["offcut-fit", "offcut"],
    ["offcut-wider", "offcut"],
    ["exact", "exact"],
    ["wide-slit", "slit"],
    ["narrow", "other"],
    ["offcut-narrow", "other"],
    ["null-width", "other"],
  ]);
});

it("marks all items as other when targetWidthMm is non-positive", () => {
  const stock = [
    { id: "a", widthMm: 500, isOffcut: true },
    { id: "b", widthMm: 500, isOffcut: false },
  ];
  expect(rankFilmStockForWidth(stock, 0).map((item) => item.priority)).toEqual([
    "other",
    "other",
  ]);
});

it("ranks quotation offcuts by closeness before exact and slittable regular film", () => {
  const stock = [
    { id: "slit", widthMm: 650, isOffcut: false },
    { id: "exact-roll", widthMm: 500, isOffcut: false },
    { id: "far", widthMm: 551, isOffcut: true },
    { id: "near-narrow", widthMm: 450, isOffcut: true },
    { id: "near-wide", widthMm: 520, isOffcut: true },
    { id: "exact-offcut", widthMm: 500, isOffcut: true },
  ];

  expect(
    rankFilmStockForWidth(stock, 500, "quotation").map(({ id, priority }) => [
      id,
      priority,
    ]),
  ).toEqual([
    ["exact-offcut", "offcut"],
    ["near-wide", "near_offcut"],
    ["near-narrow", "near_offcut"],
    ["exact-roll", "exact"],
    ["slit", "slit"],
    ["far", "other"],
  ]);
});
