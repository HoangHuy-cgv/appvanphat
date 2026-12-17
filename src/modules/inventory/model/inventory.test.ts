import { describe, expect, it } from "vitest";

import {
  matchesStockSearch,
  resolveInventoryGroup,
  resolveInventoryView,
  VAN_PHAT_STOCK_TABS,
} from "./inventory.ts";

describe("warehouse tabs", () => {
  it("shows five van phat tabs in operations order", () => {
    expect([...VAN_PHAT_STOCK_TABS]).toEqual([
      "printed_film",
      "plain_film",
      "supplies",
      "pouch_ngcs",
    ]);
  });

  it("honours the scrap view for every role; the sale panel stays action-gated", () => {
    expect(resolveInventoryView(new URLSearchParams("view=scrap"))).toBe(
      "scrap",
    );
    expect(resolveInventoryView(new URLSearchParams(""))).toBe("stock");
    expect(
      resolveInventoryGroup(
        new URLSearchParams("view=scrap"),
        "van_phat",
        "scrap",
      ),
    ).toBe("scrap");
  });

  it("defaults to the printed-film tab", () => {
    expect(
      resolveInventoryGroup(new URLSearchParams(""), "van_phat", "stock"),
    ).toBe("printed_film");
    expect(
      resolveInventoryGroup(
        new URLSearchParams("group=supplies"),
        "van_phat",
        "stock",
      ),
    ).toBe("supplies");
  });

  it("keeps the blowing-machine scope on its own group", () => {
    expect(
      resolveInventoryGroup(
        new URLSearchParams(""),
        "blowing_machine",
        "stock",
      ),
    ).toBe("blowing_machine");
  });
});

describe("matchesStockSearch", () => {
  const rolls = [
    {
      name: "Màng PET trong",
      fullName: "Màng PET trong suốt",
      code: "NVL-01",
      widthMm: 300,
      thicknessMic: 12,
      isOffcut: true,
    },
    {
      name: "Màng PET mờ",
      code: "NVL-02",
      widthMm: 325,
      thicknessMic: 12,
      isOffcut: true,
    },
    {
      name: "Màng PE sữa",
      code: "NVL-03",
      widthMm: 285,
      thicknessMic: 60,
      isOffcut: true,
    },
    {
      name: "Màng PET nguyên",
      code: "NVL-04",
      widthMm: 620,
      thicknessMic: 12,
      isOffcut: false,
    },
    {
      name: "Keo ghép 2TP",
      code: "NVL-05",
      widthMm: null,
      thicknessMic: null,
      isOffcut: false,
    },
  ];

  const findNames = (query: string) =>
    rolls
      .filter((row) => matchesStockSearch(row, query))
      .map((row) => row.name);

  it("returns every row for blank or whitespace queries", () => {
    expect(findNames("")).toHaveLength(rolls.length);
    expect(findNames("   ")).toHaveLength(rolls.length);
  });

  it("matches multi-token material, width, and thickness queries", () => {
    expect(findNames("PET 300")).toEqual(["Màng PET trong"]);
    expect(findNames("PET 300mm")).toEqual(["Màng PET trong"]);
    expect(findNames("PET 300 mm")).toEqual(["Màng PET trong"]);
    expect(findNames("PE 285")).toEqual(["Màng PE sữa"]);
    expect(findNames("12mic")).toEqual([
      "Màng PET trong",
      "Màng PET mờ",
      "Màng PET nguyên",
    ]);
    expect(findNames("PET 12 mic")).toEqual([
      "Màng PET trong",
      "Màng PET mờ",
      "Màng PET nguyên",
    ]);
    expect(findNames("60µm")).toEqual(["Màng PE sữa"]);
    expect(findNames("60um")).toEqual(["Màng PE sữa"]);
    expect(findNames("300")).toEqual(["Màng PET trong"]);
    expect(findNames("12")).toEqual([
      "Màng PET trong",
      "Màng PET mờ",
      "Màng PET nguyên",
    ]);
  });

  it("supports width ranges, nearby width bands, accent folding, and offcut text", () => {
    expect(findNames("PET 280-330")).toEqual(["Màng PET trong", "Màng PET mờ"]);
    expect(findNames("330-280mm")).toEqual([
      "Màng PET trong",
      "Màng PET mờ",
      "Màng PE sữa",
    ]);
    expect(findNames("~300")).toEqual([
      "Màng PET trong",
      "Màng PET mờ",
      "Màng PE sữa",
    ]);
    expect(findNames("PET ~300mm")).toEqual(["Màng PET trong", "Màng PET mờ"]);
    expect(findNames("mang pe sua cuon du")).toEqual(["Màng PE sữa"]);
    expect(findNames("NVL-05")).toEqual(["Keo ghép 2TP"]);
    expect(findNames("PET 999")).toEqual([]);
  });
});
