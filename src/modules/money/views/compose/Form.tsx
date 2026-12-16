import { useState } from "react";

import { Drawer } from "../../../platform/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import {
  PAY_CATEGORIES,
  categoryAccountCode,
  type AccountingUnit,
  type LedgerFilter,
  type PayCategory,
  type ReceiveCategory,
} from "../../../cash/public.ts";
import {
  PAY_CHOICE_ORDER,
  RECEIVE_CHOICE_ORDER,
  chipOf,
  type ComposeContext,
} from "../commands.ts";
import type { CashKindFilter, ComposeDocument, MoneyRoute } from "../lens.ts";
import { categoryLabel, kindLabel, moneyErrorLabel } from "../labels.ts";
import { ChoiceButtons } from "./choices.tsx";
import { PayFields } from "./PayFields.tsx";
import { ReceiveFields } from "./ReceiveFields.tsx";
import { RefundFields } from "./RefundFields.tsx";
import { TransferFields } from "./TransferFields.tsx";

const CHIPS = [
  { id: "receive", label: kindLabel("receive"), tone: "receive" as const },
  { id: "pay", label: kindLabel("pay"), tone: "pay" as const },
  {
    id: "transfer",
    label: labelFor("action", "transfer_voucher"),
    tone: "transfer" as const,
  },
] as const;

function titleOf(document: ComposeDocument): string {
  if (document === "receive")
    return labelFor("action", "create_receive_voucher");
  if (document === "transfer") return labelFor("action", "transfer_voucher");
  return labelFor("action", "create_pay_voucher");
}

function routeFor(
  kind: CashKindFilter,
  state: LedgerFilter,
  document: ComposeDocument,
): MoneyRoute {
  const nextKind =
    document === "receive" ? "receive" : document === "transfer" ? kind : "pay";
  return {
    surface: "cashbook",
    kind: nextKind,
    state,
    focus: { mode: "compose", document },
  };
}

function isPayCategory(value: string): value is PayCategory {
  for (const category of PAY_CATEGORIES) {
    if (value === category) return true;
  }
  return false;
}

export function ComposeForm({
  document,
  kind = "receive",
  state = "all",
  ctx,
  submitting,
  error,
  defaultUnit,
  onClose,
  onRoute,
  onDocumentChange,
}: {
  document: ComposeDocument;
  kind?: CashKindFilter;
  state?: LedgerFilter;
  ctx: ComposeContext;
  submitting: boolean;
  error: string | null;
  defaultUnit?: AccountingUnit | undefined;
  onClose: () => void;
  onRoute?: (route: MoneyRoute) => void;
  onDocumentChange?: (doc: ComposeDocument) => void;
}) {
  const [receiveCategory, setReceiveCategory] =
    useState<ReceiveCategory>("customer_receipt");
  const [payCategory, setPayCategory] =
    useState<PayCategory>("supplier_payment");
  const payChoice = document === "refund" ? "refund" : payCategory;

  function switchDoc(next: ComposeDocument) {
    if (onDocumentChange) onDocumentChange(next);
    else if (onRoute) onRoute(routeFor(kind, state, next));
  }

  const topSlot = (
    <>
      <ChoiceButtons
        label={labelFor("field", "cash_kind")}
        testId="money-document"
        value={chipOf(document)}
        options={CHIPS}
        onChange={(chip) => {
          const next: ComposeDocument = chip === "pay" ? "pay" : chip;
          switchDoc(next);
        }}
      />
      {error === null ? null : (
        <p className="strip strip--danger" role="alert">
          {moneyErrorLabel(error)}
        </p>
      )}
    </>
  );

  const receiveCategorySlot = (
    <div
      className="money-cat-grid"
      role="group"
      aria-label={labelFor("field", "cash_category")}
      data-testid="money-receive-category"
    >
      {RECEIVE_CHOICE_ORDER.map((cat) => {
        const text = categoryLabel(cat, "receive");
        const code = categoryAccountCode("receive", cat);
        return (
          <button
            key={cat}
            type="button"
            className="money-cat-chip"
            data-tone="receive"
            aria-pressed={receiveCategory === cat}
            onClick={() => setReceiveCategory(cat)}
          >
            <span className="money-cat-chip__code">{code}</span>
            <span className="money-cat-chip__label">{text}</span>
          </button>
        );
      })}
    </div>
  );

  const payCategorySlot = (
    <div
      className="money-cat-grid"
      role="group"
      aria-label={labelFor("field", "cash_category")}
      data-testid="money-pay-category"
    >
      {PAY_CHOICE_ORDER.map((item) => {
        const value = item.document === "refund" ? "refund" : item.category;
        const catCode =
          item.document === "refund" ? "customer_refund" : item.category;
        const text =
          item.document === "refund"
            ? labelFor("cash_category", "customer_refund")
            : categoryLabel(item.category, "pay");
        const code = categoryAccountCode("pay", catCode);
        return (
          <button
            key={value}
            type="button"
            className="money-cat-chip"
            data-tone="pay"
            aria-pressed={payChoice === value}
            onClick={() => {
              if (value === "refund") {
                switchDoc("refund");
                return;
              }
              if (!isPayCategory(value)) return;
              setPayCategory(value);
              if (document !== "pay") switchDoc("pay");
            }}
          >
            <span className="money-cat-chip__code">{code}</span>
            <span className="money-cat-chip__label">{text}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <Drawer isOpen title={titleOf(document)} onClose={onClose}>
      {document === "receive" ? (
        <ReceiveFields
          key={receiveCategory}
          ctx={ctx}
          category={receiveCategory}
          submitting={submitting}
          topSlot={topSlot}
          categorySlot={receiveCategorySlot}
          defaultUnit={defaultUnit}
          onClose={onClose}
        />
      ) : null}
      {document === "pay" ? (
        <PayFields
          key={payCategory}
          ctx={ctx}
          category={payCategory}
          submitting={submitting}
          topSlot={topSlot}
          categorySlot={payCategorySlot}
          defaultUnit={defaultUnit}
          onClose={onClose}
        />
      ) : null}
      {document === "refund" ? (
        <RefundFields
          key="refund"
          ctx={ctx}
          submitting={submitting}
          topSlot={topSlot}
          categorySlot={payCategorySlot}
          defaultUnit={defaultUnit}
          onClose={onClose}
        />
      ) : null}
      {document === "transfer" ? (
        <TransferFields
          key="transfer"
          ctx={ctx}
          submitting={submitting}
          topSlot={topSlot}
          defaultUnit={defaultUnit}
          onClose={onClose}
        />
      ) : null}
    </Drawer>
  );
}
