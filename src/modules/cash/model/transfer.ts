import {
  MoneyError,
  parseAccount,
  parseAccountingUnit,
  parseVoucherAmount,
  type AccountingUnit,
  type FinancialAccount,
} from "./voucher.ts";

const TRANSFER_STATES = ["posted", "cancel"] as const;
export type TransferState = (typeof TRANSFER_STATES)[number];

export type TransferView = {
  id: string;
  code: string;
  fromAccount: FinancialAccount;
  toAccount: FinancialAccount;
  unit: AccountingUnit;
  amount: number;
  note: string | null;
  state: TransferState;
  createdBy: string;
  createdAt: string;
};

export function parseTransferState(value: unknown): TransferState {
  for (const state of TRANSFER_STATES) {
    if (value === state) return state;
  }
  throw new MoneyError(
    "invalid_voucher_state",
    `${String(value)} is not a transfer state`,
  );
}

export function parseTransferLegs(
  from: unknown,
  to: unknown,
): {
  fromAccount: FinancialAccount;
  toAccount: FinancialAccount;
} {
  const fromAccount = parseAccount(from);
  const toAccount = parseAccount(to);
  if (fromAccount === toAccount) {
    throw new MoneyError(
      "invalid_counter_account",
      "a transfer moves money between two different accounts",
    );
  }
  return { fromAccount, toAccount };
}

export function parseTransferInput(raw: Record<string, unknown>): {
  fromAccount: FinancialAccount;
  toAccount: FinancialAccount;
  unit: AccountingUnit;
  amount: number;
} {
  const { fromAccount, toAccount } = parseTransferLegs(
    raw.fromAccount,
    raw.toAccount,
  );
  return {
    fromAccount,
    toAccount,
    unit: parseAccountingUnit(raw.unit),
    amount: parseVoucherAmount(raw.amount),
  };
}
