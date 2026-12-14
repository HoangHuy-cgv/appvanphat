import { isOneOf } from "../../platform/model/record.ts";

export const VOUCHER_KINDS = ["receive", "pay"] as const;
export type VoucherKind = (typeof VOUCHER_KINDS)[number];

type CategoryParty =
  | "customer"
  | "supplier"
  | "employee"
  | "employee_optional"
  | "partner_optional"
  | "none";
type CategoryAllocation =
  "sales_order" | "supplier_document" | "refund" | "film_sale" | "none";

export type CategorySpec = {
  code: string;
  kind: VoucherKind;
  party: CategoryParty;
  allocation: CategoryAllocation;
  manual: boolean;
  accountCode: string;
};

export const RECEIPT_CATEGORY_SPECS = [
  {
    code: "customer_receipt",
    kind: "receive",
    party: "customer",
    allocation: "sales_order",
    manual: true,
    accountCode: "131",
  },
  {
    code: "film_sale_receipt",
    kind: "receive",
    party: "customer",
    allocation: "film_sale",
    manual: true,
    accountCode: "131",
  },
  {
    code: "scrap_sale",
    kind: "receive",
    party: "none",
    allocation: "none",
    manual: true,
    accountCode: "711",
  },
  {
    code: "advance_return",
    kind: "receive",
    party: "employee_optional",
    allocation: "none",
    manual: true,
    accountCode: "141",
  },
  {
    code: "bank_interest",
    kind: "receive",
    party: "none",
    allocation: "none",
    manual: true,
    accountCode: "515",
  },
  {
    code: "supplier_refund",
    kind: "receive",
    party: "supplier",
    allocation: "none",
    manual: true,
    accountCode: "331",
  },
  {
    code: "other",
    kind: "receive",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "711",
  },
] as const satisfies readonly CategorySpec[];

export const PAYMENT_CATEGORY_SPECS = [
  {
    code: "supplier_payment",
    kind: "pay",
    party: "supplier",
    allocation: "supplier_document",
    manual: true,
    accountCode: "331",
  },
  {
    code: "customer_refund",
    kind: "pay",
    party: "customer",
    allocation: "refund",
    manual: false,
    accountCode: "131",
  },
  {
    code: "salary",
    kind: "pay",
    party: "employee",
    allocation: "none",
    manual: true,
    accountCode: "334",
  },
  {
    code: "staff_advance",
    kind: "pay",
    party: "employee_optional",
    allocation: "none",
    manual: true,
    accountCode: "141",
  },
  {
    code: "raw_material_purchase",
    kind: "pay",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "152",
  },
  {
    code: "tools_purchase",
    kind: "pay",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "153",
  },
  {
    code: "machinery_purchase",
    kind: "pay",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "211",
  },
  {
    code: "tax_payment",
    kind: "pay",
    party: "none",
    allocation: "none",
    manual: true,
    accountCode: "333",
  },
  {
    code: "social_insurance",
    kind: "pay",
    party: "none",
    allocation: "none",
    manual: true,
    accountCode: "338",
  },
  {
    code: "operations",
    kind: "pay",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "627",
  },
  {
    code: "loan_interest",
    kind: "pay",
    party: "none",
    allocation: "none",
    manual: true,
    accountCode: "635",
  },
  {
    code: "logistics",
    kind: "pay",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "641",
  },
  {
    code: "office_expense",
    kind: "pay",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "642",
  },
  {
    code: "other",
    kind: "pay",
    party: "partner_optional",
    allocation: "none",
    manual: true,
    accountCode: "811",
  },
] as const satisfies readonly CategorySpec[];

type ManualPaySpec = Extract<
  (typeof PAYMENT_CATEGORY_SPECS)[number],
  { manual: true }
>;

export type ReceiveCategory = (typeof RECEIPT_CATEGORY_SPECS)[number]["code"];
export type PayCategory = ManualPaySpec["code"];
export type VoucherCategory =
  ReceiveCategory | (typeof PAYMENT_CATEGORY_SPECS)[number]["code"];

