import {
  type BlowingVoucherRaw,
  type CashTransferRow,
  type CashVoucherRow,
  type FilmPurchaseRow,
  type FilmSaleAllocation,
  type FilmSaleRow,
  type OpeningBalanceMap,
  type SupplierAllocation,
  accountBoard,
  hoChiMinhMonth,
  refundReceipts,
} from "../../cash/public.ts";
import {
  type CatalogMaterial,
  type CatalogPartner,
  type MaterialRow,
  externalName,
  shortName,
} from "../../catalog/public.ts";
import type { BlowingOutputView } from "../../inventory/public.ts";
import {
  LEDGER_PERIODS,
  periodSeconds,
  resultRows,
  type Env,
} from "../../platform/public.ts";
import { listOrderViews } from "../../sales/public.ts";
import { toQuantity } from "../../supply/public.ts";
import { listSupplierDocuments } from "../../supply/public.ts";
import type { BoardReads } from "./board-reads.ts";
import { blowingBoard } from "./blowing.ts";
import { isMonth } from "./blowing-close.ts";
import { filmPurchaseViewsFrom } from "./film-trades.ts";
import { openingBalancesFromRows } from "./opening-balances.ts";
import { payablesByPartner, blowingPayablesByPartner } from "./payables.ts";
import {
  blowingInternalDebtsBySeller,
  blowingReceivablesByPartner,
  receivablesByPartner,
} from "./receivables.ts";
import {
  forbidden,
  json,
  permissionLevel,
  sessionFor,
  unauthorized,
} from "./session.ts";
import { transfersFromRows } from "./transfers.ts";
import { cashVouchersFromRows } from "./voucher-view.ts";

type RawPartnerRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  tax_code: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  shipping_address: string | null;
  is_customer: number;
  payment_mode: string | null;
  salesperson_id: string | null;
  is_supplier: number;
  supplier_kind: string | null;
  brands_json: string;
  status: string;
  updated_at: number;
};

type RawMaterialRow = {
  id: string;
  code: string;
  name: string;
  full_name: string | null;
  material_group: string;
  material_spec: string | null;
  material_unit: string | null;
  width_mm: number | null;
  thickness_mic: number | null;
  is_offcut: number;
  kind: string | null;
  pack_kg: number | null;
  mix_note: string | null;
  size_mm: number | null;
  colour: string | null;
  length_mm: number | null;
  height_mm: number | null;
  ply: number | null;
  status: string;
  updated_at: number;
};

type RawVoucherRow = {
  id: string;
  code: string;
  kind: string;
  category: string;
  partner_id: string | null;
  employee_id: string | null;
  account: string;
  unit: string;
  amount: number;
  state: string;
  note: string | null;
  created_by: string;
  posted_by: string | null;
  posted_at: number | null;
  settlement_month: string | null;
  created_at: number;
  updated_at: number;
};

type RawTransferRow = {
  id: string;
  code: string;
  from_account: string;
  to_account: string;
  unit: string;
  amount: number;
  note: string | null;
  state: string;
  created_by: string;
  created_at: number;
  updated_at: number;
};

type RawFilmSaleRow = {
  id: string;
  code: string;
  buyer: string;
  partner_id: string | null;
  material_id: string;
  quantity_micros: number;
  quantity_unit: string;
  unit: string;
  unit_price: number;
  subtotal: number;
  vat_rate: number;
  vat_amount: number;
  total: number;
  state: string;
  invoiced: number;
  invoice_number: string | null;
  note: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
};

type RawFilmPurchaseRow = {
  id: string;
  code: string;
  seller: string;
  partner_id: string | null;
  film_sale_id: string | null;
  material_id: string;
  quantity_micros: number;
  quantity_unit: string;
  unit: string;
  unit_price: number;
  subtotal: number;
  vat_rate: number;
  vat_amount: number;
  total: number;
  warehouse: string;
  state: string;
  note: string | null;
  created_by: string;
  created_at: number;
  updated_at: number;
};

type RawOutputRow = {
  id: string;
  code: string;
  material_id: string;
  quantity_micros: number;
  note: string | null;
  created_by: string;
  created_at: number;
};

