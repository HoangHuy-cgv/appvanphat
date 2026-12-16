import { useRef, useState } from "react";
import { labelFor } from "../../../labels/index.ts";
import { useIsMobile } from "../../platform/public.ts";

export function InvoiceNumberCell({
  id,
  invoiced,
  invoiceNumber,
  emptyLabel,
  testIdPrefix,
  disabled,
  onSave,
}: {
  id: string;
  invoiced: boolean;
  invoiceNumber: string | null;
  emptyLabel: string;
  testIdPrefix: string;
  disabled?: boolean | undefined;
  onSave: (invoiced: boolean, invoiceNumber: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(invoiceNumber ?? "");
  const closedRef = useRef(false);
  const isMobile = useIsMobile();

  function commit() {
    if (closedRef.current) return;
    closedRef.current = true;
    const trimmed = draft.trim();
    const nextNumber = trimmed === "" ? null : trimmed;
    const nextInvoiced = nextNumber !== null;
    setEditing(false);
    if (nextInvoiced !== invoiced || nextNumber !== (invoiceNumber ?? null)) {
      onSave(nextInvoiced, nextNumber);
    }
  }

  if (isMobile) {
    const hasNumber = invoiceNumber !== null && invoiceNumber !== "";
    return (
      <span
        className={
          hasNumber ? "invoice-chip invoice-chip--filled" : "invoice-chip"
        }
        data-testid={`${testIdPrefix}-${id}`}
      >
        <span className="invoice-chip__text">
          {hasNumber ? invoiceNumber : emptyLabel}
        </span>
      </span>
    );
  }

  if (editing) {
    return (
      <form
        className="invoice-edit-form inline-field"
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          commit();
        }}
      >
        <input
          type="text"
          className="inline-field__input"
          data-testid={`${testIdPrefix}-number-${id}`}
          autoFocus
          value={draft}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closedRef.current = true;
              setEditing(false);
            }
          }}
          placeholder={labelFor("invoice", "invoice_number")}
          aria-label={labelFor("invoice", "invoice_number")}
          disabled={disabled}
        />
      </form>
    );
  }

  // Strict invoice rule (Phase 2C): the chip shows the stored invoice number,
  // or the empty label when there is none. There is no issued-without-number
  // state: invoiced always matches a non-empty number.
  const hasNumber = invoiceNumber !== null && invoiceNumber !== "";

  return (
    <button
      type="button"
      className={
        hasNumber ? "invoice-chip invoice-chip--filled" : "invoice-chip"
      }
      data-testid={`${testIdPrefix}-${id}`}
      disabled={disabled}
      onClick={(event) => {
        event.stopPropagation();
        closedRef.current = false;
        setDraft(invoiceNumber ?? "");
        setEditing(true);
      }}
    >
      {hasNumber ? (
        <span className="invoice-chip__text">{invoiceNumber}</span>
      ) : (
        <span className="invoice-chip__text">{emptyLabel}</span>
      )}
    </button>
  );
}