export const PAY_CATEGORIES: readonly PayCategory[] =
  PAYMENT_CATEGORY_SPECS.filter(
    (spec): spec is ManualPaySpec => spec.manual,
  ).map((spec) => spec.code);

export const VOUCHER_CATEGORIES: readonly VoucherCategory[] = [
  ...new Set<VoucherCategory>(
    [...RECEIPT_CATEGORY_SPECS, ...PAYMENT_CATEGORY_SPECS].map(
      (spec) => spec.code,
    ),
  ),
];

export const ACCOUNTS = ["sacom", "acb", "vietcom", "cash"] as const;
export type FinancialAccount = (typeof ACCOUNTS)[number];

export const ACCOUNTING_UNITS = ["van_phat", "blowing_machine"] as const;
export type AccountingUnit = (typeof ACCOUNTING_UNITS)[number];

export const VOUCHER_STATES = [
  "draft",
  "unapproved",
  "posted",
  "cancel",
] as const;
export type VoucherState = (typeof VOUCHER_STATES)[number];

export const VOUCHER_REF_TYPES = [
  "sales_order",
  "purchase_order",
  "receipt",
  "print_job",
  "cash_voucher",
  "film_sale",
] as const;
export type VoucherRefType = (typeof VOUCHER_REF_TYPES)[number];

export const MONEY_ERROR_CODES = [
  "invalid_voucher_amount",
  "allocation_exceeds_amount",
  "allocation_exceeds_payable",
  "over_refund_exceeds_credit",
  "no_permission_refund",
  "invalid_voucher_state",
  "settled_month_locked",
  "invalid_customer",
  "order_not_found",
  "invalid_order_state",
  "invalid_allocation",
  "invalid_category",
  "invalid_partner",
  "invalid_employee",
  "refund_target_missing",
  "missing_reason",
  "invalid_counter_account",
  "voucher_not_found",
  "invalid_account",
  "invalid_opening_balance",
  "invalid_unit",
  "invalid_kind",
  "invalid_page",
  "invalid_span",
  "invalid_reference",
  "invalid_month",
  "already_settled",
  "draft_voucher_exists",
  "month_not_closed",
  "invalid_film_sale",
  "film_sale_not_found",
  "invalid_film_sale_state",
  "payout_exceeds_share",
  "invalid_owner",
  "voucher_self_approval",
  "voucher_not_editable",
  "scrap_sale_not_found",
  "scrap_sale_linked",
] as const;
export type MoneyErrorCode = (typeof MONEY_ERROR_CODES)[number];

export class MoneyError extends Error {
  readonly code: MoneyErrorCode;

  constructor(code: MoneyErrorCode, message: string) {
    super(message);
    this.name = "MoneyError";
    this.code = code;
  }
}

export function categorySpec(
  kind: VoucherKind,
  category: string,
): CategorySpec {
  const specs =
    kind === "receive" ? RECEIPT_CATEGORY_SPECS : PAYMENT_CATEGORY_SPECS;
  const found = specs.find((spec) => spec.code === category);
  if (!found) {
    throw new MoneyError(
      "invalid_category",
      `${String(category)} is not a category for ${kind}`,
    );
  }
  return found;
}

export function parseCategoryOf(
  kind: VoucherKind,
  raw: unknown,
  manualOnly = false,
): VoucherCategory {
  if (typeof raw !== "string") {
    throw new MoneyError(
      "invalid_category",
      `${String(raw)} is not a category for ${kind}`,
    );
  }
  const spec = categorySpec(kind, raw);
  if (manualOnly && !spec.manual) {
    throw new MoneyError(
      "invalid_category",
      `${raw} is not offered by the ordinary payment form`,
    );
  }
  if (!isOneOf(VOUCHER_CATEGORIES, spec.code)) {
    throw new MoneyError(
      "invalid_category",
      `${String(raw)} is not a category for ${kind}`,
    );
  }
  return spec.code;
}

export function categoryAccountCode(
  kind: VoucherKind,
  category: string,
): string {
  return categorySpec(kind, category).accountCode;
}

