import {
  assertAllocationsWithinAmount,
  categorySpec,
  MoneyError,
  ordersForPartner,
  parseTransferLegs,
  parseVoucherAmount,
  refundReceipts,
  type AccountingUnit,
  type FinancialAccount,
  type FilmBuyer,
  type PayCategory,
  type ReceiveCategory,
  type VoucherKind,
  type VoucherState,
} from "../../cash/public.ts";
import type { MoneyDesk, PartyOption, PersonOption } from "./types.ts";
import type { ComposeDocument, MoneyRoute } from "./lens.ts";

export type MoneyFields = {
  account: FinancialAccount;
  unit: AccountingUnit;
  amount: string;
  note: string;
};

export const RECEIVE_CHOICE_ORDER = [
  "customer_receipt",
  "film_sale_receipt",
  "scrap_sale",
  "advance_return",
  "bank_interest",
  "supplier_refund",
  "other",
] as const satisfies readonly ReceiveCategory[];

type UncoveredReceive = Exclude<
  ReceiveCategory,
  (typeof RECEIVE_CHOICE_ORDER)[number]
>;
const RECEIVE_CHOICES_COVERED: UncoveredReceive extends never ? true : never =
  true;
void RECEIVE_CHOICES_COVERED;

export type ReceiveDraft = {
  document: "receive";
  category: ReceiveCategory;
  fields: MoneyFields;
  partnerId: string | null;
  employeeId: string | null;
  allocations: readonly { orderId: string; amount: string }[];
};

export type PayDraft = { document: "pay"; fields: MoneyFields } & (
  | { category: "salary"; employeeId: string }
  | { category: "staff_advance"; employeeId: string | null }
  | { category: "supplier_payment"; partnerId: string }
  | {
      category: Exclude<
        PayCategory,
        "salary" | "staff_advance" | "supplier_payment"
      >;
      partnerId: string | null;
    }
);

export type RefundDraft = {
  document: "refund";
  fields: MoneyFields;
  partnerId: string;
  voucherId: string;
};

export type TransferDraft = {
  document: "transfer";
  unit: AccountingUnit;
  amount: string;
  note: string;
  fromAccount: FinancialAccount;
  toAccount: FinancialAccount;
};

type ComposeDraft = ReceiveDraft | PayDraft | RefundDraft | TransferDraft;

type PayChoice =
  { document: "pay"; category: PayCategory } | { document: "refund" };

export const PAY_CHOICE_ORDER = [
  { document: "pay", category: "supplier_payment" },
  { document: "refund" },
  { document: "pay", category: "salary" },
  { document: "pay", category: "staff_advance" },
  { document: "pay", category: "raw_material_purchase" },
  { document: "pay", category: "tools_purchase" },
  { document: "pay", category: "machinery_purchase" },
  { document: "pay", category: "tax_payment" },
  { document: "pay", category: "social_insurance" },
  { document: "pay", category: "operations" },
  { document: "pay", category: "loan_interest" },
  { document: "pay", category: "logistics" },
  { document: "pay", category: "office_expense" },
  { document: "pay", category: "other" },
] as const satisfies readonly PayChoice[];

type UncoveredPay = Exclude<
  PayCategory,
  Extract<(typeof PAY_CHOICE_ORDER)[number], { document: "pay" }>["category"]
>;
const PAY_CHOICES_COVERED: UncoveredPay extends never ? true : never = true;
void PAY_CHOICES_COVERED;

