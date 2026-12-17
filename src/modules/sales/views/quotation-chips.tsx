import type { ReactNode } from "react";

import { InlineField } from "../../platform/public.ts";
import {
  exceptionChipsFor,
  uiClosureOf,
  type ExceptionChip,
  type QuoteDraft,
} from "./quotation-frame.ts";

export type QuoteChip = {
  key: string;
  label: string;
  testId: string;
  active: boolean;
  onToggle: () => void;
};

export function noteHas(note: string, text: string): boolean {
  return note
    .split("\n")
    .map((line) => line.trim())
    .includes(text.trim());
}

export function noteAdd(note: string, text: string): string {
  if (noteHas(note, text)) return note;
  const clean = note.replace(/\s+$/, "");
  return clean === "" ? text : `${clean}\n${text}`;
}

export function noteRemove(note: string, text: string): string {
  return note
    .split("\n")
    .filter((line) => line.trim() !== text.trim())
    .join("\n")
    .replace(/\s+$/, "");
}

export function QuoteChipButton({
  testId,
  title,
  active,
  disabled,
  locked,
  onClick,
  children,
}: {
  testId?: string;
  title?: string | undefined;
  active?: boolean;
  disabled?: boolean;
  locked?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      title={title}
      className={`quote-chip${active ? " is-on" : ""}${locked ? " is-locked" : ""}`}
      disabled={disabled || locked ? true : undefined}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function QuoteChipRow({
  chips,
  label,
}: {
  chips: QuoteChip[];
  label: string;
}) {
  if (chips.length === 0) return null;
  return (
    <div
      className={`quote-chips-${Math.min(4, Math.max(2, chips.length))}`}
      role="group"
      aria-label={label}
    >
      {chips.map((chip) => (
        <QuoteChipButton
          key={chip.key}
          testId={chip.testId}
          active={chip.active}
          onClick={chip.onToggle}
        >
          {chip.label}
        </QuoteChipButton>
      ))}
    </div>
  );
}

export function DimCell({
  label,
  testId,
  value,
  onChange,
  unit,
}: {
  label: string;
  testId: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string | undefined;
}) {
  return (
    <InlineField size="sm" prefix={label} suffix={unit ? unit : undefined}>
      <input
        type="number"
        min={1}
        aria-label={label}
        placeholder="0"
        data-testid={testId}
        className="inline-field__input num"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </InlineField>
  );
}

export function exceptionChips(
  draft: QuoteDraft,
  onToggle: (chip: ExceptionChip) => void,
): QuoteChip[] {
  const uiClosure = uiClosureOf(draft.spec);
  return exceptionChipsFor(
    draft.productGroup,
    draft.spec.pouchStyle,
    uiClosure,
  ).map((chip) => ({
    key: chip.key,
    label: chip.label,
    testId: chip.testId,
    active: noteHas(draft.note, chip.note),
    onToggle: () => onToggle(chip),
  }));
}
