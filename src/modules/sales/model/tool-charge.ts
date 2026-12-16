export const TOOL_CHARGE_VAT_RATE = 8;
export const TOOL_CHARGE_STATES = ["draft", "approved", "cancel"] as const;
export type ToolChargeState = (typeof TOOL_CHARGE_STATES)[number];

export type ToolChargeView = {
  id: string;
  code: string;
  orderId: string;
  printToolId: string;
  printToolCode: string;
  printToolProduct: string;
  amount: number;
  vatRate: number;
  vatAmount: number;
  total: number;
  state: ToolChargeState;
  chargeMonth: string;
  note: string | null;
  createdBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function chargeTotals(amount: number): {
  vatRate: typeof TOOL_CHARGE_VAT_RATE;
  vatAmount: number;
  total: number;
} {
  const vatAmount = Math.round((amount * TOOL_CHARGE_VAT_RATE) / 100);
  return {
    vatRate: TOOL_CHARGE_VAT_RATE,
    vatAmount,
    total: amount + vatAmount,
  };
}

export function chargeOrderRefusal(order: {
  state: string;
  completed: boolean;
}): "invalid_order_state" | null {
  if (order.state !== "sale" || order.completed) return "invalid_order_state";
  return null;
}

export function selfApprovalRefusal(
  createdBy: string,
  approverId: string,
): "self_approval" | null {
  return createdBy === approverId ? "self_approval" : null;
}

export function parseToolChargeState(value: unknown): ToolChargeState {
  for (const state of TOOL_CHARGE_STATES) {
    if (value === state) return state;
  }
  throw new Error("invalid_tool_charge_state");
}

export function chargeStateRefusal(
  state: ToolChargeState,
  _action: "update" | "cancel" | "approve",
): "invalid_tool_charge_state" | null {
  return state === "draft" ? null : "invalid_tool_charge_state";
}

export function approvedChargeBase(
  charges: readonly Pick<ToolChargeView, "state" | "amount">[],
): number {
  return charges.reduce(
    (sum, charge) => (charge.state === "approved" ? sum + charge.amount : sum),
    0,
  );
}

export function parseChargeAmount(value: unknown): number {
  const amount: unknown =
    typeof value === "string" ? Number(value.trim()) : value;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0) {
    throw new Error("invalid_tool_charge");
  }
  return amount;
}

export function parseChargeMonth(value: string): Date {
  const at = new Date(`${value}-01T00:00:00+07:00`);
  if (Number.isNaN(at.getTime())) throw new Error("invalid_tool_charge_state");
  return at;
}
