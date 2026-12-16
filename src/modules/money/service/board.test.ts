import { DatabaseSync } from "node:sqlite";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { freshDatabase } from "../../../testing/db.ts";
import type { Role } from "../../access/public.ts";
import type { MoneyBoard } from "../../cash/public.ts";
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

import { moneyBoard } from "./board.ts";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

const request = () => new Request("http://local/api/money/board");

describe("GET /api/money/board", () => {
  let db: DatabaseSync;
  let env: Env;

  beforeEach(() => {
    ({ db, env } = freshDatabase("v3-money-board-"));
    db.exec(
      `insert into partner (id, code, name, name_key, is_customer, payment_mode, is_supplier, status, created_at, updated_at) values ` +
        `('c1', 'DT-00001', 'Khach A', 'khach a', 1, 'credit', 0, 'active', 1, 1)`,
    );
    db.exec(
      `insert into cash_voucher (id, code, kind, category, partner_id, account, unit, amount, state, created_by, created_at, updated_at) values ` +
        `('v1', 'PT-2611-001', 'receive', 'other', 'c1', 'sacom', 'van_phat', 900000, 'posted', 'employee-accountant', 1, 1), ` +
        `('v2', 'PC-2611-001', 'pay', 'operations', null, 'cash', 'blowing_machine', 200000, 'posted', 'employee-accountant', 2, 2), ` +
        `('v3', 'PT-2611-002', 'receive', 'other', null, 'acb', 'van_phat', 500000, 'draft', 'employee-accountant', 3, 3)`,
    );
    db.exec(
      `insert into cash_transfer (id, code, from_account, to_account, unit, amount, state, created_by, created_at, updated_at) values ` +
        `('t1', 'TR-2611-001', 'sacom', 'cash', 'van_phat', 300000, 'posted', 'employee-accountant', 4, 4), ` +
        `('t2', 'TR-2611-002', 'sacom', 'acb', 'van_phat', 100000, 'cancel', 'employee-accountant', 5, 5)`,
    );
  });

  it("refuses a role without the money desk", async () => {
    signIn("sales");
    expect((await moneyBoard(env, request())).status).toBe(403);
  });

  it("returns per-account totals from posted vouchers and posted transfers, and keeps the transfers", async () => {
    signIn("accountant");
    const response = await moneyBoard(env, request());
    expect(response.status).toBe(200);
    const body = (await response.json()) as MoneyBoard & {
      transfers: { id: string }[];
    };
    expect(body.accounts.items).toEqual([
      {
        account: "sacom",
        openingBalance: 0,
        inTotal: 900000,
        outTotal: 300000,
        balance: 600000,
      },
      {
        account: "acb",
        openingBalance: 0,
        inTotal: 0,
        outTotal: 0,
        balance: 0,
      },
      {
        account: "vietcom",
        openingBalance: 0,
        inTotal: 0,
        outTotal: 0,
        balance: 0,
      },
      {
        account: "cash",
        openingBalance: 0,
        inTotal: 300000,
        outTotal: 200000,
        balance: 100000,
      },
    ]);
    expect(body.accounts.total).toBe(700000);
    expect(body.transfers.map((transfer) => transfer.id).sort()).toEqual([
      "t1",
      "t2",
    ]);
  });

  it("returns an empty payable board until purchasing documents exist", async () => {
    signIn("director");
    const body = (await (
      await moneyBoard(env, request())
    ).json()) as MoneyBoard;
    expect(body.payables).toEqual({ total: 0, partners: [] });
  });
});