type ScreenPartnerRow = {
  id: string;
  code: string;
  name: string;
  fullName: string | null;
  taxCode: string | null;
  contactName: string | null;
  contactPhone: string | null;
  shippingAddress: string | null;
  brands: string[];
  status: string;
  updatedAt: string;
  paymentMode: string;
  customer: { salespersonId: string | null } | null;
  supplier: { kind: string } | null;
};

type MoneyScreenData = {
  receivables: Awaited<ReturnType<typeof receivablesByPartner>>;
  payables: Awaited<ReturnType<typeof payablesByPartner>>;
  blowingReceivables: Awaited<ReturnType<typeof blowingReceivablesByPartner>>;
  blowingPayables: Awaited<ReturnType<typeof blowingPayablesByPartner>>;
  blowingInternalDebts: Awaited<
    ReturnType<typeof blowingInternalDebtsBySeller>
  >;
  accounts: ReturnType<typeof accountBoard>;
  periodOpeningBalances?: OpeningBalanceMap;
  vouchers: ReturnType<typeof cashVouchersFromRows>;
  focusedVoucher?: ReturnType<typeof cashVouchersFromRows>[number];
  refundOptions?: {
    id: string;
    account: ReturnType<typeof cashVouchersFromRows>[number]["account"];
    createdAt: string;
    partnerId: string;
    unallocatedAmount: number;
  }[];
  transfers: ReturnType<typeof transfersFromRows>;
  blowing: Awaited<ReturnType<typeof blowingBoard>>;
  partners: ScreenPartnerRow[];
  people: { id: string; name: string }[];
};

type BlowingScreenData = MoneyScreenData & {
  materials: MaterialRow[];
  outputs: BlowingOutputView[];
  purchases: ReturnType<typeof filmPurchaseViewsFrom>;
};

function timeOf(seconds: number): Date {
  return new Date(Number(seconds) * 1000);
}

function nullableTime(seconds: number | null): Date | null {
  return seconds === null ? null : timeOf(seconds);
}

function parseBrandsJson(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((brand): brand is string => typeof brand === "string")
      : [];
  } catch (error) {
    throw new Error(`a partner brands column is not JSON: ${value}`, {
      cause: error,
    });
  }
}

function toCatalogPartner(row: RawPartnerRow): CatalogPartner {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    taxCode: row.tax_code,
    contactPhone: row.contact_phone,
    shippingAddress: row.shipping_address,
    paymentMode: (row.payment_mode ??
      "prepaid") as CatalogPartner["paymentMode"],
    salespersonId: row.salesperson_id,
    brands: parseBrandsJson(row.brands_json),
    isCustomer: row.is_customer === 1,
    isSupplier: row.is_supplier === 1,
    supplierKind: row.supplier_kind as CatalogPartner["supplierKind"],
    active: row.status === "active",
  };
}

function toWirePartner(row: RawPartnerRow): ScreenPartnerRow {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    taxCode: row.tax_code,
    contactName: row.contact_name,
    contactPhone: row.contact_phone,
    shippingAddress: row.shipping_address,
    brands: parseBrandsJson(row.brands_json),
    status: row.status,
    updatedAt: timeOf(row.updated_at).toISOString(),
    paymentMode: row.payment_mode ?? "prepaid",
    customer:
      row.is_customer === 1 ? { salespersonId: row.salesperson_id } : null,
    supplier:
      row.is_supplier === 1 && row.supplier_kind !== null
        ? { kind: row.supplier_kind }
        : null,
  };
}

function toCatalogMaterial(row: RawMaterialRow): CatalogMaterial {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    group: row.material_group as CatalogMaterial["group"],
    unit: row.material_unit as CatalogMaterial["unit"],
    widthMm: row.width_mm,
    thicknessMic: row.thickness_mic,
    isOffcut: row.is_offcut === 1,
    kind: row.kind,
    active: row.status === "active",
  };
}

function toMaterialRow(row: RawMaterialRow): MaterialRow {
  return {
    id: row.id,
    code: row.code,
    name: shortName(row.name, row.full_name),
    fullName: externalName(row.full_name, "") || null,
    group: row.material_group as MaterialRow["group"],
    spec: row.material_spec,
    unit: row.material_unit as MaterialRow["unit"],
    widthMm: row.width_mm,
    thicknessMic: row.thickness_mic,
    isOffcut: row.is_offcut === 1,
    kind: row.kind,
    packKg: row.pack_kg,
    mixNote: row.mix_note,
    sizeMm: row.size_mm,
    colour: row.colour,
    lengthMm: row.length_mm,
    heightMm: row.height_mm,
    ply: row.ply,
    updatedAt: timeOf(row.updated_at).toISOString(),
  };
}

