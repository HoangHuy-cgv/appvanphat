import type { ScreenCode } from "../model/roles.ts";
import type { Me } from "./me.ts";

export const SCREEN_PATH: Partial<Record<ScreenCode, string>> = {
  catalog: "/catalog",
  quotations: "/quotations",
  sales: "/sales",
  purchase: "/purchase",
  inventory: "/inventory",
  delivery: "/delivery",
  production: "/production",
  money: "/money",
  blowing: "/blowing",
};

export function defaultScreenPath(me: Me): string | undefined {
  const targetScreen = me.screens.includes("sales")
    ? "sales"
    : me.screens.find((screen) => SCREEN_PATH[screen] !== undefined);
  return targetScreen === undefined ? undefined : SCREEN_PATH[targetScreen];
}
