import { labelFor } from "../../../labels/index.ts";

const LEGACY_PREPAID_IMPORT =
  /^Nhập Phase\d+\s*·\s*[A-Z0-9-]+\s*·\s*Phát sinh T\d+\s*—\s*cọc trước (?:khi )?mở kỳ(?:\s|$)/iu;

export function GeneralNote({
  note,
  testId,
}: {
  note: string | null | undefined;
  testId: string;
}) {
  // Match the import metadata and prepaid boilerplate together.
  const text = note
    ?.split(/\r?\n/)
    .filter((line) => !LEGACY_PREPAID_IMPORT.test(line.trim().normalize("NFC")))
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
