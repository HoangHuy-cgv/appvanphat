import type { ActionCode } from "../model/permissions.ts";
import type { Role, ScreenCode } from "../model/roles.ts";

export type Me = {
  employee: { name: string; role: Role; roleLabel: string };
  screens: ScreenCode[];
  actions: ActionCode[];
};
