import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";

import {
  allocateCode,
  chunked,
  recordChange,
  resultRows,
  runBatchChanges,
  runChanges,
  type Actor,
  type Env,
} from "../../platform/public.ts";
import {
  ACCOUNTS,
  MoneyError,
  computeUnallocatedAmount,
  parseAccount,
  parseVoucherState,
  type AccountingUnit,
  type FinancialAccount,
  type OrderVoucherSummary,
  type UnallocatedReceiptSummary,
  type VoucherCategory,
  type VoucherKind,
  type VoucherLineInput,
  type VoucherRefType,
  type VoucherState,
} from "../model/voucher.ts";
import { cashVoucher, cashVoucherLine, scrapSale } from "../schema.ts";

export type CashVoucherRow = typeof cashVoucher.$inferSelect;
type CashVoucherLineRow = typeof cashVoucherLine.$inferSelect;

type CreateVoucherInput = {
  kind: VoucherKind;
  category: VoucherCategory;
  partnerId: string | null;
  employeeId: string | null;
  account: FinancialAccount;
  unit: AccountingUnit;
  amount: number;
  state: VoucherState;
  note: string | null;
  createdBy: string;
  postedBy: string | null;
  postedAt: Date | null;
  settlementMonth: string | null;
  allocations?: readonly VoucherLineInput[];
  settlementInsert?: SettlementGuard;
};

function dbFor(env: Env) {
  return drizzle(env.DB, { schema: { cashVoucher, cashVoucherLine } });
}

export async function createVoucherRecord(
  env: Env,
  actor: Actor,
  input: CreateVoucherInput,
  now: Date = new Date(),
): Promise<CashVoucherRow> {
  const id = crypto.randomUUID();
  const allocated = await allocateCode(env, {
    request: { kind: "document", prefix: input.kind === "pay" ? "PC" : "PT" },
    requestId: `cash-voucher:${id}`,
  });
  const db = dbFor(env);
  if (input.settlementInsert !== undefined && input.state === "posted") {
    const guard = input.settlementInsert;
    const partnerCondition =
      guard.owner === "van_phat"
        ? "partner_id is null"
        : "partner_id is not null";
    const paidSql =
      `(select coalesce(sum(amount), 0) from cash_voucher where unit = 'blowing_machine' and settlement_month = ? and state = 'posted' and kind = 'pay' and ${partnerCondition})` as const;
    const contributedSql =
      `(select coalesce(sum(amount), 0) from cash_voucher where unit = 'blowing_machine' and settlement_month = ? and state = 'posted' and kind = 'receive' and ${partnerCondition})` as const;
    const guardSql =
      guard.kind === "pay"
        ? `where ? <= (? - ${paidSql} + ${contributedSql})`
        : `where ? <= (${paidSql} - ${contributedSql} - ?)`;
    const guardValues =
      guard.kind === "pay"
        ? [guard.amount, guard.share, guard.month, guard.month]
        : [guard.amount, guard.month, guard.month, guard.share];
    const seconds = (value: Date | null) =>
      value === null ? null : Math.floor(value.getTime() / 1000);
    const inserted = await env.DB.prepare(
      `insert into cash_voucher (id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, created_by, posted_by, posted_at, settlement_month, created_at, updated_at) ` +
        `select ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? ${guardSql}`,
    )
      .bind(
        id,
        allocated.code,
        input.kind,
        input.category,
        input.partnerId,
        input.employeeId,
        input.account,
        input.unit,
        input.amount,
        input.state,
        input.note,
        input.createdBy,
        input.postedBy,
        seconds(input.postedAt),
        input.settlementMonth,
        seconds(now),
        seconds(now),
        ...guardValues,
      )
      .run();
    if (runChanges(inserted) === 0) {
      throw new MoneyError(
        "payout_exceeds_share",
        `amount ${input.amount} exceeds the share still due for ${guard.month}`,
      );
    }
  } else {
    await db.insert(cashVoucher).values({
      id,
      code: allocated.code,
      kind: input.kind,
      category: input.category,
      partnerId: input.partnerId,
      employeeId: input.employeeId,
      account: input.account,
      unit: input.unit,
      amount: input.amount,
      state: input.state,
      note: input.note,
      createdBy: input.createdBy,
      postedBy: input.postedBy,
      postedAt: input.postedAt,
      settlementMonth: input.settlementMonth,
      createdAt: now,
      updatedAt: now,
    });
  }
  for (const line of input.allocations ?? []) {
    if (line.referenceType === "film_sale") {
      const inserted = await insertFilmSaleVoucherLineGuarded(
        env,
        id,
        line,
        now,
      );
      if (inserted === null) {
        await deleteVoucherRecord(env, id);
        throw new MoneyError(
          "allocation_exceeds_payable",
          `${line.referenceId} has no room left to collect`,
        );
      }
    } else {
      await insertVoucherLine(env, id, line, now);
    }
  }
  await recordChange(env, actor, {
    entity: "cash_voucher",
    entityId: id,
    field: "state",
    before: null,
    after: input.state,
  });
  const stored = await db
    .select()
    .from(cashVoucher)
    .where(eq(cashVoucher.id, id))
    .get();
  if (!stored) throw new MoneyError("voucher_not_found", id);
  return stored;
}