function toVoucherRow(row: RawVoucherRow): CashVoucherRow {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    category: row.category,
    partnerId: row.partner_id,
    employeeId: row.employee_id,
    account: row.account,
    unit: row.unit,
    amount: Number(row.amount),
    state: row.state,
    note: row.note,
    createdBy: row.created_by,
    postedBy: row.posted_by,
    postedAt: nullableTime(row.posted_at),
    settlementMonth: row.settlement_month,
    createdAt: timeOf(row.created_at),
    updatedAt: timeOf(row.updated_at),
  };
}

function toTransferRow(row: RawTransferRow): CashTransferRow {
  return {
    id: row.id,
    code: row.code,
    fromAccount: row.from_account,
    toAccount: row.to_account,
    unit: row.unit,
    amount: Number(row.amount),
    note: row.note,
    state: row.state,
    createdBy: row.created_by,
    createdAt: timeOf(row.created_at),
    updatedAt: timeOf(row.updated_at),
  };
}

function toFilmSaleRow(row: RawFilmSaleRow): FilmSaleRow {
  return {
    id: row.id,
    code: row.code,
    buyer: row.buyer,
    partnerId: row.partner_id,
    materialId: row.material_id,
    quantityMicros: Number(row.quantity_micros),
    quantityUnit: row.quantity_unit,
    unit: row.unit,
    unitPrice: Number(row.unit_price),
    subtotal: Number(row.subtotal),
    vatRate: Number(row.vat_rate),
    vatAmount: Number(row.vat_amount),
    total: Number(row.total),
    state: row.state,
    invoiced: Number(row.invoiced) === 1,
    invoiceNumber: row.invoice_number,
    note: row.note,
    createdBy: row.created_by,
    createdAt: timeOf(row.created_at),
    updatedAt: timeOf(row.updated_at),
  };
}

function toFilmPurchaseRow(row: RawFilmPurchaseRow): FilmPurchaseRow {
  return {
    id: row.id,
    code: row.code,
    seller: row.seller,
    partnerId: row.partner_id,
    filmSaleId: row.film_sale_id,
    materialId: row.material_id,
    quantityMicros: Number(row.quantity_micros),
    quantityUnit: row.quantity_unit,
    unit: row.unit,
    unitPrice: Number(row.unit_price),
    subtotal: Number(row.subtotal),
    vatRate: Number(row.vat_rate),
    vatAmount: Number(row.vat_amount),
    total: Number(row.total),
    warehouse: row.warehouse,
    state: row.state,
    note: row.note,
    createdBy: row.created_by,
    createdAt: timeOf(row.created_at),
    updatedAt: timeOf(row.updated_at),
  };
}

function toOutputView(
  row: RawOutputRow,
  materialsById: ReadonlyMap<string, CatalogMaterial>,
): BlowingOutputView {
  const material = materialsById.get(row.material_id);
  const createdAt = timeOf(Number(row.created_at));
  return {
    id: row.id,
    code: row.code,
    materialId: row.material_id,
    materialName: material?.name ?? row.material_id,
    materialFullName: material?.fullName ?? null,
    quantity: toQuantity(Number(row.quantity_micros)),
    note: row.note,
    createdBy: row.created_by,
    createdAt: createdAt.toISOString(),
    month: hoChiMinhMonth(createdAt),
  };
}

