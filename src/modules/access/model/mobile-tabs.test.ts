import { describe, expect, it } from "vitest";

import { mobileTabsFor } from "./mobile-tabs.ts";
import { SCREEN_ACCESS } from "./roles.ts";
import { ROLE_CODES } from "./roles.ts";
import type { Role, ScreenCode } from "./roles.ts";

const SCREENS: readonly ScreenCode[] = [
  "catalog",
  "quotations",
  "sales",
  "purchase",
  "inventory",
  "delivery",
  "production",
  "money",
  "blowing",
];

function screensFor(role: Role): ScreenCode[] {
  return SCREENS.filter((screen) => SCREEN_ACCESS[screen].includes(role));
}

describe("mobile bottom navigation RBAC", () => {
  it("director gets overview, approve, production, more in order", () => {
    expect(mobileTabsFor("director", screensFor("director"))).toEqual([
      "overview",
      "approve",
      "production",
      "more",
    ]);
  });

  it("non-directors never see approve", () => {
    for (const role of ROLE_CODES) {
      if (role === "director") continue;
      expect(mobileTabsFor(role, screensFor(role))).not.toContain("approve");
    }
  });

  it("sales has no production tab and only overview/more", () => {
    expect(mobileTabsFor("sales", screensFor("sales"))).toEqual([
      "overview",
      "more",
    ]);
  });

  it("accountant and workshop_manager get production but not approve", () => {
    expect(mobileTabsFor("accountant", screensFor("accountant"))).toEqual([
      "overview",
      "production",
      "more",
    ]);
    expect(
      mobileTabsFor("workshop_manager", screensFor("workshop_manager")),
    ).toEqual(["overview", "production", "more"]);
  });

  it("never invents a tab when the screen is absent", () => {
    expect(mobileTabsFor("director", ["sales"])).toEqual(["overview", "more"]);
    expect(mobileTabsFor("workshop_manager", ["sales"])).toEqual([
      "overview",
      "more",
    ]);
  });
});
