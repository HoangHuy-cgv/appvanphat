import type { Role, ScreenCode } from "./roles.ts";

export type MobileTabId = "overview" | "approve" | "production" | "more";

export function mobileTabsFor(
  role: Role,
  screens: readonly ScreenCode[],
): MobileTabId[] {
  const tabs: MobileTabId[] = ["overview"];
  if (role === "director" && screens.includes("money")) tabs.push("approve");
  if (screens.includes("production")) tabs.push("production");
  tabs.push("more");
  return tabs;
}