export async function readVoucherRow(
  env: Env,
  voucherId: string,
): Promise<CashVoucherRow | null> {
  const row = await dbFor(env)
    .select()
    .from(cashVoucher)
    .where(eq(cashVoucher.id, voucherId))
    .get();
  return row ?? null;
}

export async function listAllVoucherRows(env: Env): Promise<CashVoucherRow[]> {
  return dbFor(env).select().from(cashVoucher).all();
}

export async function listVoucherLines(
  env: Env,
  voucherId: string,
): Promise<CashVoucherLineRow[]> {
  return dbFor(env)
    .select()
    .from(cashVoucherLine)
    .where(eq(cashVoucherLine.cashVoucherId, voucherId))
    .all();
}

export async function listAllVoucherLines(
  env: Env,
): Promise<CashVoucherLineRow[]> {
  return dbFor(env).select().from(cashVoucherLine).all();
}

export async function readVoucherLine(
  env: Env,
  lineId: string,
): Promise<CashVoucherLineRow | null> {
  const row = await dbFor(env)
    .select()
    .from(cashVoucherLine)
    .where(eq(cashVoucherLine.id, lineId))
    .get();
  return row ?? null;
}

export async function insertVoucherLine(
  env: Env,
  voucherId: string,
  line: VoucherLineInput,
  now: Date = new Date(),
): Promise<string> {
  const lineId = crypto.randomUUID();
  await dbFor(env).insert(cashVoucherLine).values({
    id: lineId,
    cashVoucherId: voucherId,
    referenceType: line.referenceType,
    referenceId: line.referenceId,
    allocatedAmount: line.allocatedAmount,
    createdAt: now,
    updatedAt: now,
  });
  return lineId;
}

export async function deleteVoucherLineById(
  env: Env,
  lineId: string,
): Promise<void> {
  await dbFor(env)
    .delete(cashVoucherLine)
    .where(eq(cashVoucherLine.id, lineId));
}

/**
 * Apply a draft voucher header + line edit in one atomic batch.
 *
 * Every statement is guarded on the voucher still being a draft at the
 * caller's version: statement 0 moves the header only when `updated_at`
 * still reads the version seen before and the blowing ICT month is still
 * open whenever the edit touches the blowing unit (current or incoming),
 * but it parks the header on a per-attempt nonce (a negative random
 * integer that can never equal a real Unix-epoch `updated_at` and,
 * with 32 random bits, effectively never repeats across two attempts) instead of the
 * final timestamp. Every later statement (line delete/insert or
 * refund-line update, change_log rows) additionally requires the header
 * to still carry this attempt's nonce, and the last statement finalizes
 * the header to the new strictly monotonic `updated_at` only where the
 * nonce still holds. A stale loser that lost statement 0's CAS therefore
 * matches zero rows in every later statement — even in the same wall
 * second, where the deterministic `max(now, expected + 1)` it computed
 * equals the winner's committed timestamp — so it can never execute its
 * line or change_log writes against the winning edit's header.
 * D1 executes `env.DB.batch` in a single SQLite transaction, so a lost
 * CAS, a month that closed mid-race, or any statement failure commits
 * zero partial writes: header, lines, and change log stay untouched.
 * Returns whether the header CAS moved (false means concurrent edit).
 */
