import { useState, type ReactNode } from "react";

import type { AccountingUnit } from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import { formatSmartDate } from "../../../platform/public.ts";
import { accountLabel, formatDong, kindLabel } from "../labels.ts";
import type { ComposeContext, MoneyFields, RefundDraft } from "../commands.ts";
import { commandFromDraft } from "../commands.ts";
import { AccountUnit, ComposeShell, Picker } from "./choices.tsx";

export function RefundFields({
  ctx,
  submitting,
  topSlot,
  categorySlot,
  defaultUnit,
  onClose,
}: {
  ctx: ComposeContext;
  submitting: boolean;
  topSlot: ReactNode;
  categorySlot: ReactNode;
  defaultUnit?: AccountingUnit | undefined;
  onClose: () => void;
}) {
  const customers = ctx.parties.filter((party) =>
    party.stands.includes("customer"),
  );
  const [partnerId, setPartnerId] = useState(customers[0]?.id ?? "");
  const [fields, setFields] = useState<MoneyFields>({
    account: "sacom",
    unit: defaultUnit ?? "van_phat",
    amount: "",
    note: "",
  });
  const receipts = ctx.receipts.filter(
    (receipt) => receipt.partnerId === partnerId,
  );
  const [voucherId, setVoucherId] = useState(receipts[0]?.id ?? "");
  const selected = receipts.some((receipt) => receipt.id === voucherId)
    ? voucherId
    : (receipts[0]?.id ?? "");
  const draft: RefundDraft = {
    document: "refund",
    fields,
    partnerId,
    voucherId: selected,
  };
  const result = commandFromDraft(draft, ctx);
  return (
    <ComposeShell
      command={result.ok ? result.command : null}
      disabled={submitting}
      label={labelFor("action", "create_pay_voucher")}
      onClose={onClose}
    >
      {topSlot}
      {categorySlot}
      <Picker
        label={labelFor("entity", "partner")}
        testId="money-refund-partner"
        value={partnerId}
        options={customers.map((party) => ({
          id: party.id,
          label: party.name,
        }))}
        onChange={setPartnerId}
      />
      <Picker
        label={kindLabel("receive")}
        testId="money-refund-receipt"
        value={selected}
        options={receipts.map((receipt) => ({
          id: receipt.id,
          label: `${formatSmartDate(receipt.createdAt)} · ${accountLabel(receipt.account)} · ${formatDong(receipt.unallocatedAmount)}`,
        }))}
        onChange={setVoucherId}
      />
      <AccountUnit
        fields={fields}
        onChange={setFields}
        testId="money-refund"
        lockUnit={defaultUnit !== undefined}
      />
    </ComposeShell>
  );
}
