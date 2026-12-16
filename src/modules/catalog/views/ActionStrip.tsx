import { EMPLOYEE_LABEL, LABEL as ACCESS_LABEL } from "../../access/public.ts";
import type { CatalogActionData } from "./catalog-action.ts";
import { STATUS_LABEL, TERM } from "./labels.ts";
import { labelFor } from "../../../labels/index.ts";

export function ActionStrip({ actionData }: { actionData: CatalogActionData }) {
  if (actionData.unlock !== undefined) {
    return (
      <p
        className={
          actionData.unlock === "done" ? "strip strip--success" : "strip"
        }
        role="status"
        data-testid="unlock-result"
      >
        <code className="code">
          {actionData.unlock === "done"
            ? EMPLOYEE_LABEL.unlock_done
            : EMPLOYEE_LABEL.unlock_not_locked}
        </code>
      </p>
    );
  }
  if (
    actionData.passwordReset === true &&
    actionData.tempPassword !== undefined
  ) {
    const tempPassword = actionData.tempPassword;
    return (
      <p
        className="strip strip--success"
        role="status"
        data-testid="password-reset-result"
      >
        {EMPLOYEE_LABEL.password_reset_done}:{" "}
        <code className="code" data-testid="temp-password">
          {tempPassword}
        </code>{" "}
        <button
          type="button"
          className="button button--secondary table-action-btn"
          data-testid="copy-temp-password"
          onClick={() => {
            void navigator.clipboard
              ?.writeText(tempPassword)
              .catch(() => undefined);
          }}
        >
          {EMPLOYEE_LABEL.copy_password}
        </button>{" "}
        <span>{EMPLOYEE_LABEL.password_reset_first_sign_in}</span>
      </p>
    );
  }
  if (actionData.status >= 200 && actionData.status < 300) {
    return (
      <>
        <p
          className="strip strip--success"
          role="status"
          data-testid="action-strip"
        >
          <code className="code">{actionData.code ?? actionData.status}</code>
          {actionData.partnerStatus === "inactive" ? (
            <span>{STATUS_LABEL.inactive}</span>
          ) : null}
        </p>
        {actionData.tempPassword !== undefined ? (
          <p
            className="strip strip--success"
            role="status"
            data-testid="temp-password"
          >
            {EMPLOYEE_LABEL.temp_password}:{" "}
            <code className="code">{actionData.tempPassword}</code>
          </p>
        ) : null}
        {actionData.priceRefused ? (
          <p className="strip" role="status" data-testid="price-refused">
            {TERM.price_refused}
          </p>
        ) : null}
      </>
    );
  }
  if (actionData.error === "concurrent_edit") {
    return (
      <p
        className="strip strip--danger"
        role="alert"
        data-testid="conflict-notice"
      >
        {labelFor("refusal", "concurrent_edit")}
      </p>
    );
  }
  if (actionData.error === "price_refused") {
    return (
      <p
        className="strip strip--danger"
        role="status"
        data-testid="price-refused"
      >
        {TERM.price_refused}
      </p>
    );
  }
  if (actionData.status === 403) {
    return (
      <p
        className="strip strip--danger"
        role="status"
        data-testid="action-strip"
      >
        {ACCESS_LABEL.no_permission}{" "}
        <code className="code">{actionData.status}</code>
      </p>
    );
  }
  return (
    <p className="strip strip--danger" role="status" data-testid="action-strip">
      <code className="code">{actionData.error ?? actionData.status}</code>
    </p>
  );
}