export type MoneyCommand =
  | {
      kind: "create-receipt";
      category: ReceiveCategory;
      partnerId: string | null;
      employeeId: string | null;
      account: FinancialAccount;
      unit: AccountingUnit;
      amount: number;
      note: string | null;
      allocations: readonly { orderId: string; allocatedAmount: number }[];
    }
  | {
      kind: "create-payment";
      category: PayCategory;
      account: FinancialAccount;
      unit: AccountingUnit;
      amount: number;
      note: string | null;
      partnerId: string | null;
      employeeId: string | null;
    }
  | {
      kind: "create-refund";
      partnerId: string;
      voucherId: string;
      account: FinancialAccount;
      unit: AccountingUnit;
      amount: number;
      note: string | null;
    }
  | {
      kind: "create-transfer";
      fromAccount: FinancialAccount;
      toAccount: FinancialAccount;
      unit: AccountingUnit;
      amount: number;
      note: string | null;
    }
  | {
      kind: "set-opening-balance";
      account: FinancialAccount;
      amount: string;
      reason: string | null;
    }
  | { kind: "post"; voucherId: string }
  | { kind: "cancel"; voucherId: string; reason: string | null }
  | {
      kind: "allocate";
      voucherId: string;
      orderId: string;
      allocatedAmount: number;
    }
  | {
      kind: "edit-voucher";
      voucherId: string;
      account: FinancialAccount;
      unit: AccountingUnit;
      amount: number;
      note: string | null;
      allocations?: readonly {
        referenceType:
          "sales_order" | "film_sale" | "purchase_order" | "print_job";
        referenceId: string;
        allocatedAmount: number;
      }[];
      updatedAt?: string | null;
    }
  | {
      kind: "record-blowing-output";
      materialId: string;
      quantity: string;
      note: string | null;
    }
  | {
      kind: "create-film-sale";
      buyer: FilmBuyer;
      seller?: FilmBuyer;
      partnerId: string | null;
      customerId?: string | null;
      materialId: string;
      quantity: string;
      unitPrice: number;
      note: string | null;
    }
  | { kind: "cancel-film-sale"; saleId: string; reason: string }
  | {
      kind: "toggle-film-sale-invoiced";
      saleId: string;
      invoiced: boolean;
      invoiceNumber?: string | null | undefined;
    }
  | {
      kind: "create-film-purchase";
      partnerId: string;
      materialId: string;
      quantity: string;
      unitPrice: number;
      note: string | null;
    }
  | { kind: "cancel-film-purchase"; purchaseId: string; reason: string }
  | { kind: "close-blowing-month"; month: string }
  | {
      kind: "toggle-invoiced";
      orderId: string;
      invoiced: boolean;
      invoiceNumber?: string | null | undefined;
    }
  | {
      kind: "toggle-payable-invoiced";
      documentId: string;
      referenceType: "purchase_order" | "print_job";
      invoiced: boolean;
      invoiceNumber?: string | null | undefined;
    };

export type ComposeContext = {
  parties: readonly PartyOption[];
  people: readonly PersonOption[];
  orders: readonly {
    id: string;
    createdAt: string;
    summary: string;
    partnerId: string;
    receivable: number;
  }[];
  receipts: readonly {
    id: string;
    createdAt: string;
    account: FinancialAccount;
    partnerId: string;
    unallocatedAmount: number;
  }[];
};

type ComposeResult = { ok: true; command: MoneyCommand } | { ok: false };

export type CommandAck =
  | {
      document: "voucher";
      id: string;
      code: string;
      kind: VoucherKind;
      state: VoucherState;
    }
  | { document: "transfer"; code: string }
  | { document: "opening-balance"; account: FinancialAccount }
  | { document: "film-sale"; id: string; code: string }
  | { document: "film-purchase"; id: string; code: string }
  | { document: "output"; code: string }
  | { document: "close"; month: string };

export type MoneyActionData = { error: string } | { ok: true };

function noteOf(note: string): string | null {
  const trimmed = note.trim();
  return trimmed === "" ? null : trimmed;
}

function amountOf(raw: string): number | null {
  try {
    return parseVoucherAmount(raw);
  } catch (error) {
    if (error instanceof MoneyError) return null;
    throw error;
  }
}

function fail(error: unknown): ComposeResult | null {
  if (error instanceof MoneyError) return { ok: false };
  return null;
}

export function commandFromDraft(
  draft: ComposeDraft,
  ctx: ComposeContext,
): ComposeResult {
  try {
    return commandFromDraftUnchecked(draft, ctx);
  } catch (error) {
    const failed = fail(error);
    if (failed !== null) return failed;
    throw error;
  }
}

