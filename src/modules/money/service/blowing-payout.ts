import { readPartner } from "../../catalog/public.ts";
import type { Env } from "../../platform/public.ts";
import {
  createVoucherRecord,
  initialVoucherState,
  listLiveBlowingSettlementRows,
  MoneyError,
  ownerOfPartner,
  ownerShare,
  parseAccount,
  parseOwner,
  parseVoucherAmount,
  readCloseRow,
  settlementEvent,
  settlementNote,
  settlementOf,
  type SettlementRow,
} from "../../cash/public.ts";
import { isInputError, readBody, textOrNull } from "../../platform/public.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { isMonth } from "./blowing-close.ts";
import { buildVoucherView, moneyFail } from "./vouchers.ts";

export async function createBlowingPayout(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();

  try {
    const raw = await readBody(request);
    const rawMonth = raw.month;
    const month = isMonth(rawMonth) ? rawMonth.trim() : null;
    if (month === null) {
      throw new MoneyError(
        "invalid_month",
        `${String(rawMonth)} is not a YYYY-MM month`,
      );
    }
    const owner = parseOwner(raw.owner);
    const amount = parseVoucherAmount(raw.amount);
    const account = parseAccount(raw.account);
    const partnerId = textOrNull(raw.partnerId) ?? "";

    const close = await readCloseRow(env, month);
    if (!close) {
      throw new MoneyError(
        "month_not_closed",
        `blowing month ${month} has no close row`,
      );
    }

    const settled = await listLiveBlowingSettlementRows(env, month);
    const rows: SettlementRow[] = settled.map((row) => ({
      owner: ownerOfPartner(row.partnerId),
      kind: row.kind === "receive" ? "receive" : "pay",
      amount: Number(row.amount),
    }));
    const share = ownerShare(close, owner);
    const state = settlementOf(owner, share, rows);
    const event = settlementEvent(state.remaining);
    if (event === null || amount > event.cap) {
      throw new MoneyError(
        "payout_exceeds_share",
        `amount ${amount} exceeds the ${state.remaining} still due to ${owner}`,
      );
    }

    let partner: string | null = null;
    if (owner === "van_phat") {
      if (partnerId !== "") {
        throw new MoneyError(
          "invalid_partner",
          "Van Phat settlement carries no partner",
        );
      }
    } else {
      if (partnerId === "") {
        throw new MoneyError(
          "invalid_partner",
          "Tue Nhi settlement names the partner",
        );
      }
      const found = await readPartner(env, partnerId);
      if (!found) {
        throw new MoneyError(
          "invalid_partner",
          `${partnerId} names no partner`,
        );
      }
      partner = found.id;
    }

    const voucherState = initialVoucherState(session.role, "other", event.kind);
    const stored = await createVoucherRecord(
      env,
      session.actor,
      {
        kind: event.kind,
        category: "other",
        partnerId: partner,
        employeeId: null,
        account,
        unit: "blowing_machine",
        amount,
        state: voucherState,
        note: settlementNote(event.kind, month),
        createdBy: session.employeeId,
        postedBy: voucherState === "posted" ? session.employeeId : null,
        postedAt: voucherState === "posted" ? now : null,
        settlementMonth: month,
        ...(voucherState === "posted"
          ? {
              settlementInsert: {
                month,
                owner,
                kind: event.kind,
                amount,
                share,
              },
            }
          : {}),
      },
      now,
    );
    return json({ voucher: await buildVoucherView(env, stored) }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