export type VoucherLineInput = {
  referenceType: VoucherRefType;
  referenceId: string;
  allocatedAmount: number;
};

type VoucherLineView = VoucherLineInput & {
  id: string;
  referenceCode: string | null;
};

export type VoucherHistoryEntry = {
  actorId: string;
  actorName: string | null;
  entity: string;
  field: string;
  before: string | null;
  after: string | null;
  reason: string | null;
  at: number;
};

export type VoucherView = {
  id: string;
  code: string;
  kind: VoucherKind;
  category: VoucherCategory;
  partnerId: string | null;
  partnerCode: string | null;
  partnerName: string | null;
  partnerLegalName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  account: FinancialAccount;
  unit: AccountingUnit;
  amount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
  state: VoucherState;
  note: string | null;
  createdBy: string;
  createdByName: string | null;
  postedBy: string | null;
  postedByName: string | null;
  postedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lines: VoucherLineView[];
  history: VoucherHistoryEntry[];
};

export type OrderVoucherSummary = {
  id: string;
  lineId: string;
  code: string;
  state: VoucherState;
  account: FinancialAccount;
  amount: number;
  allocatedAmount: number;
  lineCount: number;
  createdBy: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

export type UnallocatedReceiptSummary = {
  id: string;
  code: string;
  account: FinancialAccount;
  amount: number;
  unallocatedAmount: number;
  note: string | null;
  createdAt: string;
};

export function parseVoucherAmount(value: unknown): number {
  const amount: unknown = typeof value === "string" ? Number(value) : value;
  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    throw new MoneyError(
      "invalid_voucher_amount",
      "Số tiền phải là số nguyên dương trong giới hạn an toàn",
    );
  }
  return amount;
}

export function parseAccount(value: unknown): FinancialAccount {
  for (const account of ACCOUNTS) {
    if (value === account) return account;
  }
  throw new MoneyError(
    "invalid_account",
    `${String(value)} is not a supported account`,
  );
}

export function parseAccountingUnit(value: unknown): AccountingUnit {
  if (value === undefined || value === null || value === "") return "van_phat";
  for (const unit of ACCOUNTING_UNITS) {
    if (value === unit) return unit;
  }
  throw new MoneyError(
    "invalid_unit",
    `${String(value)} is not a valid accounting unit`,
  );
}

export function parseVoucherState(value: unknown): VoucherState {
  for (const state of VOUCHER_STATES) {
    if (value === state) return state;
  }
  throw new MoneyError(
    "invalid_voucher_state",
    `${String(value)} is not a voucher state`,
  );
}

export function parseVoucherRefType(value: unknown): VoucherRefType {
  for (const refType of VOUCHER_REF_TYPES) {
    if (value === refType) return refType;
  }
  throw new MoneyError(
    "invalid_reference",
    `${String(value)} is not a voucher reference`,
  );
}

export function computeUnallocatedAmount(
  voucherAmount: number,
  allocatedLinesSum: number,
  postedRefundLinesTargetingVoucher: number,
): number {
  return Math.max(
    0,
    voucherAmount - allocatedLinesSum - postedRefundLinesTargetingVoucher,
  );
}

export function assertAllocationsWithinAmount(
  voucherAmount: number,
  lines: readonly Pick<VoucherLineInput, "allocatedAmount">[],
): number {
  const totalAllocated = lines.reduce(
    (sum, line) => sum + line.allocatedAmount,
    0,
  );
  if (totalAllocated > voucherAmount) {
    throw new MoneyError(
      "allocation_exceeds_amount",
      `allocated total ${totalAllocated} exceeds voucher amount ${voucherAmount}`,
    );
  }
  return totalAllocated;
}

export function initialVoucherState(
  role: string,
  category: VoucherCategory,
  kind: VoucherKind,
): Exclude<VoucherState, "cancel"> {
  if (role === "director") return "posted";
  if (role === "accountant") {
    if (kind === "pay" && category !== "customer_refund") return "unapproved";
    return category === "customer_refund" ? "draft" : "posted";
  }
  return "draft";
}
