import { describe, expect, it } from "vitest";

import {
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