function commandFromDraftUnchecked(
  draft: ComposeDraft,
  ctx: ComposeContext,
): ComposeResult {
  if (draft.document === "transfer") {
    const amount = amountOf(draft.amount);
    if (amount === null) return { ok: false };
    const legs = parseTransferLegs(draft.fromAccount, draft.toAccount);
    return {
      ok: true,
      command: {
        kind: "create-transfer",
        fromAccount: legs.fromAccount,
        toAccount: legs.toAccount,
        unit: draft.unit,
        amount,
        note: noteOf(draft.note),
      },
    };
  }
  const amount = amountOf(draft.fields.amount);
  if (amount === null) return { ok: false };
  if (draft.document === "receive") return receiveCommand(draft, ctx, amount);
  if (draft.document === "refund") return refundCommand(draft, ctx, amount);
  return payCommand(draft, ctx, amount);
}

function receiveCommand(
  draft: ReceiveDraft,
  ctx: ComposeContext,
  amount: number,
): ComposeResult {
  const spec = categorySpec("receive", draft.category);
  const shared = {
    kind: "create-receipt" as const,
    category: draft.category,
    account: draft.fields.account,
    unit: draft.fields.unit,
    amount,
    note: noteOf(draft.fields.note),
  };
  if (spec.party === "customer") {
    if (draft.partnerId === null || draft.employeeId !== null)
      return { ok: false };
    const partner = ctx.parties.find((item) => item.id === draft.partnerId);
    if (partner === undefined || !partner.stands.includes("customer"))
      return { ok: false };
    const allocations: { orderId: string; allocatedAmount: number }[] = [];
    for (const line of draft.allocations) {
      const allocated = amountOf(line.amount);
      if (allocated === null) return { ok: false };
      const order = ctx.orders.find(
        (item) =>
          item.id === line.orderId && item.partnerId === draft.partnerId,
      );
      if (order === undefined) return { ok: false };
      allocations.push({ orderId: line.orderId, allocatedAmount: allocated });
    }
    assertAllocationsWithinAmount(amount, allocations);
    return {
      ok: true,
      command: {
        ...shared,
        partnerId: draft.partnerId,
        employeeId: null,
        allocations,
      },
    };
  }
  if (draft.allocations.length > 0) return { ok: false };
  if (spec.party === "employee_optional") {
    if (draft.partnerId !== null) return { ok: false };
    if (
      draft.employeeId !== null &&
      !ctx.people.some((person) => person.id === draft.employeeId)
    ) {
      return { ok: false };
    }
    return {
      ok: true,
      command: {
        ...shared,
        partnerId: null,
        employeeId: draft.employeeId,
        allocations: [],
      },
    };
  }
  if (draft.employeeId !== null) return { ok: false };
  if (spec.party === "supplier") {
    if (draft.partnerId === null) return { ok: false };
    const partner = ctx.parties.find((item) => item.id === draft.partnerId);
    if (partner === undefined || !partner.stands.includes("supplier"))
      return { ok: false };
    return {
      ok: true,
      command: {
        ...shared,
        partnerId: draft.partnerId,
        employeeId: null,
        allocations: [],
      },
    };
  }
  if (spec.party === "none") {
    if (draft.partnerId !== null) return { ok: false };
    return {
      ok: true,
      command: {
        ...shared,
        partnerId: null,
        employeeId: null,
        allocations: [],
      },
    };
  }
  if (spec.party === "partner_optional") {
    if (
      draft.partnerId !== null &&
      !ctx.parties.some((item) => item.id === draft.partnerId)
    ) {
      return { ok: false };
    }
    return {
      ok: true,
      command: {
        ...shared,
        partnerId: draft.partnerId,
        employeeId: null,
        allocations: [],
      },
    };
  }
  return { ok: false };
}

