import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
  denyPrices: false,
}));

vi.mock("../../access/public.ts", async () => {
  const actual = await vi.importActual<typeof import("../../access/public.ts")>(
    "../../access/public.ts",
  );
  return {
    ...actual,
    resolveEmployeeSession: async () => holders.session,
    can: (
      ...args: Parameters<typeof actual.can>
    ): ReturnType<typeof actual.can> => {
      if (holders.denyPrices && args[1] === "see_supplier_prices_and_payables")
        return "deny";
      return actual.can(...args);
    },
  };
});

import { purchaseBoard, purchaseScreen } from "./board.ts";

describe("purchase screen price gate enforcement", () => {
  let env: Env;

  beforeEach(() => {
    ({ env } = freshDatabase("v3-purchase-gate-"));
    holders.denyPrices = false;
    holders.session = {
      actor: { userId: "user-director", phone: null, name: "director" },
      role: "director",
      employeeId: "employee-director",
    };
  });

  const get = (path: string): Request => new Request(`http://local${path}`);

  it("denies the shared screen read when the price action is denied, exactly like the legacy board", async () => {
    expect((await purchaseBoard(env, get("/api/purchase/board"))).status).toBe(
      200,
    );
    expect(
      (await purchaseScreen(env, get("/api/purchase/screen"))).status,
    ).toBe(200);

    holders.denyPrices = true;
    expect((await purchaseBoard(env, get("/api/purchase/board"))).status).toBe(
      403,
    );
    expect(
      (await purchaseScreen(env, get("/api/purchase/screen"))).status,
    ).toBe(403);
  });
});
