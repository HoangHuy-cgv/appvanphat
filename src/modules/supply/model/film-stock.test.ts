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

it("ranks quotation offcuts in the +30/-20mm band with wider before narrower", () => {
  const stock = [
    { id: "slit", widthMm: 650, isOffcut: false },
    { id: "exact-roll", widthMm: 500, isOffcut: false },
    { id: "too-wide", widthMm: 531, isOffcut: true },
    { id: "too-narrow", widthMm: 479, isOffcut: true },
    { id: "narrow-20", widthMm: 480, isOffcut: true },
    { id: "narrow-10", widthMm: 490, isOffcut: true },
    { id: "wide-30", widthMm: 530, isOffcut: true },
    { id: "wide-20", widthMm: 520, isOffcut: true },
    { id: "wide-10", widthMm: 510, isOffcut: true },
    { id: "exact-offcut", widthMm: 500, isOffcut: true },
  ];

  expect(
    rankFilmStockForWidth(stock, 500, "quotation").map(({ id, priority }) => [
      id,
      priority,
    ]),
  ).toEqual([
    ["exact-offcut", "offcut"],
    ["wide-10", "near_offcut"],
    ["wide-20", "near_offcut"],
    ["wide-30", "near_offcut"],
    ["narrow-10", "near_offcut"],
    ["narrow-20", "near_offcut"],
    ["exact-roll", "exact"],
    ["slit", "slit"],
    ["too-wide", "other"],
    ["too-narrow", "other"],
  ]);
});

it("keeps original order for equal-width near offcuts", () => {
  const stock = [
    { id: "first-wide", widthMm: 320, isOffcut: true },
    { id: "second-wide", widthMm: 320, isOffcut: true },
  ];

  expect(
    rankFilmStockForWidth(stock, 300, "quotation").map((item) => item.id),
  ).toEqual(["first-wide", "second-wide"]);
});
