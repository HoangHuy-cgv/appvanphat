import { useState, type ReactNode } from "react";

import { labelFor } from "../../../../labels/index.ts";
import { SmartDate, formatSmartDate } from "../../../platform/public.ts";
import {
  categorySpec,
  type AccountingUnit,
  type ReceiveCategory,
} from "../../../cash/public.ts";
import type { ComposeContext, MoneyFields, ReceiveDraft } from "../commands.ts";
import { commandFromDraft } from "../commands.ts";
import { formatDong } from "../labels.ts";
import {
  AccountUnit,
  AmountBox,
  ComposeShell,
  Picker,
  optionalPickerLabel,
} from "./choices.tsx";

export function ReceiveFields({
  ctx,
  category,
  submitting,
  topSlot,
  categorySlot,
  defaultUnit,
  onClose,
}: {
  ctx: ComposeContext;
  category: ReceiveCategory;
  submitting: boolean;
  topSlot: ReactNode;
  categorySlot: ReactNode;
  defaultUnit?: AccountingUnit | undefined;
  onClose: () => void;
}) {
  const spec = categorySpec("receive", category);
  const customers = ctx.parties.filter((party) =>
    party.stands.includes("customer"),
  );
  const suppliers = ctx.parties.filter((party) =>
    party.stands.includes("supplier"),
  );
  const [partnerId, setPartnerId] = useState(
    spec.party === "customer"
      ? (customers[0]?.id ?? "")
      : spec.party === "supplier"
        ? (suppliers[0]?.id ?? "")
        : "",
  );
  const [employeeId, setEmployeeId] = useState("");
  const [fields, setFields] = useState<MoneyFields>({
    account: "sacom",
    unit: defaultUnit ?? "van_phat",
    amount: "",
    note: "",
  });
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const orders =
    spec.allocation === "sales_order"
      ? ctx.orders.filter((order) => order.partnerId === partnerId)
      : [];
  const draft: ReceiveDraft = {
    document: "receive",
    category,
    fields,
    partnerId:
      spec.party === "customer" ||
      spec.party === "supplier" ||
      spec.party === "partner_optional"
        ? partnerId === ""
          ? null
          : partnerId
        : null,
    employeeId:
      spec.party === "employee_optional"
        ? employeeId === ""
          ? null
          : employeeId
        : null,
    allocations:
      spec.allocation === "sales_order"
        ? orders.flatMap((order) => {
            const amount = amounts[order.id] ?? "";
            return amount.trim() === "" ? [] : [{ orderId: order.id, amount }];
          })
        : [],
  };
  const result = commandFromDraft(draft, ctx);

  function switchPartner(nextId: string) {
    setPartnerId(nextId);
    setAmounts({});
    setFields({ ...fields, amount: "" });
  }

  function setAllocation(orderId: string, digits: string) {
    const next = { ...amounts, [orderId]: digits };
    setAmounts(next);
    const totalAllocated = orders.reduce(
      (sum, order) => sum + Number(next[order.id] || 0),
      0,
    );
    const currentAmount = Number(fields.amount || 0);
    if (totalAllocated > currentAmount) {
      setFields({ ...fields, amount: String(totalAllocated) });
    }
  }

  return (
    <ComposeShell
      command={result.ok ? result.command : null}
      disabled={submitting}
      label={labelFor("action", "create_receive_voucher")}
      onClose={onClose}
    >
      {topSlot}
      {categorySlot}
      {spec.party === "customer" ? (
        <Picker
          label={labelFor("entity", "partner")}
          testId="money-receive-partner"
          value={partnerId}
          options={customers.map((party) => ({
            id: party.id,
            label: party.name,
          }))}
          onChange={switchPartner}
        />
      ) : spec.party === "supplier" ? (
        <Picker
          label={labelFor("entity", "partner")}
          testId="money-receive-partner"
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
          testId="money-receive-partner"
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
      ) : spec.party === "employee_optional" ? (
        <Picker
          label={labelFor("entity", "employee")}
          testId="money-receive-employee"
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
      ) : null}
      <AccountUnit
        fields={fields}
        onChange={setFields}
        testId="money-receive"
        lockUnit={defaultUnit !== undefined}
      />
      {orders.length > 0 ? (
        <div className="money-section">
          <div className="money-alloc-list">
            {orders.map((order) => (
              <div key={order.id} className="money-alloc-row">
                <span className="money-alloc-row__code">
                  <SmartDate at={order.createdAt} /> · {order.summary}
                </span>
                <button
                  type="button"
                  className="money-alloc-row__due"
                  title={labelFor("money", "order_receivable")}
                  onClick={() =>
                    setAllocation(order.id, String(order.receivable))
                  }
                >
                  {formatDong(order.receivable)}
                </button>
                <AmountBox
                  label={`${formatSmartDate(order.createdAt)} · ${order.summary} · ${labelFor("money", "order_receivable")}`}
                  value={amounts[order.id] ?? ""}
                  testId={`money-allocate-${order.id}`}
                  onChange={(digits) => setAllocation(order.id, digits)}
                />
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </ComposeShell>
  );
}
