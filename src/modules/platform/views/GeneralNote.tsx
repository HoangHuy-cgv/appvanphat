import { labelFor } from "../../../labels/index.ts";

export function GeneralNote({
  note,
  testId,
}: {
  note: string | null | undefined;
  testId: string;
}) {
  // This standalone line repeats the prepaid terms on older records.
  const text = note
    ?.split(/\r?\n/)
    .filter(
      (line) =>
        !/^cọc trước khi mở kỳ[.!]?$/iu.test(line.trim().normalize("NFC")),
    )
    .join("\n")
    .trim();
  if (!text) return null;

  return (
    <div className="order-note-inline" data-testid={testId}>
      <strong>{labelFor("field", "general_note")}:</strong>
      <span>{text}</span>
    </div>
  );
}
