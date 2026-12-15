import { labelFor, labelMap, type TextOf } from "../../../labels/index.ts";
import { formatDong } from "../../platform/public.ts";
import { externalName, type SupplierKind } from "../../catalog/public.ts";
import {
  ACCOUNTS,
  ACCOUNTING_UNITS,
  categoryAccountCode,
  type AccountingUnit,
  type BlowingLine,
  type FinancialAccount,
  type LedgerRow,
  type MoneyBoard,
  type MoneyErrorCode,
  type PartnerPaymentMode,
  type PayCategory,
  type ReceiveCategory,
  type TimeSpan,
  type VoucherCategory,
  type VoucherKind,
  type VoucherState,
} from "../../cash/public.ts";

export const MONEY_TABS = [
  {
    id: "cashbook",
    label: labelFor("money", "cashbook"),
    testId: "money-tab-cashbook",
    tone: "cashbook",
  },
  {
    id: "receivable",
    label: labelFor("money", "receivable"),
    testId: "money-tab-receivable",
    tone: "receivable",
  },
  {
    id: "payable",
    label: labelFor("money", "payable"),
    testId: "money-tab-payable",
    tone: "payable",
  },
  {
    id: "accounts",
    label: labelFor("field", "account"),
    testId: "money-tab-accounts",
    tone: "accounts",
  },
] as const;

export const TIME_SPAN_LABEL = labelMap("time_span") satisfies Record<
  TimeSpan,
  string
>;

const STATE_LABEL = labelMap("cash_voucher_state") satisfies Record<
  VoucherState,
  string
>;

const CASH_KIND_LABEL = labelMap("cash_kind");

const RECEIPT_CATEGORY_LABEL = {
  customer_receipt: labelFor("cash_category", "customer_receipt"),
  film_sale_receipt: labelFor("cash_category", "film_sale_receipt"),
  scrap_sale: labelFor("cash_category", "scrap_sale"),
  advance_return: labelFor("cash_category", "advance_return"),
  bank_interest: labelFor("cash_category", "bank_interest"),
  supplier_refund: labelFor("cash_category", "supplier_refund"),
  other: labelFor("cash_category", "receive_other"),
} as const satisfies Record<ReceiveCategory, string>;

const PAYMENT_CATEGORY_LABEL = {
  supplier_payment: labelFor("cash_category", "supplier_payment"),
  customer_refund: labelFor("cash_category", "customer_refund"),
  salary: labelFor("cash_category", "salary"),
  staff_advance: labelFor("cash_category", "staff_advance"),
  raw_material_purchase: labelFor("cash_category", "raw_material_purchase"),
  tools_purchase: labelFor("cash_category", "tools_purchase"),
  machinery_purchase: labelFor("cash_category", "machinery_purchase"),
  tax_payment: labelFor("cash_category", "tax_payment"),
  social_insurance: labelFor("cash_category", "social_insurance"),
  operations: labelFor("cash_category", "operations"),
  loan_interest: labelFor("cash_category", "loan_interest"),
  logistics: labelFor("cash_category", "logistics"),
  office_expense: labelFor("cash_category", "office_expense"),
  other: labelFor("cash_category", "pay_other"),
} as const satisfies Record<PayCategory | "customer_refund", string>;

const ACCOUNT_LABEL = labelMap("account") satisfies Record<
  FinancialAccount,
  string
>;

const UNIT_LABEL = labelMap("accounting_unit") satisfies Record<
  AccountingUnit,
  string
>;

const SUPPLIER_KIND_LABEL = labelMap("supplier_kind");
const PAYMENT_MODE_LABEL = labelMap("payment_mode");

export function supplierKindLabel(kind: SupplierKind): string {
  return SUPPLIER_KIND_LABEL[kind];
}

export function paymentModeLabel(mode: PartnerPaymentMode): string {
  return PAYMENT_MODE_LABEL[mode];
}

type UiErrorCode =
  MoneyErrorCode | "invalid_blowing_output" | "no_permission" | "unauthorized";