export async function applyDraftVoucherEdit(
  env: Env,
  voucherId: string,
  patch: {
    amount: number;
    account: FinancialAccount;
    unit: AccountingUnit;
    note: string | null;
  },
  lines:
    | { mode: "keep" }
    | { mode: "replace"; lines: readonly VoucherLineInput[] }
    | { mode: "refund"; lineId: string; amount: number },
  changes: readonly {
    field: string;
    before: string | null;
    after: string | null;
  }[],
  actorId: string | null,
  now: Date,
  expectedUpdatedAt: Date,
): Promise<boolean> {
  const at = Math.floor(now.getTime() / 1000);
  const expected = Math.floor(expectedUpdatedAt.getTime() / 1000);
  const nextUpdatedAt = Math.max(at, expected + 1);
  const nonce = -(crypto.getRandomValues(new Uint32Array(1))[0]! + 1);
  const guard =
    "exists (select 1 from cash_voucher where id = ? and state = 'draft' and updated_at = ?)";
  const statements = [
    env.DB.prepare(
      "update cash_voucher set amount = ?, account = ?, unit = ?, note = ?, updated_at = ? " +
        "where id = ? and state = 'draft' and updated_at = ? " +
        "and ((? <> 'blowing_machine' and unit <> 'blowing_machine') or not exists (select 1 from blowing_month_close " +
        "where month = strftime('%Y-%m', datetime(created_at, 'unixepoch', '+7 hours'))))",
    ).bind(
      patch.amount,
      patch.account,
      patch.unit,
      patch.note,
      nonce,
      voucherId,
      expected,
      patch.unit,
    ),
  ];
  if (lines.mode === "replace") {
    statements.push(
      env.DB.prepare(
        `delete from cash_voucher_line where cash_voucher_id = ? and ${guard}`,
      ).bind(voucherId, voucherId, nonce),
      ...lines.lines.map((line) =>
        env.DB.prepare(
          "insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) " +
            `select ?, ?, ?, ?, ?, ?, ? where ${guard}`,
        ).bind(
          crypto.randomUUID(),
          voucherId,
          line.referenceType,
          line.referenceId,
          line.allocatedAmount,
          at,
          at,
          voucherId,
          nonce,
        ),
      ),
    );
  } else if (lines.mode === "refund") {
    statements.push(
      env.DB.prepare(
        "update cash_voucher_line set allocated_amount = ?, updated_at = ? " +
          `where id = ? and ${guard}`,
      ).bind(lines.amount, at, lines.lineId, voucherId, nonce),
    );
  }
  const logger = actorId === null ? "" : actorId.trim();
  if (logger !== "") {
    for (const change of changes) {
      if (change.before === change.after) continue;
      statements.push(
        env.DB.prepare(
          "insert into change_log (entity, entity_id, field, before, after, reason, actor_id, at) " +
            `select ?, ?, ?, ?, ?, ?, ?, ? where ${guard}`,
        ).bind(
          "cash_voucher",
          voucherId,
          change.field,
          change.before,
          change.after,
          null,
          logger,
          at,
          voucherId,
          nonce,
        ),
      );
    }
  }
  statements.push(
    env.DB.prepare(
      "update cash_voucher set updated_at = ? where id = ? and updated_at = ?",
    ).bind(nextUpdatedAt, voucherId, nonce),
  );
  const results = await env.DB.batch(statements);
  return runBatchChanges(results, 0) === 1;
}

export async function updateVoucherStateRow(
  env: Env,
  voucherId: string,
  patch: {
    state: VoucherState;
    postedBy?: string | null;
    postedAt?: Date | null;
  },
  now: Date = new Date(),
): Promise<void> {
  await dbFor(env)
    .update(cashVoucher)
    .set({ ...patch, updatedAt: now })
    .where(eq(cashVoucher.id, voucherId));
}

export type SettlementGuard = {
  month: string;
  owner: "van_phat" | "tue_nhi";
  kind: "receive" | "pay";
  amount: number;
  share: number;
};

/**
 * Compare-and-swap a voucher state in one atomic statement. The write lands
 * only when the row still carries one of the expected states, the allocation
 * lines still match the fingerprint read before, and a blowing voucher is
 * not dated in a closed month. Returns whether the row moved.
 */