function screenStatements(
  env: Env,
  wantBlowing: boolean,
): D1PreparedStatement[] {
  const statements = [
    env.DB.prepare(
      "select id, code, name, full_name, tax_code, contact_name, contact_phone, shipping_address, " +
        "is_customer, payment_mode, salesperson_id, is_supplier, supplier_kind, brands_json, status, updated_at " +
        "from partner order by code",
    ),
    env.DB.prepare(
      "select id, code, name, full_name, material_group, material_spec, material_unit, width_mm, " +
        "thickness_mic, is_offcut, kind, pack_kg, mix_note, size_mm, colour, length_mm, height_mm, ply, status, updated_at " +
        "from material order by code",
    ),
    env.DB.prepare(
      "select id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, " +
        "created_by, posted_by, posted_at, settlement_month, created_at, updated_at from cash_voucher",
    ),
    env.DB.prepare(
      "select cash_voucher_id as cashVoucherId, allocated_amount as allocatedAmount from cash_voucher_line",
    ),
    env.DB.prepare(
      "select cvl.reference_id as voucherId, coalesce(sum(cvl.allocated_amount), 0) as total " +
        "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
        "where cv.kind = 'pay' and cv.category = 'customer_refund' and cv.state <> 'cancel' " +
        "and cvl.reference_type = 'cash_voucher' group by cvl.reference_id",
    ),
    env.DB.prepare("select id, name from employee order by name"),
    env.DB.prepare(
      "select id, code, from_account, to_account, unit, amount, note, state, created_by, created_at, updated_at " +
        "from cash_transfer order by created_at desc",
    ),
    env.DB.prepare(
      "select account, opening_balance as openingBalance from account_opening_balance",
    ),
    env.DB.prepare(
      "select id, code, buyer, partner_id, material_id, quantity_micros, quantity_unit, unit, unit_price, " +
        "subtotal, vat_rate, vat_amount, total, state, invoiced, invoice_number, note, created_by, created_at, updated_at " +
        "from blowing_film_sale order by created_at desc",
    ),
    env.DB.prepare(
      "select cv.id as voucherId, cv.state as state, cvl.reference_type as referenceType, " +
        "cvl.reference_id as referenceId, cvl.allocated_amount as allocatedAmount " +
        "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
        "where cv.kind = 'receive' and cv.category = 'film_sale_receipt' and cv.state in ('draft', 'posted') " +
        "and cvl.reference_type = 'film_sale'",
    ),
    env.DB.prepare(
      "select cv.id as voucherId, cv.state as state, cvl.reference_type as referenceType, " +
        "cvl.reference_id as referenceId, cvl.allocated_amount as allocatedAmount " +
        "from cash_voucher_line cvl join cash_voucher cv on cv.id = cvl.cash_voucher_id " +
        "where cv.kind = 'pay' and cv.category = 'supplier_payment' and cv.state in ('draft', 'unapproved', 'posted') " +
        "and cvl.reference_type in ('purchase_order', 'print_job')",
    ),
  ];
  if (!wantBlowing) return statements;
  return [
    ...statements,
    env.DB.prepare(
      "select id, code, seller, partner_id, film_sale_id, material_id, quantity_micros, quantity_unit, unit, " +
        "unit_price, subtotal, vat_rate, vat_amount, total, warehouse, state, note, created_by, created_at, updated_at " +
        "from film_purchase order by created_at desc",
    ),
    env.DB.prepare(
      "select id, code, material_id, quantity_micros, note, created_by, created_at " +
        "from blowing_output order by created_at desc, id desc",
    ),
  ];
}

