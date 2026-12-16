import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import {
  cancelTransferRecord,
  createTransferRecord,
  hoChiMinhMonth,
} from "../../cash/public.ts";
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

import { cancelTransfer, createTransfer } from "./transfers.ts";

function signIn(role: Role, employeeId = `employee-${role}`): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId,
  };
}

function req(body?: unknown, method = "POST"): Request {
  return new Request("http://local/api/money/transfers", {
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
    transfer?: {
      id: string;
      code: string;
      fromAccount: string;
      toAccount: string;
      unit: string;
      amount: number;
      state: string;
    };
  };
}

describe("money transfer service", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-transfers-"));
    db.exec("pragma foreign_keys = on");
  });

  it("refuses a transfer between one account and posts one between two distinct accounts", async () => {
    signIn("accountant");
    const sameAccount = await readJson(
      await createTransfer(
        env,
        req({
          fromAccount: "cash",
          toAccount: "cash",
          unit: "van_phat",
          amount: 100_000,
        }),
      ),
    );
    expect(sameAccount.status).toBe(400);
    expect(sameAccount.error).toBe("invalid_counter_account");
    const afterRefusal = db
      .prepare("select count(*) as n from cash_transfer")
      .get() as { n: number };
    expect(Number(afterRefusal.n)).toBe(0);

    const posted = await readJson(
      await createTransfer(
        env,
        req({
          fromAccount: "cash",
          toAccount: "sacom",
          unit: "van_phat",
          amount: 100_000,
        }),
      ),
    );
    expect(posted.status).toBe(201);
    expect(posted.transfer?.state).toBe("posted");
    expect(posted.transfer?.fromAccount).not.toBe(posted.transfer?.toAccount);
    const afterPost = db
      .prepare("select count(*) as n from cash_transfer")
      .get() as { n: number };
    expect(Number(afterPost.n)).toBe(1);
  });

  it("refuses transfer create and cancel in a settled blowing month", async () => {
    signIn("accountant");
    const posted = await readJson(
      await createTransfer(
        env,
        req({
          fromAccount: "cash",
          toAccount: "sacom",
          unit: "blowing_machine",
          amount: 100_000,
        }),
      ),
    );
    expect(posted.status).toBe(201);
    const month = hoChiMinhMonth(new Date());
    db.exec(
      "insert into blowing_month_close (month, revenue, cost, result, vp_share, tn_share, closed_by, closed_at) values " +
        `('${month}', 0, 0, 0, 0, 0, 'employee-director', ${Math.floor(Date.now() / 1000)})`,
    );

    const created = await readJson(
      await createTransfer(
        env,
        req({
          fromAccount: "sacom",
          toAccount: "acb",
          unit: "blowing_machine",
          amount: 200_000,
        }),
      ),
    );
    expect(created).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    const cancelled = await readJson(
      await cancelTransfer(
        env,
        req({ reason: "sau chot" }),
        posted.transfer!.id,
      ),
    );
    expect(cancelled).toMatchObject({
      status: 400,
      error: "settled_month_locked",
    });
    expect(
      db
        .prepare("select state from cash_transfer where id = ?")
        .get(posted.transfer!.id),
    ).toEqual({ state: "posted" });
    expect(
      db.prepare("select count(*) as total from cash_transfer").get(),
    ).toEqual({ total: 1 });
  });

  it("stale concurrent cancel fails cleanly and logs one reversal (X-42b68cc856)", async () => {
    signIn("accountant");
    const actor = holders.session!.actor;
    const created = await createTransferRecord(
      env,
      actor,
      {
        fromAccount: "cash",
        toAccount: "sacom",
        unit: "van_phat",
        amount: 100_000,
        note: null,
        createdBy: holders.session!.employeeId,
      },
      new Date(),
    );
    const results = await Promise.allSettled([
      cancelTransferRecord(env, actor, created.id, "posted", "huy lan 1"),
      cancelTransferRecord(env, actor, created.id, "posted", "huy lan 2"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(rejected.reason).toMatchObject({
        code: "invalid_voucher_state",
      });
    }
    const logs = db
      .prepare(
        "select before, after from change_log where entity = 'cash_transfer' and entity_id = ? and after = 'cancel'",
      )
      .all(created.id);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toEqual({ before: "posted", after: "cancel" });
    expect(
      db
        .prepare("select state from cash_transfer where id = ?")
        .get(created.id),
    ).toEqual({ state: "cancel" });
  });
});