export async function transitionVoucherState(
  env: Env,
  voucherId: string,
  expected: readonly VoucherState[],
  patch: {
    state: VoucherState;
    postedBy?: string | null;
    postedAt?: Date | null;
    lineCount?: number;
    lineSum?: number;
    settlement?: SettlementGuard;
  },
  now: Date = new Date(),
): Promise<boolean> {
  const sets = ["state = ?"];
  const values: unknown[] = [patch.state];
  if (patch.postedBy !== undefined) {
    sets.push("posted_by = ?");
    values.push(patch.postedBy);
  }
  if (patch.postedAt !== undefined) {
    sets.push("posted_at = ?");
    values.push(
      patch.postedAt === null
        ? null
        : Math.floor(patch.postedAt.getTime() / 1000),
    );
  }
  sets.push("updated_at = ?");
  values.push(Math.floor(now.getTime() / 1000));
  let sql =
    `update cash_voucher set ${sets.join(", ")} where id = ? and state in (${expected.map(() => "?").join(",")}) ` +
    `and (unit <> 'blowing_machine' or not exists (select 1 from blowing_month_close ` +
    `where month = strftime('%Y-%m', datetime(created_at, 'unixepoch', '+7 hours'))))`;
  values.push(voucherId, ...expected);
  if (patch.lineCount !== undefined && patch.lineSum !== undefined) {
    sql +=
      ` and (select count(*) from cash_voucher_line where cash_voucher_id = ?) = ?` +
      ` and (select coalesce(sum(allocated_amount), 0) from cash_voucher_line where cash_voucher_id = ?) = ?`;
    values.push(voucherId, patch.lineCount, voucherId, patch.lineSum);
  }
  if (patch.settlement !== undefined) {
    const guard = patch.settlement;
    const partnerCondition =
      guard.owner === "van_phat"
        ? "partner_id is null"
        : "partner_id is not null";
    const paidSql =
      `(select coalesce(sum(amount), 0) from cash_voucher where unit = 'blowing_machine' and settlement_month = ? and state = 'posted' and kind = 'pay' and ${partnerCondition} and id <> ?)` as const;
    const contributedSql =
      `(select coalesce(sum(amount), 0) from cash_voucher where unit = 'blowing_machine' and settlement_month = ? and state = 'posted' and kind = 'receive' and ${partnerCondition} and id <> ?)` as const;
    if (guard.kind === "pay") {
      sql += ` and ? <= (? - ${paidSql} + ${contributedSql})`;
      values.push(
        guard.amount,
        guard.share,
        guard.month,
        voucherId,
        guard.month,
        voucherId,
      );
    } else {
      sql += ` and ? <= (${paidSql} - ${contributedSql} - ?)`;
      values.push(
        guard.amount,
        guard.month,
        voucherId,
        guard.month,
        voucherId,
        guard.share,
      );
    }
  }
  const result = await env.DB.prepare(sql)
    .bind(...values)
    .run();
  return runChanges(result) > 0;
}

/**
 * Insert one allocation line only when the voucher amount still covers it.
 * Returns the line id, or null when a concurrent write consumed the amount.
 */
export async function insertVoucherLineGuarded(
  env: Env,
  voucherId: string,
  line: VoucherLineInput,
  now: Date = new Date(),
): Promise<string | null> {
  const lineId = crypto.randomUUID();
  const at = Math.floor(now.getTime() / 1000);
  const result = await env.DB.prepare(
    "insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) " +
      "select ?, ?, ?, ?, ?, ?, ? where (select amount from cash_voucher where id = ?) >= " +
      "(select coalesce(sum(allocated_amount), 0) from cash_voucher_line where cash_voucher_id = ?) + ?",
  )
    .bind(
      lineId,
      voucherId,
      line.referenceType,
      line.referenceId,
      line.allocatedAmount,
      at,
      at,
      voucherId,
      voucherId,
      line.allocatedAmount,
    )
    .run();
  return runChanges(result) > 0 ? lineId : null;
}

/**
 * Insert a film-sale allocation line only when the sale's committed total
 * (draft and posted film receipts) still covers it. Returns the line id, or
 * null when a concurrent receipt consumed the remaining total.
 */
