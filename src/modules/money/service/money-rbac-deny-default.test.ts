import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
  level: "allow" as "allow" | "deny" | "scoped",
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return {
    ...actual,
    sessionFor: async () => holders.session,
    permissionLevel: () => holders.level,
  };
});

import { moneyBoard } from "./board.ts";
import {
  listOpeningBalancesRoute,
  setOpeningBalanceRoute,
} from "./opening-balances.ts";
import { createCashRefund, listRefundTargetsRoute } from "./refunds.ts";
import { cancelTransfer, createTransfer, listTransfers } from "./transfers.ts";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

const transferBody = {
  fromAccount: "cash",
  toAccount: "sacom",
  unit: "van_phat",
  amount: 100_000,
};

function req(url: string, body?: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("money RBAC deny-by-default (SEC-08)", () => {
  let env: Env;

  beforeEach(() => {
    ({ env } = freshDatabase("v3-money-sec08-"));
    signIn("accountant");
  });

  it("denies a future scoped level on every money gate", async () => {
    holders.level = "scoped";
    await expect(
      moneyBoard(env, new Request("http://local/api/money/board")).then(
        (r) => r.status,
      ),
    ).resolves.toBe(403);
    await expect(
      listTransfers(env, new Request("http://local/api/money/transfers")).then(
        (r) => r.status,
      ),
    ).resolves.toBe(403);
    await expect(
      listOpeningBalancesRoute(
        env,
        new Request("http://local/api/money/opening-balances"),
      ).then((r) => r.status),
    ).resolves.toBe(403);
    await expect(
      setOpeningBalanceRoute(
        env,
        req("http://local/api/money/opening-balances/cash", { amount: 10 }),
        "cash",
      ).then((r) => r.status),
    ).resolves.toBe(403);
    await expect(
      createTransfer(
        env,
        req("http://local/api/money/transfers", transferBody),
      ).then((r) => r.status),
    ).resolves.toBe(403);
    await expect(
      cancelTransfer(
        env,
        req("http://local/api/money/transfers/x", { reason: "sai" }),
        "x",
      ).then((r) => r.status),
    ).resolves.toBe(403);
    await expect(
      listRefundTargetsRoute(
        env,
        new Request("http://local/api/money/refund-targets?partnerId=c1"),
      ).then((r) => r.status),
    ).resolves.toBe(403);
    await expect(
      createCashRefund(
        env,
        req("http://local/api/money/refunds", { partnerId: "c1" }),
      ).then((r) => r.status),
    ).resolves.toBe(403);
  });

  it("keeps deny denied and allow passing the gate", async () => {
    holders.level = "deny";
    await expect(
      moneyBoard(env, new Request("http://local/api/money/board")).then(
        (r) => r.status,
      ),
    ).resolves.toBe(403);
    await expect(
      createTransfer(
        env,
        req("http://local/api/money/transfers", transferBody),
      ).then((r) => r.status),
    ).resolves.toBe(403);

    holders.level = "allow";
    await expect(
      moneyBoard(env, new Request("http://local/api/money/board")).then(
        (r) => r.status,
      ),
    ).resolves.toBe(200);
    await expect(
      listTransfers(env, new Request("http://local/api/money/transfers")).then(
        (r) => r.status,
      ),
    ).resolves.toBe(200);
    await expect(
      createTransfer(
        env,
        req("http://local/api/money/transfers", transferBody),
      ).then((r) => r.status),
    ).resolves.toBe(201);
  });

  it("leaves no allow-list check behind in money service gates", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const dir = new URL(".", import.meta.url).pathname;
    const offenders = readdirSync(dir)
      .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
      .filter((file) =>
        readFileSync(join(dir, file), "utf8").includes('=== "deny"'),
      );
    expect(offenders).toEqual([]);
  });
});
