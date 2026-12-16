import { formatDocumentDate, formatSmartDate } from "./date.ts";

export function SmartDate({ at, now }: { at: string; now?: Date }) {
  const screen = formatSmartDate(at, now);
  const printed = formatDocumentDate(at);
  if (screen === printed) return <span className="smart-date">{screen}</span>;
  return (
    <span className="smart-date">
      <span className="smart-date__screen">{screen}</span>
      <span className="smart-date__print">{printed}</span>
    </span>
  );
}