export async function insertFilmSaleVoucherLineGuarded(
  env: Env,
  voucherId: string,
  line: VoucherLineInput,
  now: Date = new Date(),
): Promise<string | null> {
  const lineId = crypto.randomUUID();
  const at = Math.floor(now.getTime() / 1000);
  const result = await env.DB.prepare(
    "insert into cash_voucher_line (id, cash_voucher_id, reference_type, reference_id, allocated_amount, created_at, updated_at) " +
      "select ?, ?, ?, ?, ?, ?, ? " +
      "where exists (select 1 from blowing_film_sale where id = ? and state = 'posted') " +
      "and ? <= (select total from blowing_film_sale where id = ?) " +
      "- (select coalesce(sum(cvl.allocated_amount), 0) from cash_voucher_line cvl " +
      "join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cv.kind = 'receive' and cv.category = 'film_sale_receipt' and cv.state in ('draft', 'posted') " +
      "and cvl.reference_type = 'film_sale' and cvl.reference_id = ?)",
  )
    .bind(
      lineId,
      voucherId,
      line.referenceType,
      line.referenceId,
      line.allocatedAmount,
      at,
      at,
      line.referenceId,
      line.allocatedAmount,
      line.referenceId,
      line.referenceId,
    )
    .run();
  return runChanges(result) > 0 ? lineId : null;
}

/** Delete one allocation line. Returns whether a row was removed. */
export async function deleteVoucherLineChecked(
  env: Env,
  lineId: string,
): Promise<boolean> {
  const result = await env.DB.prepare(
    "delete from cash_voucher_line where id = ?",
  )
    .bind(lineId)
    .run();
  return runChanges(result) > 0;
}

/** Remove a voucher and its allocation lines (compensation for a failed post-check). */
export async function deleteVoucherRecord(
  env: Env,
  voucherId: string,
): Promise<void> {
  await env.DB.prepare(
    "delete from cash_voucher_line where cash_voucher_id = ?",
  )
    .bind(voucherId)
    .run();
  await env.DB.prepare("delete from cash_voucher where id = ?")
    .bind(voucherId)
    .run();
}

