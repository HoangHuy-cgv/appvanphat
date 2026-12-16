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

import { setOpeningBalanceRoute } from "./opening-balances.ts";
import { parseSupplierAllocations } from "./payables.ts";
import { MoneyError } from "../../cash/public.ts";
import { parseFilmSaleAllocations } from "./voucher-allocations.ts";
import { createCashReceiptVoucher } from "./vouchers.ts";
import { createBlowingPayout } from "./blowing-payout.ts";
import { createCashRefund } from "./refunds.ts";
import { createTransfer } from "./transfers.ts";

function signIn(role: Role): void {
  holders.session = {
    actor: { userId: `user-${role}`, phone: null, name: role },
    role,
    employeeId: `employee-${role}`,
  };
}

function rawRequest(path: string, body: string | null): Request {
  return new Request(`http://local${path}`, {
    method: "POST",
    headers: body === null ? {} : { "content-type": "application/json" },
    body,
  });
}

function jsonRequest(path: string, body: unknown): Request {
  return rawRequest(path, JSON.stringify(body));
}

type Answer = { status: number; error?: string; [key: string]: unknown };

async function answered(response: Response): Promise<Answer> {
  const body = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  return { status: response.status, ...body };
}

let env: Env;

beforeEach(() => {
  ({ env } = freshDatabase("v3-money-codec-"));
  signIn("accountant");
});

async function postMoney(path: string, body: string | null): Promise<Response> {
  const request = rawRequest(path, body);
  switch (path) {
    case "/api/money/transfers":
      return createTransfer(env, request);
    case "/api/money/vouchers":
      return createCashReceiptVoucher(env, request);
    case "/api/money/refunds":
      return createCashRefund(env, request);
    case "/api/money/blowing/payouts":
      return createBlowingPayout(env, request);
    default:
      throw new Error(`no money handler for ${path}`);
  }
}

describe("money write boundaries reject malformed shapes uniformly", () => {
  it.each([
    ["transfer", "/api/money/transfers"],
    ["receipt voucher", "/api/money/vouchers"],
    ["refund", "/api/money/refunds"],
    ["blowing payout", "/api/money/blowing/payouts"],
  ])("%s refuses malformed JSON with invalid_body", async (_label, path) => {
    const response = await answered(await postMoney(path, "{oops"));
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it.each([
    ["transfer", "/api/money/transfers"],
    ["receipt voucher", "/api/money/vouchers"],
    ["refund", "/api/money/refunds"],
    ["blowing payout", "/api/money/blowing/payouts"],
  ])("%s refuses an array body with invalid_body", async (_label, path) => {
    const response = await answered(await postMoney(path, "[]"));
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it("transfer refuses a numeric body with invalid_body", async () => {
    const response = await answered(
      await postMoney("/api/money/transfers", "123"),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });
});

describe("transfer amount rejects non-finite and non-positive input", () => {
  const legs = { fromAccount: "cash", toAccount: "sacom" };

  it("refuses the same account on both legs", async () => {
    const response = await answered(
      await createTransfer(
        env,
        jsonRequest("/api/money/transfers", {
          fromAccount: "cash",
          toAccount: "cash",
          amount: 100,
        }),
      ),
    );
    expect(response).toMatchObject({
      status: 400,
      error: "invalid_counter_account",
    });
  });

  it.each([
    ["overflow literal", 1e400],
    ["negative", -5],
    ["zero", 0],
    ["fraction", 12.5],
    ["text", "abc"],
    ["boolean", true],
    ["missing", undefined],
  ])(
    "refuses %s amounts with invalid_voucher_amount",
    async (_label, amount) => {
      const response = await answered(
        await createTransfer(
          env,
          jsonRequest("/api/money/transfers", { ...legs, amount }),
        ),
      );
      expect(response).toMatchObject({
        status: 400,
        error: "invalid_voucher_amount",
      });
    },
  );
});

describe("allocation amounts share the codec rule", () => {
  function allocationError(fn: () => unknown): string {
    try {
      fn();
    } catch (error) {
      expect(error).toBeInstanceOf(MoneyError);
      return (error as MoneyError).code;
    }
    throw new Error("expected an allocation refusal");
  }

  it("accepts a numeric string film allocation like the voucher amount", () => {
    expect(
      parseFilmSaleAllocations({
        allocations: [
          {
            referenceType: "film_sale",
            referenceId: "sale-1",
            allocatedAmount: "100",
          },
        ],
      }),
    ).toEqual([
      {
        referenceType: "film_sale",
        referenceId: "sale-1",
        allocatedAmount: 100,
      },
    ]);
  });

  it("accepts a numeric string supplier allocation like the voucher amount", () => {
    expect(
      parseSupplierAllocations({
        allocations: [
          {
            referenceType: "purchase_order",
            referenceId: "po-1",
            allocatedAmount: "2500",
          },
        ],
      }),
    ).toEqual([
      {
        referenceType: "purchase_order",
        referenceId: "po-1",
        allocatedAmount: 2500,
      },
    ]);
  });

  it.each([[1e400], [-5], [0], [12.5], ["abc"], [true]])(
    "refuses %p film allocation amounts with invalid_voucher_amount",
    (amount) => {
      expect(
        allocationError(() =>
          parseFilmSaleAllocations({
            allocations: [
              {
                referenceType: "film_sale",
                referenceId: "sale-1",
                allocatedAmount: amount,
              },
            ],
          }),
        ),
      ).toBe("invalid_voucher_amount");
    },
  );
});

describe("opening balance amount rejects bad input", () => {
  it("refuses malformed JSON with invalid_body", async () => {
    const response = await answered(
      await setOpeningBalanceRoute(
        env,
        rawRequest("/api/money/opening-balances/cash", "{oops"),
        "cash",
      ),
    );
    expect(response).toMatchObject({ status: 400, error: "invalid_body" });
  });

  it.each([
    ["negative", -1],
    ["fraction", 1.5],
    ["overflow", 1e400],
    ["text", "abc"],
    ["boolean", false],
    ["empty string", ""],
    ["blank string", "   "],
  ])(
    "refuses %s amounts with invalid_opening_balance",
    async (_label, amount) => {
      const response = await answered(
        await setOpeningBalanceRoute(
          env,
          jsonRequest("/api/money/opening-balances/cash", { amount }),
          "cash",
        ),
      );
      expect(response).toMatchObject({
        status: 400,
        error: "invalid_opening_balance",
      });
    },
  );

  it("accepts a zero opening balance", async () => {
    const response = await answered(
      await setOpeningBalanceRoute(
        env,
        jsonRequest("/api/money/opening-balances/cash", { amount: 0 }),
        "cash",
      ),
    );
    expect(response.status).toBe(200);
  });
});
