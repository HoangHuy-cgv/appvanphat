import { useState } from "react";
import { Form } from "react-router";

import {
  Drawer,
  SmartDate,
  pillClassName,
  useIsMobile,
} from "../../../platform/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import type { MoneyCommand } from "../commands.ts";
import type { ResolvedBlowingFocus } from "../lens.ts";
import { categoryLabel, moneyErrorLabel, stateLabel } from "../labels.ts";
import { CancelBar } from "../compose/choices.tsx";

const AMOUNT_LABEL = labelFor("field", "amount");

export function BlowingDrawer({
  focus,
  submitting,
  error,
  onClose,
}: {
  focus: Extract<ResolvedBlowingFocus, { mode: "view" }>;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const isMobile = useIsMobile();
  const cancel = focus.actions.find((action) => action.type === "cancel");
  const postAction = focus.actions.find((action) => action.type === "post");
  const title =
    focus.row.note !== null && focus.row.note.trim() !== ""
      ? focus.row.note.trim()
      : categoryLabel(focus.row.category, focus.row.kind);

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
              const ddClass = isMainAmount
                ? `num-tabular ${focus.row.kind === "receive" ? "money-spec-item__in" : "money-spec-item__out"}`
                : undefined;
              const displayValue = isMainAmount
                ? `${focus.row.kind === "receive" ? "+" : "-"}${field.value}`
                : field.value;
              return (
                <div className="money-spec-item" key={field.label}>
                  <dt>{field.label}</dt>
                  <dd className={ddClass}>{displayValue}</dd>
                </div>
              );
            })}
          </dl>
          {error === null ? null : (
            <p className="strip strip--danger" role="alert">
              {moneyErrorLabel(error)}
            </p>
          )}
        </div>
        {isMobile ||
        (cancel === undefined && postAction === undefined) ? null : (
          <div className="drawer-footer">
            {confirmingCancel && cancel !== undefined ? (
              <CancelBar
                voucherId={cancel.voucherId}
                required
                submitting={submitting}
                onBack={() => setConfirmingCancel(false)}
              />
            ) : (
              <>
                {cancel === undefined ? null : (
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
                  <Form method="post">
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
                      data-testid="blowing-approve-voucher"
                    >
                      Ghi sổ
                    </button>
                  </Form>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </Drawer>
  );
}
