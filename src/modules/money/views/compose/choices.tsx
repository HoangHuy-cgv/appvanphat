import { useState, type ReactNode } from "react";
import { Form } from "react-router";

import { labelFor } from "../../../../labels/index.ts";
import { InlineField } from "../../../platform/public.ts";
import type { AccountingUnit, FinancialAccount } from "../../../cash/public.ts";
import type { MoneyCommand, MoneyFields } from "../commands.ts";
import {
  ACCOUNT_CHOICES,
  UNIT_CHOICES,
  accountLabel,
  unitLabel,
} from "../labels.ts";

export function formatViInt(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits === "") return "";
  return digits.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function parseViInt(input: string): string {
  return input.replace(/\D/g, "");
}

export function ChoiceButtons<T extends string>({
  label,
  value,
  options,
  onChange,
  testId,
  disabledOption,
}: {
  label: string;
  value: T;
  options: readonly {
    id: T;
    label: string;
    tone?: "receive" | "pay" | "transfer";
  }[];
  onChange: (id: T) => void;
  testId: string;
  disabledOption?: T;
}) {
  return (
    <div
      className="money-chip-row"
      role="group"
      aria-label={label}
      data-testid={testId}
    >
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="money-chip"
          data-tone={option.tone}
          aria-pressed={option.id === value}
          disabled={option.id === disabledOption}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function optionalPickerLabel(entity: string): string {
  return `${entity} (tùy chọn)`;
}

export function Picker({
  label,
  value,
  options,
  onChange,
  testId,
  bare = false,
}: {
  label: string;
  value: string;
  options: readonly { id: string; label: string }[];
  onChange: (id: string) => void;
  testId: string;
  bare?: boolean;
}) {
  const select = (
    <InlineField>
      <select
        className="inline-field__select"
        aria-label={label}
        value={value}
        data-testid={testId}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.length === 0 ? <option value="">{label}</option> : null}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </InlineField>
  );
  if (bare) return select;
  return (
    <label className="inline-row">
      <span className="inline-row__label">{label}</span>
      {select}
    </label>
  );
}

export function AmountBox({
  label,
  prefix,
  placeholder,
  value,
  onChange,
  testId,
}: {
  label: string;
  prefix?: string;
  placeholder?: string;
  value: string;
  onChange: (digits: string) => void;
  testId?: string;
}) {
  return (
    <InlineField prefix={prefix} suffix="đ">
      <input
        className="inline-field__input num"
        inputMode="numeric"
        aria-label={label}
        placeholder={placeholder ?? "0"}
        value={formatViInt(value)}
        data-testid={testId}
        onChange={(event) => onChange(parseViInt(event.target.value))}
      />
    </InlineField>
  );
}

export function NoteInput({
  value,
  onChange,
  testId,
}: {
  value: string;
  onChange: (value: string) => void;
  testId?: string;
}) {
  return (
    <label className="inline-row">
      <span className="inline-row__label">Ghi chú</span>
      <InlineField>
        <input
          className="inline-field__input"
          aria-label="Ghi chú chứng từ"
          placeholder="Ghi chú chứng từ"
          value={value}
          data-testid={testId}
          onChange={(event) => onChange(event.target.value)}
        />
      </InlineField>
    </label>
  );
}

export function AccountUnit({
  fields,
  onChange,
  testId,
  lockUnit = false,
}: {
  fields: MoneyFields;
  onChange: (fields: MoneyFields) => void;
  testId: string;
  lockUnit?: boolean;
}) {
  return (
    <>
      <ChoiceButtons
        label={labelFor("field", "account")}
        testId={`${testId}-account`}
        value={fields.account}
        options={ACCOUNT_CHOICES.map((id) => ({ id, label: accountLabel(id) }))}
        onChange={(account: FinancialAccount) =>
          onChange({ ...fields, account })
        }
      />
      {lockUnit ? null : (
        <ChoiceButtons
          label={labelFor("accounting_unit", "unit")}
          testId={`${testId}-unit`}
          value={fields.unit}
          options={UNIT_CHOICES.map((id) => ({ id, label: unitLabel(id) }))}
          onChange={(unit: AccountingUnit) => onChange({ ...fields, unit })}
        />
      )}
      <AmountBox
        label={labelFor("field", "amount")}
        prefix={labelFor("field", "amount")}
        value={fields.amount}
        testId={`${testId}-amount`}
        onChange={(amount) => onChange({ ...fields, amount })}
      />
      <NoteInput
        value={fields.note}
        testId={`${testId}-note`}
        onChange={(note) => onChange({ ...fields, note })}
      />
    </>
  );
}

export function CancelBar({
  voucherId,
  required,
  submitting,
  onBack,
}: {
  voucherId: string;
  required: boolean;
  submitting: boolean;
  onBack: () => void;
}) {
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const blocked = required && trimmed === "";
  const command: MoneyCommand = {
    kind: "cancel",
    voucherId,
    reason: trimmed === "" ? null : trimmed,
  };
  return (
    <Form method="post" className="money-cancel-bar">
      {blocked ? null : (
        <input type="hidden" name="command" value={JSON.stringify(command)} />
      )}
      <InlineField className="money-cancel-bar__field">
        <input
          className="inline-field__input"
          aria-label="Lý do hủy phiếu"
          placeholder={
            required ? "Nhập lý do hủy phiếu..." : "Lý do hủy (tùy chọn)"
          }
          value={reason}
          required={required}
          autoFocus
          onChange={(event) => setReason(event.target.value)}
        />
      </InlineField>
      <button type="button" className="button button--ghost" onClick={onBack}>
        Quay lại
      </button>
      <button
        type="submit"
        className="button button--danger"
        disabled={submitting || blocked}
      >
        {labelFor("action", "cancel_voucher")}
      </button>
    </Form>
  );
}

export function ComposeShell({
  command,
  disabled,
  label,
  onClose,
  children,
}: {
  command: MoneyCommand | null;
  disabled: boolean;
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Form method="post" className="money-drawer-form">
      {command === null ? null : (
        <input type="hidden" name="command" value={JSON.stringify(command)} />
      )}
      <div className="drawer-form__body" data-testid="money-compose">
        {children}
      </div>
      <div className="drawer-footer">
        <button
          type="button"
          className="button button--ghost"
          onClick={onClose}
        >
          {labelFor("action", "cancel")}
        </button>
        <button
          type="submit"
          className="button button--primary"
          disabled={disabled || command === null}
        >
          {label}
        </button>
      </div>
    </Form>
  );
}
