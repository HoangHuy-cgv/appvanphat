import { useState } from "react";
import { Form } from "react-router";

import {
  Drawer,
  SmartDate,
  formatSmartDate,
  pillClassName,
  useIsMobile,
} from "../../../platform/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import type {
  AccountingUnit,
  FinancialAccount,
  LedgerAction,
} from "../../../cash/public.ts";
import type { MoneyCommand } from "../commands.ts";
import type { ResolvedLedgerFocus } from "../lens.ts";
import { categoryLabel, moneyErrorLabel, stateLabel } from "../labels.ts";
import { AmountBox, CancelBar, Picker } from "../compose/choices.tsx";

const AMOUNT_LABEL = labelFor("field", "amount");
const UNALLOCATED_LABEL = labelFor("field", "unallocated_amount");

export function LedgerDrawer({
  focus,
  submitting,
  error,
  onClose,
}: {
  focus: Extract<ResolvedLedgerFocus, { mode: "view" }>;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [editing, setEditing] = useState(false);
  const isMobile = useIsMobile();
  const postAction = focus.actions.find((action) => action.type === "post");
  const cancelAction = focus.actions.find((action) => action.type === "cancel");
  const editAction = focus.actions.find((action) => action.type === "edit");
  const allocateAction = focus.actions.find(
    (action) => action.type === "allocate",
  );
  const title =
    focus.subject !== ""
      ? focus.subject
      : categoryLabel(focus.row.category, focus.row.kind);
  const showNote =
    focus.row.note !== null &&
    focus.row.note.trim() !== "" &&
    focus.row.note.trim() !== title;

  return (
    <Drawer
      isOpen
      title={title}
      status={
        <span className={pillClassName(focus.row.state)}>
          {stateLabel(focus.row.state)}
        </span>
      }
      onClose={onClose}
    >
      <div className="drawer-view">
        <div className="drawer-view__body">
          <dl className="money-spec-grid">
            <div className="money-spec-item">
              <dt>{labelFor("field", "date")}</dt>
              <dd className="num-tabular">
                {<SmartDate at={focus.row.createdAt} />}
              </dd>
            </div>
            {focus.grid.map((field) => {
              const isMainAmount = field.label === AMOUNT_LABEL;
              const isAmount =
                isMainAmount || field.label === UNALLOCATED_LABEL;
              const isWarn =
                field.label === UNALLOCATED_LABEL &&
                focus.row.unallocatedAmount > 0;
              const amountTone = isMainAmount
                ? focus.row.kind === "receive"
                  ? "money-spec-item__in"
                  : "money-spec-item__out"
                : "";
              const ddClass = [
                isAmount ? "num-tabular" : "",
                amountTone,
                isWarn ? "money-spec-item__warn" : "",
              ]
                .filter(Boolean)
                .join(" ");
              const displayValue = isMainAmount
                ? `${focus.row.kind === "receive" ? "+" : "-"}${field.value}`
                : field.value;
              return (
                <div className="money-spec-item" key={field.label}>
                  <dt>{field.label}</dt>
                  <dd className={ddClass || undefined}>{displayValue}</dd>
                </div>
              );
            })}
            {showNote ? (
              <div className="money-spec-item">
                <dt>Ghi chú</dt>
                <dd className="money-spec-item__note">{focus.row.note}</dd>
              </div>
            ) : null}
          </dl>
          {error === null ? null : (
            <p className="strip strip--danger" role="alert">
              {moneyErrorLabel(error)}
            </p>
          )}
          {allocateAction === undefined || isMobile ? null : (
            <div className="money-section">
              <AllocateStrip
                key={`${allocateAction.voucherId}:${allocateAction.remaining}`}
                action={allocateAction}
                submitting={submitting}
              />
            </div>
          )}
          {editing && editAction !== undefined && !isMobile ? (
            <div className="money-section">
              <EditVoucherForm
                key={editAction.voucherId}
                voucherId={editAction.voucherId}
                row={focus.row}
                submitting={submitting}
              />
            </div>
          ) : null}
        </div>
        {!isMobile &&
        (cancelAction !== undefined ||
          postAction !== undefined ||
          editAction !== undefined) ? (
          <div className="drawer-footer">
            {confirmingCancel && cancelAction !== undefined ? (
              <CancelBar
                voucherId={cancelAction.voucherId}
                required={cancelAction.reason === "required"}
                submitting={submitting}
                onBack={() => setConfirmingCancel(false)}
              />
            ) : editing ? (
              <button
                type="button"
                className="button button--ghost"
                disabled={submitting}
                onClick={() => setEditing(false)}
              >
                Đóng sửa
              </button>
            ) : (
              <>
                {editAction === undefined ? null : (
                  <button
                    type="button"
                    className="button button--secondary"
                    disabled={submitting}
                    onClick={() => setEditing(true)}
                    data-testid="money-edit-voucher"
                  >
                    Sửa
                  </button>
                )}
                {cancelAction === undefined ? null : (
                  <button
                    type="button"
                    className="button button--danger"
                    disabled={submitting}
                    onClick={() => setConfirmingCancel(true)}
                  >
                    {labelFor("action", "cancel_voucher")}
                  </button>
                )}
                {postAction === undefined ? null : (
                  <div className="drawer-footer__actions">
                    <Form method="post" className="money-footer-form">
                      <input
                        type="hidden"
                        name="command"
                        value={JSON.stringify({
                          kind: "post",
                          voucherId: postAction.voucherId,
                        } satisfies MoneyCommand)}
                      />
                      <button
                        type="submit"
                        className="button button--primary"
                        disabled={submitting}
                        data-testid="money-approve-voucher"
                      >
                        Ghi sổ
                      </button>
                    </Form>
                  </div>
                )}
              </>
            )}
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}

function AllocateStrip({
  action,
  submitting,
}: {
  action: Extract<LedgerAction, { type: "allocate" }>;
  submitting: boolean;
}) {
  const [orderId, setOrderId] = useState(action.orders[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const selectedOrderId = action.orders.some((order) => order.id === orderId)
    ? orderId
    : (action.orders[0]?.id ?? "");
  const value = Number(amount);
  const allowed = selectedOrderId !== "";
  const ready =
    allowed &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= action.remaining;
  const command: MoneyCommand | null = ready
    ? {
        kind: "allocate",
        voucherId: action.voucherId,
        orderId: selectedOrderId,
        allocatedAmount: value,
      }
    : null;
  return (
    <Form method="post" className="money-alloc-inline">
      {command === null ? null : (
        <input type="hidden" name="command" value={JSON.stringify(command)} />
      )}
      <Picker
        bare
        label={labelFor("entity", "sales_order")}
        testId="money-allocate-order"
        value={selectedOrderId}
        options={action.orders.map((order) => ({
          id: order.id,
          label: `${formatSmartDate(order.createdAt)} · ${order.summary}`,
        }))}
        onChange={setOrderId}
      />
      <AmountBox
        label={AMOUNT_LABEL}
        placeholder={AMOUNT_LABEL}
        value={amount}
        onChange={setAmount}
      />
      <button
        type="submit"
        className="button button--secondary"
        disabled={submitting || command === null}
      >
        Phân bổ
      </button>
    </Form>
  );
}

function EditVoucherForm({
  voucherId,
  row,
  submitting,
}: {
  voucherId: string;
  row: {
    kind: string;
    category: string;
    account: string;
    unit: string;
    amount: number;
    note: string | null;
    updatedAt: string;
  };
  submitting: boolean;
}) {
  const [amount, setAmount] = useState(String(row.amount));
  const [account, setAccount] = useState(row.account);
  const [unit, setUnit] = useState(row.unit);
  const [note, setNote] = useState(row.note ?? "");

  const amountValue = Number(amount);
  const ready = Number.isSafeInteger(amountValue) && amountValue > 0;
  const command: MoneyCommand | null = ready
    ? {
        kind: "edit-voucher",
        voucherId,
        account: account as FinancialAccount,
        unit: unit as AccountingUnit,
        amount: amountValue,
        note: note.trim() === "" ? null : note.trim(),
        updatedAt: row.updatedAt,
      }
    : null;
  return (
    <Form method="post" className="money-edit-form">
      {command === null ? null : (
        <input type="hidden" name="command" value={JSON.stringify(command)} />
      )}
      <AmountBox
        label={AMOUNT_LABEL}
        placeholder={AMOUNT_LABEL}
        value={amount}
        onChange={setAmount}
        testId="money-edit-amount"
      />
      <div className="money-edit-grid">
        <label>
          {labelFor("field", "account")}
          <select
            aria-label={labelFor("field", "account")}
            data-testid="money-edit-account"
            value={account}
            onChange={(event) => setAccount(event.target.value)}
          >
            {["cash", "sacom", "acb", "vietcom"].map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
        <label>
          {labelFor("field", "unit")}
          <select
            aria-label={labelFor("field", "unit")}
            data-testid="money-edit-unit"
            value={unit}
            onChange={(event) => setUnit(event.target.value)}
          >
            {["van_phat", "blowing_machine"].map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="money-edit-note">
        {labelFor("field", "note")}
        <input
          type="text"
          aria-label={labelFor("field", "note")}
          data-testid="money-edit-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={labelFor("field", "note")}
        />
      </label>
      <button
        type="submit"
        className="button button--primary"
        disabled={submitting || command === null}
        data-testid="money-edit-submit"
      >
        Lưu sửa
      </button>
    </Form>
  );
}