export async function refundedAgainst(
  env: Env,
  referenceType: VoucherRefType,
  referenceId: string,
  excludeVoucherId = "",
): Promise<number> {
  const row = await env.DB.prepare(
    "select coalesce(sum(cvl.allocated_amount), 0) as total " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cv.kind = 'pay' and cv.category = 'customer_refund' and cv.state <> 'cancel' " +
      "and cvl.reference_type = ? and cvl.reference_id = ? and (? = '' or cv.id <> ?)",
  )
    .bind(referenceType, referenceId, excludeVoucherId, excludeVoucherId)
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function refundedForVoucher(
  env: Env,
  voucherId: string,
): Promise<number> {
  return refundedAgainst(env, "cash_voucher", voucherId);
}

/**
 * Refund lines still awaiting posting. Posted refunds already shrink the
 * order-path credit base (`orderPaid` nets them in `readPaidAmountsForOrders`,
 * hence `refundDue`), so the order credit counts only these pending lines;
 * counting posted lines again would deduct them twice.
 */
export async function refundedPendingAgainst(
  env: Env,
  referenceType: VoucherRefType,
  referenceId: string,
  excludeVoucherId = "",
): Promise<number> {
  const row = await env.DB.prepare(
    "select coalesce(sum(cvl.allocated_amount), 0) as total " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cv.kind = 'pay' and cv.category = 'customer_refund' and cv.state in ('draft', 'unapproved') " +
      "and cvl.reference_type = ? and cvl.reference_id = ? and (? = '' or cv.id <> ?)",
  )
    .bind(referenceType, referenceId, excludeVoucherId, excludeVoucherId)
    .first<{ total: number }>();
  return Number(row?.total ?? 0);
}

export async function refundedByVoucherMap(
  env: Env,
): Promise<Map<string, number>> {
  const refunded = await env.DB.prepare(
    "select cvl.reference_id as voucherId, coalesce(sum(cvl.allocated_amount), 0) as total " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cv.kind = 'pay' and cv.category = 'customer_refund' and cv.state <> 'cancel' " +
      "and cvl.reference_type = 'cash_voucher' group by cvl.reference_id",
  ).all<{ voucherId: string; total: number }>();
  return new Map(
    (refunded.results ?? []).map((row) => [
      row.voucherId,
      Number(row.total ?? 0),
    ]),
  );
}

const PAID_AMOUNTS_SQL =
  "select cvl.reference_id as orderId, coalesce(sum(case " +
  "when cv.kind = 'receive' and cv.state = 'posted' then cvl.allocated_amount " +
  "when cv.kind = 'pay' and cv.category = 'customer_refund' and cv.state = 'posted' then -cvl.allocated_amount " +
  "else 0 end), 0) as total " +
  "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
  "where cvl.reference_type = 'sales_order' " +
  "and ((cv.kind = 'receive' and cv.state = 'posted') or (cv.kind = 'pay' and cv.category = 'customer_refund' and cv.state = 'posted')) ";

export function paidAmountsForAllOrdersStatement(
  env: Env,
): D1PreparedStatement {
  return env.DB.prepare(`${PAID_AMOUNTS_SQL}group by cvl.reference_id`);
}

export function paidAmountsForSalespersonStatement(
  env: Env,
  salespersonId: string,
): D1PreparedStatement {
  return env.DB.prepare(
    `${PAID_AMOUNTS_SQL}and cvl.reference_id in ` +
      "(select o.id from sales_order o join partner p on p.id = o.customer_id " +
      "where p.is_customer = 1 and p.salesperson_id = ?) group by cvl.reference_id",
  ).bind(salespersonId);
}

export function paidAmountsForSaleOrdersStatement(
  env: Env,
): D1PreparedStatement {
  return env.DB.prepare(
    `${PAID_AMOUNTS_SQL}and cvl.reference_id in ` +
      "(select id from sales_order where state = 'sale') group by cvl.reference_id",
  );
}

export function parsePaidAmountsForOrders(
  result: unknown,
): Map<string, number> {
  const paid = new Map<string, number>();
  for (const row of resultRows<{ orderId: string; total: number }>(result)) {
    paid.set(row.orderId, Number(row.total ?? 0));
  }
  return paid;
}

export async function readPaidAmountsForOrders(
  env: Env,
  orderIds: string[],
): Promise<Map<string, number>> {
  const paid = new Map<string, number>();
  const unique = [...new Set(orderIds.filter((id) => id !== ""))];
  if (unique.length === 0) return paid;
  const queries = chunked(unique).map((chunk) => {
    const marks = chunk.map(() => "?").join(",");
    return env.DB.prepare(
      `${PAID_AMOUNTS_SQL}and cvl.reference_id in (${marks}) group by cvl.reference_id`,
    )
      .bind(...chunk)
      .all<{ orderId: string; total: number }>();
  });
  for (const result of await Promise.all(queries)) {
    for (const [orderId, total] of parsePaidAmountsForOrders(result)) {
      paid.set(orderId, total);
    }
  }
  return paid;
}

export async function listOrderVouchers(
  env: Env,
  orderId: string,
): Promise<OrderVoucherSummary[]> {
  const rows = await env.DB.prepare(
    "select cv.id as id, cvl.id as lineId, cv.code as code, cv.state as state, cv.account as account, " +
      "cv.amount as amount, cvl.allocated_amount as allocatedAmount, cv.created_by as createdBy, " +
      "cv.note as note, cv.created_at as createdAt, cv.updated_at as updatedAt, " +
      "(select count(*) from cash_voucher_line where cash_voucher_id = cv.id) as lineCount " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cvl.reference_type = 'sales_order' and cvl.reference_id = ? " +
      "and cv.state in ('draft', 'posted') " +
      "order by cv.created_at desc",
  )
    .bind(orderId)
    .all<{
      id: string;
      lineId: string;
      code: string;
      state: string;
      account: string;
      amount: number;
      allocatedAmount: number;
      lineCount: number;
      createdBy: string;
      note: string | null;
      createdAt: number;
      updatedAt: number;
    }>();
  return (rows.results ?? []).map((row) => {
    let account: FinancialAccount = "cash";
    for (const candidate of ACCOUNTS) {
      if (row.account === candidate) account = candidate;
    }
    return {
      id: row.id,
      lineId: row.lineId,
      code: row.code,
      state: parseVoucherState(row.state),
      account,
      amount: Number(row.amount),
      allocatedAmount: Number(row.allocatedAmount),
      lineCount: Number(row.lineCount),
      createdBy: row.createdBy,
      note: row.note,
      createdAt: new Date(Number(row.createdAt) * 1000).toISOString(),
      updatedAt: new Date(Number(row.updatedAt) * 1000).toISOString(),
    };
  });
}

export async function listUnallocatedCustomerReceipts(
  env: Env,
  partnerId: string,
): Promise<UnallocatedReceiptSummary[]> {
  const db = dbFor(env);
  const rows = await db
    .select()
    .from(cashVoucher)
    .where(eq(cashVoucher.partnerId, partnerId))
    .all();
  const candidates = rows.filter(
    (row) =>
      row.kind === "receive" &&
      row.category === "customer_receipt" &&
      row.state === "posted",
  );
  if (candidates.length === 0) return [];
  const allLines: CashVoucherLineRow[] = [];
  for (const chunk of chunked(candidates.map((row) => row.id))) {
    const lines = await db
      .select()
      .from(cashVoucherLine)
      .where(inArray(cashVoucherLine.cashVoucherId, chunk))
      .all();
    allLines.push(...lines);
  }
  const out: UnallocatedReceiptSummary[] = [];
  for (const row of candidates) {
    const allocated = allLines
      .filter((line) => line.cashVoucherId === row.id)
      .reduce((sum, line) => sum + line.allocatedAmount, 0);
    const refunded = await refundedForVoucher(env, row.id);
    const unallocated = computeUnallocatedAmount(
      row.amount,
      allocated,
      refunded,
    );
    if (unallocated <= 0) continue;
    out.push({
      id: row.id,
      code: row.code,
      account: parseAccount(row.account),
      amount: row.amount,
      unallocatedAmount: unallocated,
      note: row.note,
      createdAt: row.createdAt.toISOString(),
    });
  }
  return out;
}

export async function unlinkDraftOrderAllocations(
  env: Env,
  actor: Actor,
  orderId: string,
  reason: string,
): Promise<void> {
  const db = dbFor(env);
  const rows = await env.DB.prepare(
    "select cvl.id as lineId, cv.id as voucherId, cv.state as state, cvl.allocated_amount as allocatedAmount " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cvl.reference_type = 'sales_order' and cvl.reference_id = ? and cv.state = 'draft'",
  )
    .bind(orderId)
    .all<{
      lineId: string;
      voucherId: string;
      state: VoucherState;
      allocatedAmount: number;
    }>();
  for (const row of rows.results ?? []) {
    await db.delete(cashVoucherLine).where(eq(cashVoucherLine.id, row.lineId));
    await recordChange(env, actor, {
      entity: "cash_voucher",
      entityId: row.voucherId,
      field: "allocation_unlink",
      before: `sales_order:${orderId}:${row.allocatedAmount}`,
      after: null,
      reason,
    });
  }
}

export type SupplierAllocation = {
  voucherId: string;
  state: "draft" | "posted";
  referenceType: "purchase_order" | "print_job";
  referenceId: string;
  allocatedAmount: number;
};

export function postedSupplierPaid(
  allocations: readonly SupplierAllocation[],
): Map<string, number> {
  const paid = new Map<string, number>();
  for (const line of allocations) {
    if (line.state !== "posted") continue;
    const key = `${line.referenceType}:${line.referenceId}`;
    paid.set(key, (paid.get(key) ?? 0) + line.allocatedAmount);
  }
  return paid;
}

export async function listSupplierAllocations(
  env: Env,
): Promise<SupplierAllocation[]> {
  const rows = await env.DB.prepare(
    "select cv.id as voucherId, cv.state as state, cvl.reference_type as referenceType, " +
      "cvl.reference_id as referenceId, cvl.allocated_amount as allocatedAmount " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cv.kind = 'pay' and cv.category = 'supplier_payment' and cv.state in ('draft', 'unapproved', 'posted') " +
      "and cvl.reference_type in ('purchase_order', 'print_job')",
  )
    .bind()
    .all<SupplierAllocation>();
  return (rows.results ?? []).map((row) => ({
    ...row,
    allocatedAmount: Number(row.allocatedAmount),
  }));
}

export type FilmSaleAllocation = {
  voucherId: string;
  state: "draft" | "posted";
  referenceType: "film_sale";
  referenceId: string;
  allocatedAmount: number;
};

export function postedFilmSalePaid(
  allocations: readonly FilmSaleAllocation[],
): Map<string, number> {
  const paid = new Map<string, number>();
  for (const line of allocations) {
    if (line.state !== "posted") continue;
    paid.set(
      line.referenceId,
      (paid.get(line.referenceId) ?? 0) + line.allocatedAmount,
    );
  }
  return paid;
}

export async function listFilmSaleAllocations(
  env: Env,
): Promise<FilmSaleAllocation[]> {
  const rows = await env.DB.prepare(
    "select cv.id as voucherId, cv.state as state, cvl.reference_type as referenceType, " +
      "cvl.reference_id as referenceId, cvl.allocated_amount as allocatedAmount " +
      "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
      "where cv.kind = 'receive' and cv.category = 'film_sale_receipt' and cv.state in ('draft', 'posted') " +
      "and cvl.reference_type = 'film_sale'",
  )
    .bind()
    .all<FilmSaleAllocation>();
  return (rows.results ?? []).map((row) => ({
    ...row,
    allocatedAmount: Number(row.allocatedAmount),
  }));
}

export type ScrapSaleRow = typeof scrapSale.$inferSelect;

export type ScrapSaleInput = {
  stockAdjustmentId: string;
  cashVoucherId: string;
  materialId: string;
  warehouse: "van_phat" | "blowing_machine";
  quantityMicros: number;
  amount: number;
  note: string | null;
  createdBy: string;
};

export async function insertScrapSaleRecord(
  env: Env,
  input: ScrapSaleInput,
  now: Date = new Date(),
): Promise<ScrapSaleRow> {
  const id = crypto.randomUUID();
  const db = dbFor(env);
  await db.insert(scrapSale).values({
    id,
    stockAdjustmentId: input.stockAdjustmentId,
    cashVoucherId: input.cashVoucherId,
    materialId: input.materialId,
    warehouse: input.warehouse,
    quantityMicros: input.quantityMicros,
    amount: input.amount,
    state: "posted",
    note: input.note,
    createdBy: input.createdBy,
    cancelReason: null,
    cancelledBy: null,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  });
  const stored = await db
    .select()
    .from(scrapSale)
    .where(eq(scrapSale.id, id))
    .get();
  if (!stored) throw new MoneyError("scrap_sale_not_found", id);
  return stored;
}

export async function readScrapSaleById(
  env: Env,
  id: string,
): Promise<ScrapSaleRow | null> {
  const row = await dbFor(env)
    .select()
    .from(scrapSale)
    .where(eq(scrapSale.id, id))
    .get();
  return row ?? null;
}

export async function readScrapSaleByVoucher(
  env: Env,
  voucherId: string,
): Promise<ScrapSaleRow | null> {
  const row = await dbFor(env)
    .select()
    .from(scrapSale)
    .where(eq(scrapSale.cashVoucherId, voucherId))
    .get();
  return row ?? null;
}

export async function listScrapSaleRecords(env: Env): Promise<ScrapSaleRow[]> {
  const rows = await dbFor(env).select().from(scrapSale).all();
  return [...rows].sort(
    (left, right) => Number(right.createdAt) - Number(left.createdAt),
  );
}

export async function cancelScrapSaleRecord(
  env: Env,
  id: string,
  input: { reason: string; cancelledBy: string },
  now: Date = new Date(),
): Promise<ScrapSaleRow> {
  const db = dbFor(env);
  await db
    .update(scrapSale)
    .set({
      state: "cancel",
      cancelReason: input.reason,
      cancelledBy: input.cancelledBy,
      cancelledAt: now,
      updatedAt: now,
    })
    .where(eq(scrapSale.id, id));
  const stored = await db
    .select()
    .from(scrapSale)
    .where(eq(scrapSale.id, id))
    .get();
  if (!stored) throw new MoneyError("scrap_sale_not_found", id);
  return stored;
}
