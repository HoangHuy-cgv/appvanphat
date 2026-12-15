import {
  isInputError,
  readBody,
  textOrNull,
  type Env,
} from "../../platform/public.ts";
import {
  cancelTransferRecord,
  createTransferRecord,
  assertBlowingMonthOpen,
  listTransferRecords,
  MoneyError,
  parseAccount,
  parseAccountingUnit,
  parseTransferInput,
  parseTransferState,
  readTransferRecord,
  type CashTransferRow,
  type TransferView,
} from "../../cash/public.ts";
import {
  forbidden,
  json,
  permissionLevel,
  readJsonRecord,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { moneyFail } from "./vouchers.ts";

function toView(row: CashTransferRow): TransferView {
  return {
    id: row.id,
    code: row.code,
    fromAccount: parseAccount(row.fromAccount),
    toAccount: parseAccount(row.toAccount),
    unit: parseAccountingUnit(row.unit),
    amount: row.amount,
    note: row.note,
    state: parseTransferState(row.state),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function createTransfer(
  env: Env,
  request: Request,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_cash_transfer") !== "allow")
    return forbidden();

  try {
    const raw = await readBody(request);
    const input = parseTransferInput(raw);
    await assertBlowingMonthOpen(env, input.unit, now);
    const stored = await createTransferRecord(
      env,
      session.actor,
      {
        fromAccount: input.fromAccount,
        toAccount: input.toAccount,
        unit: input.unit,
        amount: input.amount,
        note: textOrNull(raw.note),
        createdBy: session.employeeId,
      },
      now,
    );
    return json({ transfer: toView(stored) }, 201);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

export function transfersFromRows(
  rows: readonly CashTransferRow[],
): TransferView[] {
  return rows.map(toView);
}

export async function listTransferRows(env: Env): Promise<TransferView[]> {
  return transfersFromRows(await listTransferRecords(env));
}

export async function listTransfers(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_cash_transfer") !== "allow")
    return forbidden();
  return json({ transfers: await listTransferRows(env) }, 200);
}

export async function cancelTransfer(
  env: Env,
  request: Request,
  transferId: string,
  now: Date = new Date(),
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_cash_transfer") !== "allow")
    return forbidden();

  try {
    const current = await readTransferRecord(env, transferId);
    if (!current)
      throw new MoneyError(
        "voucher_not_found",
        `${transferId} is not a transfer`,
      );
    if (current.state === "cancel") {
      throw new MoneyError(
        "invalid_voucher_state",
        "transfer is already cancelled",
      );
    }
    await assertBlowingMonthOpen(
      env,
      parseAccountingUnit(current.unit),
      current.createdAt,
    );
    const raw = await readJsonRecord(request);
    const reason =
      raw !== null && typeof raw === "object" ? textOrNull(raw.reason) : null;
    if (reason === null) {
      throw new MoneyError(
        "missing_reason",
        "cancelling a posted transfer requires a reason",
      );
    }
    const updated = await cancelTransferRecord(
      env,
      session.actor,
      current.id,
      current.state,
      reason,
      now,
    );
    return json({ transfer: toView(updated) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}