async function readScreen(
  env: Env,
  request: Request,
  wantBlowing: boolean,
): Promise<MoneyScreenData | BlowingScreenData> {
  const now = new Date();
  const params = new URL(request.url).searchParams;
  const rawMonth = params.get("month");
  const open = params.get("open");
  const month =
    rawMonth !== null && isMonth(rawMonth) ? rawMonth : hoChiMinhMonth(now);
  const bounds = wantBlowing
    ? null
    : periodSeconds(params, LEDGER_PERIODS, now);
  const statements = screenStatements(env, wantBlowing);
  if (bounds !== null) {
    statements.push(
      env.DB.prepare(
        "select account, kind, state, sum(amount) as amount from cash_voucher where state = 'posted' group by account, kind",
      ),
      env.DB.prepare(
        "select from_account as fromAccount, to_account as toAccount, state, sum(amount) as amount from cash_transfer where state = 'posted' group by from_account, to_account",
      ),
      env.DB.prepare(
        "select id, code, kind, category, account, amount, note, state, settlement_month as settlementMonth, created_at as createdAtSec from cash_voucher where unit = 'blowing_machine' and state in ('posted', 'unapproved') order by created_at desc",
      ),
    );
    statements[2] = env.DB.prepare(
      "select id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, " +
        "created_by, posted_by, posted_at, settlement_month, created_at, updated_at from cash_voucher " +
        "where (created_at >= ? and created_at < ?) or id = ?",
    ).bind(bounds.from, bounds.until, open);
    statements[6] = env.DB.prepare(
      "select id, code, from_account, to_account, unit, amount, note, state, created_by, created_at, updated_at " +
        "from cash_transfer where created_at >= ? and created_at < ? order by created_at desc",
    ).bind(bounds.from, bounds.until);
  }
  const compose = params.get("compose");
  const includeRefundOptions =
    bounds !== null && (compose === "pay" || compose === "refund");
  if (includeRefundOptions) {
    statements.push(
      env.DB.prepare(
        "select id, code, kind, category, partner_id, employee_id, account, unit, amount, state, note, " +
          "created_by, posted_by, posted_at, settlement_month, created_at, updated_at from cash_voucher " +
          "where kind = 'receive' and category = 'customer_receipt' and state = 'posted' and partner_id is not null",
      ),
    );
  }
  const periodOpeningIndex = statements.length;
  if (bounds !== null) {
    statements.push(
      env.DB.prepare(
        "select account, kind, state, sum(amount) as amount from cash_voucher where state = 'posted' and created_at < ? group by account, kind",
      ).bind(bounds.from),
      env.DB.prepare(
        "select from_account as fromAccount, to_account as toAccount, state, sum(amount) as amount from cash_transfer where state = 'posted' and created_at < ? group by from_account, to_account",
      ).bind(bounds.from),
    );
  }
  const [results, orderViews, supplierDocuments] = await Promise.all([
    env.DB.batch(statements),
    listOrderViews(env),
    listSupplierDocuments(env),
  ]);
  const partnerRows = resultRows<RawPartnerRow>(results[0]);
  const materialRows = resultRows<RawMaterialRow>(results[1]);
  const voucherRaw = resultRows<RawVoucherRow>(results[2]);
  const partners = partnerRows.map(toCatalogPartner);
  const materials = materialRows.map(toCatalogMaterial);
  const voucherRows = voucherRaw.map(toVoucherRow);
  const voucherLines = resultRows<{
    cashVoucherId: string;
    allocatedAmount: number;
  }>(results[3]).map((row) => ({
    cashVoucherId: row.cashVoucherId,
    allocatedAmount: Number(row.allocatedAmount),
  }));
  const refundedBy = new Map(
    resultRows<{ voucherId: string; total: number }>(results[4]).map((row) => [
      row.voucherId,
      Number(row.total ?? 0),
    ]),
  );
  const employees = resultRows<{ id: string; name: string }>(results[5]);
  const transfers = transfersFromRows(
    resultRows<RawTransferRow>(results[6]).map(toTransferRow),
  );
  const openings = openingBalancesFromRows(
    resultRows<{ account: string; openingBalance: number }>(results[7]),
  );
  const filmSaleRecords = resultRows<RawFilmSaleRow>(results[8]).map(
    toFilmSaleRow,
  );
  const filmSaleAllocations = resultRows<{
    voucherId: string;
    state: FilmSaleAllocation["state"];
    referenceType: FilmSaleAllocation["referenceType"];
    referenceId: string;
    allocatedAmount: number;
  }>(results[9]).map((row) => ({
    ...row,
    allocatedAmount: Number(row.allocatedAmount),
  }));
  const supplierAllocations = resultRows<{
    voucherId: string;
    state: SupplierAllocation["state"];
    referenceType: SupplierAllocation["referenceType"];
    referenceId: string;
    allocatedAmount: number;
  }>(results[10]).map((row) => ({
    ...row,
    allocatedAmount: Number(row.allocatedAmount),
  }));
  const filmPurchases = wantBlowing
    ? resultRows<RawFilmPurchaseRow>(results[11]).map(toFilmPurchaseRow)
    : [];
  const outputRows = wantBlowing ? resultRows<RawOutputRow>(results[12]) : [];
  const blowingLedgerRows: BlowingVoucherRaw[] =
    bounds !== null
      ? resultRows<BlowingVoucherRaw>(results[13])
      : voucherRaw
          .filter(
            (row) =>
              row.unit === "blowing_machine" &&
              (row.state === "posted" || row.state === "unapproved"),
          )
          .map((row) => ({
            id: row.id,
            code: row.code,
            kind: row.kind,
            category: row.category,
            account: row.account,
            amount: Number(row.amount),
            note: row.note,
            state: row.state,
            settlementMonth: row.settlement_month,
            createdAtSec: Number(row.created_at),
          }))
          .sort((left, right) => right.createdAtSec - left.createdAtSec);
  const reads: BoardReads = {
    partners,
    orderViews,
    supplierDocuments,
    supplierAllocations,
    filmSaleRecords,
    filmSaleAllocations,
    materials,
    blowingLedgerRows,
  };
  const vouchers = cashVouchersFromRows(
    voucherRows,
    voucherLines,
    refundedBy,
    partners,
    employees,
  );
  const [
    receivables,
    payables,
    blowingReceivables,
    blowingPayables,
    blowingInternalDebts,
    blowing,
  ] = await Promise.all([
    receivablesByPartner(env, reads),
    payablesByPartner(env, reads),
    blowingReceivablesByPartner(env, reads),
    blowingPayablesByPartner(env, reads),
    blowingInternalDebtsBySeller(env, month, reads),
    blowingBoard(env, reads),
  ]);
  const focusedVoucher =
    bounds === null ? undefined : vouchers.find((row) => row.id === open);
  const visibleVouchers =
    bounds === null
      ? vouchers
      : vouchers.filter((row) => {
          const created = Date.parse(row.createdAt) / 1000;
          return created >= bounds.from && created < bounds.until;
        });
  const refundOptions = includeRefundOptions
    ? cashVouchersFromRows(
        resultRows<RawVoucherRow>(results[14]).map(toVoucherRow),
        voucherLines,
        refundedBy,
        partners,
        employees,
      ).flatMap((row) => {
        const { id, account, createdAt, unallocatedAmount, partnerId } = row;
        return partnerId === null ||
          refundReceipts([row], partnerId).length === 0
          ? []
          : [{ id, account, createdAt, unallocatedAmount, partnerId }];
      })
    : undefined;
  const periodOpeningBalances = bounds === null ? undefined : { ...openings };
  if (periodOpeningBalances !== undefined) {
    const carriedIn = accountBoard(
      resultRows<Parameters<typeof accountBoard>[0][number]>(
        results[periodOpeningIndex],
      ),
      resultRows<Parameters<typeof accountBoard>[1][number]>(
        results[periodOpeningIndex + 1],
      ),
      openings,
    );
    for (const { account, balance } of carriedIn.items)
      periodOpeningBalances[account] = balance;
  }
  const base: MoneyScreenData = {
    receivables,
    payables,
    blowingReceivables,
    blowingPayables,
    blowingInternalDebts,
    accounts:
      bounds === null
        ? accountBoard(vouchers, transfers, openings)
        : accountBoard(
            resultRows<Parameters<typeof accountBoard>[0][number]>(results[11]),
            resultRows<Parameters<typeof accountBoard>[1][number]>(results[12]),
            openings,
          ),
    ...(periodOpeningBalances === undefined ? {} : { periodOpeningBalances }),
    vouchers: visibleVouchers,
    ...(refundOptions === undefined ? {} : { refundOptions }),
    ...(focusedVoucher === undefined ? {} : { focusedVoucher }),
    transfers,
    blowing,
    partners: partnerRows
      .filter((row) => row.status === "active")
      .map(toWirePartner),
    people: employees.map((person) => ({ id: person.id, name: person.name })),
  };
  if (!wantBlowing) return base;
  const materialsById = new Map(
    materials.map((material) => [material.id, material]),
  );
  return {
    ...base,
    materials: materialRows
      .filter((row) => row.status === "active")
      .map(toMaterialRow),
    outputs: outputRows.map((row) => toOutputView(row, materialsById)),
    purchases: filmPurchaseViewsFrom(filmPurchases, materials, partners),
  };
}

export async function moneyScreen(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  return json(await readScreen(env, request, false), 200);
}

export async function blowingScreen(
  env: Env,
  request: Request,
): Promise<Response> {
  const session = await sessionFor(env, request);
  if (!session) return unauthorized();
  if (permissionLevel(session, "record_payment_voucher") !== "allow")
    return forbidden();
  return json(await readScreen(env, request, true), 200);
}
