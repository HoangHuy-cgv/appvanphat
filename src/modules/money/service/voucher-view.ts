import { listEmployeeNames, readEmployeeById } from "../../access/public.ts";
import {
  computeUnallocatedAmount,
  filterLedger,
  listAllVoucherLines,
  listAllVoucherRows,
  listVoucherLines,
  MoneyError,
  paginate,
  parseAccount,
  parseAccountingUnit,
  parseCategoryOf,
  parsePageQuery,
  parseVoucherRefType,
  parseVoucherState,
  readVoucherRow,
  refundedForVoucher,
  refundedByVoucherMap,
  LEDGER_FILTER_STATES,
  TIME_SPAN_IDS,
  type CashVoucherRow,
  type LedgerFilter,
  type LedgerRow,
  type PageQuery,
  type TimeSpan,
  type VoucherHistoryEntry,
  type VoucherKind,
  type VoucherView,
} from "../../cash/public.ts";
import {
  listPartners,
  partnerLegalName,
  readPartner,
  type CatalogPartner,
} from "../../catalog/public.ts";
import { isInputError, listChanges, type Env } from "../../platform/public.ts";
import { readOrderCodes } from "../../sales/public.ts";
import { readSupplierDocumentCodes } from "../../supply/public.ts";
import { moneyFail } from "./voucher-common.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";

async function resolveReferenceCodes(
  env: Env,
  lines: readonly { referenceType: string; referenceId: string }[],
): Promise<Map<string, string>> {
  const orderIds = lines
    .filter((line) => line.referenceType === "sales_order")
    .map((line) => line.referenceId);
  const out = new Map<string, string>();
  const orderCodes = await readOrderCodes(env, orderIds);
  for (const [id, code] of orderCodes) out.set(`sales_order:${id}`, code);
  for (const [key, code] of await readSupplierDocumentCodes(env, lines))
    out.set(key, code);
  for (const line of lines) {
    if (line.referenceType === "cash_voucher") {
      const voucher = await readVoucherRow(env, line.referenceId);
      if (voucher) out.set(`cash_voucher:${line.referenceId}`, voucher.code);
    }
  }
  return out;
}

export async function buildVoucherView(
  env: Env,
  row: CashVoucherRow,
): Promise<VoucherView> {
  const kind = row.kind === "receive" ? "receive" : "pay";
  const lines = await listVoucherLines(env, row.id);
  const allocatedAmount = lines.reduce(
    (sum, entry) => sum + entry.allocatedAmount,
    0,
  );
  const refunded =
    row.kind === "receive" ? await refundedForVoucher(env, row.id) : 0;
  const unallocatedAmount =
    row.state === "cancel"
      ? 0
      : computeUnallocatedAmount(row.amount, allocatedAmount, refunded);
  const [partner, employee, creator, poster, refCodes] = await Promise.all([
    row.partnerId === null ? null : readPartner(env, row.partnerId),
    row.employeeId === null ? null : readEmployeeById(env, row.employeeId),
    readEmployeeById(env, row.createdBy),
    row.postedBy === null ? null : readEmployeeById(env, row.postedBy),
    resolveReferenceCodes(env, lines),
  ]);
  const lineViews = lines.map((line) => {
    const referenceType = parseVoucherRefType(line.referenceType);
    return {
      id: line.id,
      referenceType,
      referenceId: line.referenceId,
      referenceCode:
        refCodes.get(`${referenceType}:${line.referenceId}`) ?? null,
      allocatedAmount: line.allocatedAmount,
    };
  });
  const history: VoucherHistoryEntry[] = (
    await listChanges(env, "cash_voucher", row.id, 50)
  ).map((entry) => ({
    actorId: entry.actorId,
    actorName: entry.actorName,
    entity: entry.entity,
    field: entry.field,
    before: entry.before,
    after: entry.after,
    reason: entry.reason ?? null,
    at: entry.at,
  }));
  return {
    id: row.id,
    code: row.code,
    kind,
    category: parseCategoryOf(kind, row.category),
    partnerId: row.partnerId,
    partnerCode: partner?.code ?? null,
    partnerName: partner?.name ?? null,
    partnerLegalName: partner === null ? null : partnerLegalName(partner),
    employeeId: row.employeeId,
    employeeName: employee?.name ?? null,
    account: parseAccount(row.account),
    unit: parseAccountingUnit(row.unit),
    amount: row.amount,
    allocatedAmount,
    unallocatedAmount,
    state: parseVoucherState(row.state),
    note: row.note,
    createdBy: row.createdBy,
    createdByName: creator?.name ?? null,
    postedBy: row.postedBy,
    postedByName: poster?.name ?? null,
    postedAt: row.postedAt ? row.postedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lines: lineViews,
    history,
  };
}

