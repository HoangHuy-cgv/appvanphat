import type { ChangeRecord } from "../public.ts";
import { changeFieldLabel, changeValueText } from "./change-log-text.ts";

export function ChangeLog({
  history,
}: {
  history: ChangeRecord[] | undefined;
}) {
  if (history === undefined || history.length === 0) return null;
  return (
    <ul className="catalog-history" data-testid="change-log">
      {history.map((record, index) => (
        <li key={`${record.field}:${index}`} data-testid="change-log-row">
          <span>{record.actorName ?? "—"}</span>
          <code className="code">{historyFieldLabel(record)}</code>
          <span>{historyValueText(record, record.before)}</span>
          <span>→</span>
          <span>{historyValueText(record, record.after)}</span>
        </li>
      ))}
    </ul>
  );
}

function splitHistoryField(field: string): { prefix: string; code: string } {
  const separator = field.lastIndexOf(" · ");
  if (separator === -1) return { prefix: "", code: field };
  return {
    prefix: field.slice(0, separator),
    code: field.slice(separator + 3),
  };
}

function historyFieldLabel(record: ChangeRecord): string {
  const { prefix, code } = splitHistoryField(record.field);
  const label = changeFieldLabel(code, record.entity);
  return prefix === "" ? label : `${prefix} · ${label}`;
}

function historyValueText(record: ChangeRecord, value: string | null): string {
  const { code } = splitHistoryField(record.field);
  return changeValueText(code, value, record.entity);
}