const ERROR_LABEL: Record<UiErrorCode, string> = {
  invalid_voucher_amount: labelFor("error", "invalid_voucher_amount"),
  allocation_exceeds_amount: labelFor("error", "allocation_exceeds_amount"),
  allocation_exceeds_payable: labelFor("error", "allocation_exceeds_payable"),
  over_refund_exceeds_credit: labelFor("error", "over_refund_exceeds_credit"),
  no_permission_refund: labelFor("error", "no_permission_refund"),
  voucher_self_approval: labelFor("error", "voucher_self_approval"),
  invalid_voucher_state: labelFor("error", "invalid_voucher_state"),
  voucher_not_editable: labelFor("error", "voucher_not_editable"),
  settled_month_locked: labelFor("error", "settled_month_locked"),
  invalid_customer: labelFor("error", "invalid_customer"),
  missing_reason: labelFor("error", "missing_reason"),
  order_not_found: labelFor("error", "order_not_found"),
  invalid_order_state: labelFor("error", "invalid_order_state"),
  invalid_allocation: labelFor("error", "invalid_allocation"),
  invalid_category: labelFor("error", "invalid_category"),
  invalid_partner: labelFor("error", "invalid_partner"),
  invalid_employee: labelFor("error", "invalid_employee"),
  refund_target_missing: labelFor("error", "refund_target_missing"),
  invalid_counter_account: labelFor("error", "invalid_counter_account"),
  voucher_not_found: labelFor("error", "voucher_not_found"),
  invalid_account: labelFor("error", "invalid_account"),
  invalid_opening_balance: labelFor("error", "invalid_opening_balance"),
  invalid_unit: labelFor("error", "invalid_unit"),
  invalid_kind: labelFor("error", "invalid_kind"),
  invalid_page: labelFor("error", "invalid_page"),
  invalid_span: labelFor("error", "invalid_span"),
  invalid_reference: labelFor("error", "invalid_reference"),
  invalid_month: labelFor("error", "invalid_month"),
  already_settled: labelFor("error", "already_settled"),
  draft_voucher_exists: labelFor("error", "draft_voucher_exists"),
  month_not_closed: labelFor("error", "month_not_closed"),
  invalid_film_sale: labelFor("error", "invalid_film_sale"),
  film_sale_not_found: labelFor("error", "film_sale_not_found"),
  invalid_film_sale_state: labelFor("error", "invalid_film_sale_state"),
  invalid_blowing_output: labelFor("error", "invalid_blowing_output"),
  payout_exceeds_share: labelFor("error", "payout_exceeds_share"),
  invalid_owner: labelFor("error", "invalid_owner"),
  scrap_sale_not_found: labelFor("error", "scrap_sale_not_found"),
  scrap_sale_linked: labelFor("error", "scrap_sale_linked"),
  no_permission: labelFor("error", "no_permission"),
  unauthorized: labelFor("error", "unauthorized"),
};

const UNKNOWN_ERROR = labelFor("refusal", "unknown_error");

export { formatDong };

export type GridField = { label: string; value: string };

function isUiErrorCode(code: string): code is UiErrorCode {
  return Object.hasOwn(ERROR_LABEL, code);
}

export function moneyErrorLabel(code: MoneyErrorCode | string): string {
  if (code === "concurrent_edit") return labelFor("refusal", "concurrent_edit");
  if (isUiErrorCode(code)) return ERROR_LABEL[code];
  return UNKNOWN_ERROR;
}

export function moneyKpiDisplayValues(board: MoneyBoard): {
  cashbook: string;
  receivable: string;
  payable: string;
  accounts: string;
} {
  const cashbookFlow = board.vouchers.reduce((sum, row) => {
    if (row.state !== "posted") return sum;
    return sum + (row.kind === "receive" ? row.amount : -row.amount);
  }, 0);
  return {
    cashbook: formatDong(cashbookFlow),
    receivable: formatDong(board.receivables.total),
    payable: formatDong(board.payables.total),
    accounts: formatDong(board.accounts.total),
  };
}

export function stateLabel(state: VoucherState): TextOf<"cash_voucher_state"> {
  return STATE_LABEL[state];
}

