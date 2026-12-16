import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { Actor, Env } from "../../platform/public.ts";

const holders = vi.hoisted(() => ({
  session: null as { actor: Actor; role: Role; employeeId: string } | null,
}));

vi.mock("./session.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./session.ts")>("./session.ts");
  return {
    ...actual,
    sessionFor: async () => holders.session,
  };
});

import {
  listOpeningBalancesRoute,
  setOpeningBalanceRoute,
} from "./opening-balances.ts";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function req(body?: unknown, method = "PUT"): Request {
  return new Request("http://local/api/money/opening-balances/sacom", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function readJson(response: Response) {
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...(data as object) } as {
    status: number;
    error?: string;
    opening?: { account: string; openingBalance: number };
    openings?: Record<string, number>;
  };
}

describe("money opening balance service", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-opening-"));
  });

  it("starts every account at zero from the migration seed", async () => {
    signIn("accountant");
    const listed = await readJson(
      await listOpeningBalancesRoute(
        env,
        new Request("http://local/api/money/opening-balances"),
      ),
    );
    expect(listed).toMatchObject({
      status: 200,
      openings: { sacom: 0, acb: 0, vietcom: 0, cash: 0 },
    });
  });

  it("stores a set opening balance and writes one change_log row", async () => {
    signIn("accountant");
    const stored = await readJson(
      await setOpeningBalanceRoute(
        env,
        req({ amount: 250000, reason: "Số dư đầu kỳ" }),
        "sacom",
      ),
    );
    expect(stored).toMatchObject({
      status: 200,
      opening: { account: "sacom", openingBalance: 250000 },
    });
    expect(
      db
        .prepare(
          "select opening_balance as openingBalance from account_opening_balance where account = 'sacom'",
        )
        .get(),
    ).toEqual({
      openingBalance: 250000,
    });
    const changes = db
      .prepare(
        "select field, before, after from change_log where entity = 'account_opening_balance' and entity_id = 'sacom' order by id",
      )
      .all() as { field: string; before: string; after: string }[];
    expect(changes).toEqual([
      { field: "opening_balance", before: "0", after: "250000" },
    ]);

    const relisted = await readJson(
      await listOpeningBalancesRoute(
        env,
        new Request("http://local/api/money/opening-balances"),
      ),
    );
    expect(relisted.openings?.sacom).toBe(250000);
  });

  it("refuses a negative or fractional opening balance with invalid_opening_balance", async () => {
    signIn("director");
    for (const amount of [-1, 1.5, "nhieu"]) {
      const refused = await readJson(
        await setOpeningBalanceRoute(env, req({ amount }), "cash"),
      );
      expect(refused).toMatchObject({
        status: 400,
        error: "invalid_opening_balance",
      });
    }
    expect(
      db
        .prepare(
          "select opening_balance as openingBalance from account_opening_balance where account = 'cash'",
        )
        .get(),
    ).toEqual({
      openingBalance: 0,
    });
    expect(
      db.prepare("select count(*) as total from change_log").get(),
    ).toEqual({ total: 0 });
  });

  it("refuses an unknown account and a sales role", async () => {
    signIn("director");
    const unknown = await readJson(
      await setOpeningBalanceRoute(env, req({ amount: 10 }), "mars"),
    );
    expect(unknown).toMatchObject({ status: 400, error: "invalid_account" });

    signIn("sales");
    const denied = await readJson(
      await setOpeningBalanceRoute(env, req({ amount: 10 }), "cash"),
    );
    expect(denied.status).toBe(403);
    expect(
      db
        .prepare(
          "select count(*) as total from account_opening_balance where opening_balance <> 0",
        )
        .get(),
    ).toEqual({ total: 0 });
  });
});