export async function getVoucher(
  env: Env,
  request: Request,
  voucherId: string,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  try {
    const row = await readVoucherRow(env, voucherId);
    if (!row)
      throw new MoneyError("voucher_not_found", `${voucherId} not found`);
    return json({ voucher: await buildVoucherView(env, row) }, 200);
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

type VoucherPage = {
  rows: VoucherRow[];
  total: number;
  page: number;
  limit: number;
  pages: number;
};

export async function listVoucherPage(
  env: Env,
  kind: VoucherKind,
  state: LedgerFilter,
  query: string,
  page: PageQuery,
  span: TimeSpan = "all",
  now: Date = new Date(),
): Promise<VoucherPage> {
  const rows = await listCashVouchers(env);
  return paginate(filterLedger(rows, kind, state, query, span, now), page);
}

export async function listVouchersRoute(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  try {
    const url = new URL(request.url);
    const rawKind = url.searchParams.get("kind") ?? "";
    if (rawKind !== "receive" && rawKind !== "pay") {
      throw new MoneyError("invalid_kind", `${rawKind} is not a voucher kind`);
    }
    const rawState = url.searchParams.get("state") ?? "all";
    let state: LedgerFilter = "all";
    if (rawState !== "all") {
      for (const candidate of LEDGER_FILTER_STATES) {
        if (rawState === candidate) state = candidate;
      }
      if (state === "all") {
        throw new MoneyError(
          "invalid_voucher_state",
          `${rawState} is not a voucher state`,
        );
      }
    }
    const page = parsePageQuery(url.searchParams);
    const query = url.searchParams.get("q")?.trim() ?? "";
    const rawSpan = url.searchParams.get("span") ?? "all";
    let span: TimeSpan | null = null;
    for (const candidate of TIME_SPAN_IDS) {
      if (rawSpan === candidate) span = candidate;
    }
    if (span === null) {
      throw new MoneyError("invalid_span", `${rawSpan} is not a time span`);
    }
    return json(
      await listVoucherPage(env, rawKind, state, query, page, span),
      200,
    );
  } catch (error) {
    if (error instanceof MoneyError) return moneyFail(error);
    if (isInputError(error)) return moneyFail(error);
    throw error;
  }
}

type VoucherRow = LedgerRow;

type VoucherLineAmount = {
  cashVoucherId: string;
  allocatedAmount: number;
};

export function cashVouchersFromRows(
  rows: readonly CashVoucherRow[],
  lines: readonly VoucherLineAmount[],
  refundedBy: ReadonlyMap<string, number>,
  partnerList: readonly CatalogPartner[],
  peopleList: readonly { id: string; name: string }[],
): VoucherRow[] {
  if (rows.length === 0) return [];
  const partners = new Map(partnerList.map((partner) => [partner.id, partner]));
  const people = new Map(peopleList.map((person) => [person.id, person.name]));

  return [...rows]
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
    .map((row): VoucherRow => {
      const allocatedAmount = lines
        .filter((line) => line.cashVoucherId === row.id)
        .reduce((sum, line) => sum + line.allocatedAmount, 0);
      const unallocatedAmount =
        row.state === "cancel"
          ? 0
          : computeUnallocatedAmount(
              row.amount,
              allocatedAmount,
              row.kind === "receive" ? (refundedBy.get(row.id) ?? 0) : 0,
            );
      return {
        id: row.id,
        code: row.code,
        kind: row.kind === "receive" ? "receive" : "pay",
        category: parseCategoryOf(
          row.kind === "receive" ? "receive" : "pay",
          row.category,
        ),
        partnerId: row.partnerId,
        partnerName:
          row.partnerId === null
            ? null
            : (partners.get(row.partnerId)?.name ?? null),
        partnerFullName:
          row.partnerId === null
            ? null
            : (partners.get(row.partnerId)?.fullName ?? null),
        employeeId: row.employeeId,
        employeeName:
          row.employeeId === null ? null : (people.get(row.employeeId) ?? null),
        account: parseAccount(row.account),
        unit: parseAccountingUnit(row.unit),
        amount: row.amount,
        allocatedAmount,
        unallocatedAmount,
        state: parseVoucherState(row.state),
        note: row.note,
        createdAt: row.createdAt.toISOString(),
        createdBy: row.createdBy,
        updatedAt: row.updatedAt.toISOString(),
      };
    });
}

export async function listCashVouchers(env: Env): Promise<VoucherRow[]> {
  const rows = await listAllVoucherRows(env);
  if (rows.length === 0) return [];
  const [lines, refundedBy, partnerList, peopleList] = await Promise.all([
    listAllVoucherLines(env),
    refundedByVoucherMap(env),
    listPartners(env),
    listEmployeeNames(env),
  ]);
  return cashVouchersFromRows(rows, lines, refundedBy, partnerList, peopleList);
}
