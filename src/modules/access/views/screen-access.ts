import type { ScreenCode } from "../model/roles.ts";
import { readMe } from "./me-cache.ts";
import type { Me } from "./me.ts";

export async function readScreenMe(screen: ScreenCode): Promise<Me | null> {
  const me = await readMe();
  return me.screens.includes(screen) ? me : null;
}
