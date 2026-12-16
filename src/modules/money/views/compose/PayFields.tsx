import { useState, type ReactNode } from "react";

import { labelFor } from "../../../../labels/index.ts";
import {
  categorySpec,
  type AccountingUnit,
  type PayCategory,
} from "../../../cash/public.ts";
import type { ComposeContext, MoneyFields, PayDraft } from "../commands.ts";
import { commandFromDraft } from "../commands.ts";
import {
  AccountUnit,
  ComposeShell,
  Picker,
  optionalPickerLabel,
} from "./choices.tsx";

export function PayFields({
  ctx,
  category,
  submitting,
  topSlot,
  categorySlot,
  defaultUnit,
  onClose,
}: {
  ctx: ComposeContext;
  category: PayCategory;
  submitting: boolean;
  topSlot: ReactNode;
  categorySlot: ReactNode;
  defaultUnit?: AccountingUnit | undefined;
  onClose: () => void;
}) {
  const spec = categorySpec("pay", category);
  const suppliers = ctx.parties.filter((party) =>
    party.stands.includes("supplier"),
  );
  const [fields, setFields] = useState<MoneyFields>({
    account: "sacom",
    unit: defaultUnit ?? "van_phat",
    amount: "",
    note: "",
  });
  const [partnerId, setPartnerId] = useState(
    spec.party === "supplier" ? (suppliers[0]?.id ?? "") : "",
  );
  const [employeeId, setEmployeeId] = useState(
    spec.party === "employee" ? (ctx.people[0]?.id ?? "") : "",
  );
  const draft = payDraft(category, fields, partnerId, employeeId);
  const result =
    draft === null ? { ok: false as const } : commandFromDraft(draft, ctx);
  return (
    <ComposeShell
      command={result.ok ? result.command : null}
      disabled={submitting}
      label={labelFor("action", "create_pay_voucher")}
      onClose={onClose}
    >
      {topSlot}
      {categorySlot}
      {spec.party === "employee" ? (
        <Picker
          label={labelFor("entity", "employee")}
          testId="money-pay-employee"
          value={employeeId}
          options={ctx.people.map((person) => ({
            id: person.id,
            label: person.name,
          }))}
          onChange={setEmployeeId}
        />
      ) : spec.party === "employee_optional" ? (
        <Picker
          label={labelFor("entity", "employee")}
          testId="money-pay-employee"
          value={employeeId}
          options={[
            {
              id: "",
              label: optionalPickerLabel(labelFor("entity", "employee")),
            },
            ...ctx.people.map((person) => ({
              id: person.id,
              label: person.name,
            })),
          ]}
          onChange={setEmployeeId}
        />
      ) : spec.party === "supplier" ? (
        <Picker
          label={labelFor("entity", "partner")}
          testId="money-pay-partner"
          value={partnerId}
          options={suppliers.map((party) => ({
            id: party.id,
            label: party.name,
          }))}
          onChange={setPartnerId}
        />
      ) : spec.party === "partner_optional" ? (
        <Picker
          label={labelFor("entity", "partner")}
          testId="money-pay-partner"
          value={partnerId}
          options={[
            {
              id: "",
              label: optionalPickerLabel(labelFor("entity", "partner")),
            },
            ...ctx.parties.map((party) => ({
              id: party.id,
              label: party.name,
            })),
          ]}
          onChange={setPartnerId}
        />
      ) : null}
      <AccountUnit
        fields={fields}
        onChange={setFields}
        testId="money-pay"
        lockUnit={defaultUnit !== undefined}
      />
    </ComposeShell>
  );
}

function payDraft(
  category: PayCategory,
  fields: MoneyFields,
  partnerId: string,
  employeeId: string,
): PayDraft | null {
  if (category === "salary") {
    if (employeeId === "") return null;
    return { document: "pay", category, fields, employeeId };
  }
  if (category === "staff_advance") {
    return {
      document: "pay",
      category,
      fields,
      employeeId: employeeId === "" ? null : employeeId,
    };
  }
  if (category === "supplier_payment") {
    if (partnerId === "") return null;
    return { document: "pay", category, fields, partnerId };
  }
  const spec = categorySpec("pay", category);
  return {
    document: "pay",
    category,
    fields,
    partnerId:
      spec.party === "partner_optional" && partnerId !== "" ? partnerId : null,
  };
}
