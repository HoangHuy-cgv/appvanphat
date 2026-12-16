import { useState, type ReactNode } from "react";

import type { AccountingUnit, FinancialAccount } from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import type { ComposeContext, TransferDraft } from "../commands.ts";
import { commandFromDraft } from "../commands.ts";
import {
  ACCOUNT_CHOICES,
  UNIT_CHOICES,
  accountLabel,
  unitLabel,
} from "../labels.ts";
import {
  AmountBox,
  ChoiceButtons,
  ComposeShell,
  NoteInput,
} from "./choices.tsx";

export function TransferFields({
  ctx,
  submitting,
  topSlot,
  defaultUnit,
  onClose,
}: {
  ctx: ComposeContext;
  submitting: boolean;
  topSlot: ReactNode;
  defaultUnit?: AccountingUnit | undefined;
  onClose: () => void;
}) {
  const [fromAccount, setFromAccount] = useState<FinancialAccount>("sacom");
  const [toAccount, setToAccount] = useState<FinancialAccount>("acb");
  const [unit, setUnit] = useState<AccountingUnit>(defaultUnit ?? "van_phat");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const draft: TransferDraft = {
    document: "transfer",
    fromAccount,
    toAccount,
    unit,
    amount,
    note,
  };
  const result = commandFromDraft(draft, ctx);

  function handleFrom(next: FinancialAccount) {
    setFromAccount(next);
    if (next === toAccount) {
      const fallback = ACCOUNT_CHOICES.find((id) => id !== next);
      if (fallback !== undefined) setToAccount(fallback);
    }
  }

  return (
    <ComposeShell
      command={result.ok ? result.command : null}
      disabled={submitting}
      label={labelFor("action", "transfer_voucher")}
      onClose={onClose}
    >
      {topSlot}
      <ChoiceButtons
        label={labelFor("field", "account")}
        testId="money-transfer-from"
        value={fromAccount}
        options={ACCOUNT_CHOICES.map((id) => ({ id, label: accountLabel(id) }))}
        onChange={handleFrom}
      />
      <div className="money-transfer-arrow" aria-hidden="true">
        ↓
      </div>
      <ChoiceButtons
        label={labelFor("field", "counter_account")}
        testId="money-transfer-to"
        value={toAccount}
        options={ACCOUNT_CHOICES.map((id) => ({ id, label: accountLabel(id) }))}
        disabledOption={fromAccount}
        onChange={setToAccount}
      />
      {defaultUnit !== undefined ? null : (
        <ChoiceButtons
          label={labelFor("accounting_unit", "unit")}
          testId="money-transfer-unit"
          value={unit}
          options={UNIT_CHOICES.map((id) => ({ id, label: unitLabel(id) }))}
          onChange={setUnit}
        />
      )}
      <AmountBox
        label={labelFor("field", "amount")}
        prefix={labelFor("field", "amount")}
        value={amount}
        testId="money-transfer-amount"
        onChange={setAmount}
      />
      <NoteInput value={note} onChange={setNote} />
    </ComposeShell>
  );
}