function isReceiveCategory(
  category: VoucherCategory,
): category is ReceiveCategory {
  return category in RECEIPT_CATEGORY_LABEL;
}

function isPaymentCategory(
  category: VoucherCategory,
): category is PayCategory | "customer_refund" {
  return category in PAYMENT_CATEGORY_LABEL;
}

export function categoryLabel(
  category: VoucherCategory,
  kind?: VoucherKind,
): string {
  if (kind === "receive")
    return isReceiveCategory(category)
      ? (RECEIPT_CATEGORY_LABEL[category] ?? category)
      : category;
  if (kind === "pay")
    return isPaymentCategory(category)
      ? (PAYMENT_CATEGORY_LABEL[category] ?? category)
      : category;
  if (category === "other") return labelFor("cash_category", "unspecified");
  return (
    (isReceiveCategory(category)
      ? RECEIPT_CATEGORY_LABEL[category]
      : undefined) ??
    (isPaymentCategory(category)
      ? PAYMENT_CATEGORY_LABEL[category]
      : undefined) ??
    category
  );
}

export function accountLabel(account: FinancialAccount): string {
  return ACCOUNT_LABEL[account];
}

export function unitLabel(unit: AccountingUnit): string {
  return UNIT_LABEL[unit];
}

export function kindLabel(kind: LedgerRow["kind"]): TextOf<"cash_kind"> {
  return CASH_KIND_LABEL[kind];
}

export function categoryWithAccount(
  category: VoucherCategory,
  kind: VoucherKind,
): string {
  return `${categoryAccountCode(kind, category)} · ${categoryLabel(category, kind)}`;
}

export function ledgerSubject(row: LedgerRow): string {
  if (row.employeeName !== null && row.employeeName !== "")
    return row.employeeName;
  if (row.partnerName !== null && row.partnerName !== "")
    return row.partnerName;
  return row.note ?? "";
}

/** CSV/export subject: partner shows `full_name || name`, other rows unchanged. */
export function ledgerSubjectExternal(row: LedgerRow): string {
  if (row.employeeName !== null && row.employeeName !== "")
    return row.employeeName;
  if (row.partnerName !== null && row.partnerName !== "")
    return externalName(row.partnerFullName, row.partnerName);
  return row.note ?? "";
}

export function ledgerGrid(row: LedgerRow): readonly GridField[] {
  const fields: GridField[] = [
    { label: labelFor("field", "cash_kind"), value: kindLabel(row.kind) },
    {
      label: labelFor("field", "cash_category"),
      value: categoryWithAccount(row.category, row.kind),
    },
    { label: labelFor("accounting_unit", "unit"), value: unitLabel(row.unit) },
    { label: labelFor("field", "account"), value: accountLabel(row.account) },
    { label: labelFor("field", "amount"), value: formatDong(row.amount) },
  ];
  if (row.kind === "receive" && row.category === "customer_receipt") {
    fields.push({
      label: labelFor("field", "unallocated_amount"),
      value: formatDong(row.unallocatedAmount),
    });
  }
  return fields;
}

export function blowingGrid(row: BlowingLine): readonly GridField[] {
  return [
    { label: labelFor("field", "cash_kind"), value: kindLabel(row.kind) },
    {
      label: labelFor("field", "cash_category"),
      value: categoryWithAccount(row.category, row.kind),
    },
    { label: labelFor("accounting_unit", "unit"), value: unitLabel(row.unit) },
    { label: labelFor("field", "account"), value: accountLabel(row.account) },
    { label: labelFor("field", "amount"), value: formatDong(row.amount) },
  ];
}

export const ACCOUNT_CHOICES = ACCOUNTS;

export const UNIT_CHOICES = ACCOUNTING_UNITS;

export const LEDGER_FILTERS = [
  { id: "all", label: labelFor("time_span", "all") },
  { id: "draft", label: labelFor("cash_voucher_state", "draft") },
  { id: "unapproved", label: labelFor("cash_voucher_state", "unapproved") },
  { id: "posted", label: labelFor("cash_voucher_state", "posted") },
  { id: "cancel", label: labelFor("cash_voucher_state", "cancel") },
] as const;