function payCommand(
  draft: PayDraft,
  ctx: ComposeContext,
  amount: number,
): ComposeResult {
  const shared = {
    kind: "create-payment" as const,
    account: draft.fields.account,
    unit: draft.fields.unit,
    amount,
    note: noteOf(draft.fields.note),
  };
  if (draft.category === "salary") {
    if (!ctx.people.some((person) => person.id === draft.employeeId))
      return { ok: false };
    return {
      ok: true,
      command: {
        ...shared,
        category: "salary",
        partnerId: null,
        employeeId: draft.employeeId,
      },
    };
  }
  if (draft.category === "staff_advance") {
    if (
      draft.employeeId !== null &&
      !ctx.people.some((person) => person.id === draft.employeeId)
    ) {
      return { ok: false };
    }
    return {
      ok: true,
      command: {
        ...shared,
        category: "staff_advance",
        partnerId: null,
        employeeId: draft.employeeId,
      },
    };
  }
  if (draft.category === "supplier_payment") {
    const partner = ctx.parties.find((item) => item.id === draft.partnerId);
    if (partner === undefined || !partner.stands.includes("supplier"))
      return { ok: false };
    return {
      ok: true,
      command: {
        ...shared,
        category: "supplier_payment",
        partnerId: draft.partnerId,
        employeeId: null,
      },
    };
  }
  if (
    draft.partnerId !== null &&
    categorySpec("pay", draft.category).party !== "partner_optional"
  ) {
    return { ok: false };
  }
  if (
    draft.partnerId !== null &&
    !ctx.parties.some((item) => item.id === draft.partnerId)
  ) {
    return { ok: false };
  }
  return {
    ok: true,
    command: {
      ...shared,
      category: draft.category,
      partnerId: draft.partnerId,
      employeeId: null,
    },
  };
}

function refundCommand(
  draft: RefundDraft,
  ctx: ComposeContext,
  amount: number,
): ComposeResult {
  const partner = ctx.parties.find((item) => item.id === draft.partnerId);
  if (partner === undefined || !partner.stands.includes("customer"))
    return { ok: false };
  const receipt = ctx.receipts.find(
    (item) => item.id === draft.voucherId && item.partnerId === draft.partnerId,
  );
  if (receipt === undefined || amount > receipt.unallocatedAmount)
    return { ok: false };
  return {
    ok: true,
    command: {
      kind: "create-refund",
      partnerId: draft.partnerId,
      voucherId: draft.voucherId,
      account: draft.fields.account,
      unit: draft.fields.unit,
      amount,
      note: noteOf(draft.fields.note),
    },
  };
}

export function routeAfter(
  current: MoneyRoute,
  command: MoneyCommand,
  ack: CommandAck,
): MoneyRoute {
  if (ack.document === "transfer") {
    return {
      surface: "cashbook",
      kind: "all",
      state: "all",
      focus: { mode: "moved", code: ack.code },
    };
  }
  if (ack.document === "opening-balance") return current;
  if (ack.document !== "voucher") return current;
  if (
    command.kind === "create-receipt" ||
    command.kind === "create-payment" ||
    command.kind === "create-refund"
  ) {
    return {
      surface: "cashbook",
      kind: "all",
      state: "all",
      focus: { mode: "view", voucherId: ack.id },
    };
  }
  if (current.surface === "cashbook") {
    return { ...current, focus: { mode: "view", voucherId: ack.id } };
  }
  return {
    surface: "cashbook",
    kind: "all",
    state: "all",
    focus: { mode: "view", voucherId: ack.id },
  };
}

export function composeContext(
  desk: Extract<MoneyDesk, { screen: "open" }>,
): ComposeContext {
  return {
    parties: desk.parties,
    people: desk.people,
    orders: desk.board.receivables.partners.flatMap((partner) =>
      ordersForPartner(desk.board.receivables.partners, partner.partnerId).map(
        (order) => ({
          id: order.id,
          createdAt: order.createdAt,
          summary: order.summary,
          partnerId: partner.partnerId,
          receivable: order.receivable,
        }),
      ),
    ),
    receipts:
      desk.refundOptions ??
      desk.board.vouchers.flatMap((row) => {
        if (row.partnerId === null) return [];
        const match = refundReceipts([row], row.partnerId);
        return match.map((receipt) => ({
          id: receipt.id,
          createdAt: receipt.createdAt,
          account: receipt.account,
          partnerId: row.partnerId ?? receipt.partnerId ?? "",
          unallocatedAmount: receipt.unallocatedAmount,
        }));
      }),
  };
}

export function chipOf(
  document: ComposeDocument,
): "receive" | "pay" | "transfer" {
  if (document === "receive") return "receive";
  if (document === "transfer") return "transfer";
  return "pay";
}
