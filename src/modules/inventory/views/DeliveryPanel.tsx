import { useState } from "react";
import { useSearchParams } from "react-router";

import { labelFor } from "../../../labels/index.ts";
import { externalName } from "../../catalog/public.ts";
import {
  apiFetch,
  CatalogTable,
  Drawer,
  ExportCsvButton,
  formatGroupedInput,
  InlineField,
  Modal,
  Pagination,
  parseGroupedInput,
  PdfPreviewModal,
  SmartDate,
  tryReadJson,
  usePdfPreview,
  useTablePage,
  type CsvColumn,
} from "../../platform/public.ts";
import {
  deliveryNotePdfSpec,
  externalProductName,
} from "../../sales/public.ts";
import type {
  DeliveryBoard,
  DeliveryCandidate,
  DeliveryCandidateLine,
  DeliveryNoteLine,
  DeliveryNoteView,
} from "./shapes.ts";

type LightboxState = { src: string; title: string } | null;

type CreatedDeliveryResponse = {
  delivery?: {
    id: string;
    code: string;
    salesOrderId: string;
    state: DeliveryNoteView["state"];
    photoKey: string | null;
    postedBy: string | null;
    postedAt: string | null;
    createdAt: string;
    lines: {
      salesOrderLineId: string;
      quantityMicros: number;
      unitPrice: number;
    }[];
  };
  error?: string;
};

export function deliveryErrorLabel(code: string): string {
  switch (code) {
    case "delivery_unpaid":
      return labelFor("error", "delivery_unpaid");
    case "silk_job_pending":
      return labelFor("error", "silk_job_pending");
    case "invalid_voucher_state":
      return labelFor("error", "invalid_voucher_state");
    case "invalid_quantity":
      return labelFor("error", "invalid_quantity");
    case "invalid_order_state":
      return labelFor("error", "invalid_order_state");
    case "invalid_order_type":
      return labelFor("error", "invalid_order_type");
    case "photo_required":
      return labelFor("error", "photo_required");
    case "missing_proof_photo":
      return labelFor("error", "missing_proof_photo");
    case "invalid_photo":
      return labelFor("error", "invalid_photo");
    case "photo_too_large":
      return labelFor("error", "photo_too_large");
    case "photo_upload_failed":
      return labelFor("error", "photo_upload_failed");
    case "offline":
      return labelFor("error", "offline");
    case "negative_stock":
      return labelFor("error", "negative_stock");
    case "no_permission":
      return labelFor("error", "no_permission");
    case "unauthorized":
      return labelFor("error", "unauthorized");
    case "order_not_found":
      return labelFor("error", "order_not_found");
    case "line_not_found":
      return labelFor("error", "line_not_found");
    case "line_missing_price":
      return labelFor("error", "line_missing_price");
    default:
      return labelFor("refusal", "unknown_error");
  }
}

function quantities(values: readonly string[]): string {
  if (values.length === 1) return values[0] ?? "";
  const total = values.reduce((sum, value) => sum + Number(value), 0);
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 }).format(
    total,
  );
}

function quantitiesText(values: readonly string[]): string {
  if (values.length === 1) return formatGroupedInput(values[0] ?? "", true);
  const total = values.reduce((sum, value) => sum + Number(value), 0);
  return new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 6 }).format(
    total,
  );
}

function lineProducts(lines: readonly DeliveryCandidateLine[]): string {
  return [...new Set(lines.map((line) => line.productName))].join(" · ");
}

function lineProductsExternal(lines: readonly DeliveryCandidateLine[]): string {
  return [...new Set(lines.map((line) => externalProductName(line)))].join(
    " · ",
  );
}

function noteProductsSummary(lines: readonly DeliveryNoteLine[]): string {
  return lines
    .map(
      (line) =>
        `${line.productName} (${formatGroupedInput(line.quantity, true)} ${labelFor("unit", line.unit)})`,
    )
    .join(" · ");
}

function noteProductsExternal(lines: readonly DeliveryNoteLine[]): string {
  return lines
    .map(
      (line) =>
        `${externalProductName(line)} (${formatGroupedInput(line.quantity, true)} ${labelFor("unit", line.unit)})`,
    )
    .join(" · ");
}

function noteQuantitiesSummary(lines: readonly DeliveryNoteLine[]): string {
  return lines
    .map(
      (line) =>
        `${formatGroupedInput(line.quantity, true)} ${labelFor("unit", line.unit)}`,
    )
    .join(" + ");
}

function photoUrl(key: string): string {
  return "/api/inventory/photos/" + encodeURIComponent(key);
}

function LockIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

async function uploadPhoto(file: File): Promise<string> {
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    throw new Error("offline");
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    let response: Response;
    try {
      response = await apiFetch("/api/inventory/uploads/delivery-photo", {
        method: "POST",
        headers: { "content-type": file.type },
        body: await file.arrayBuffer(),
      });
    } catch {
      if (attempt === 3) throw new Error("offline");
      continue;
    }
    const body = await tryReadJson<{ key?: string; error?: string }>(response);
    if (!response.ok || typeof body?.key !== "string") {
      throw new Error(body?.error ?? "photo_upload_failed");
    }
    return body.key;
  }
  throw new Error("offline");
}

function buildCreatedNoteView(
  created: NonNullable<CreatedDeliveryResponse["delivery"]>,
  candidate: DeliveryCandidate,
): DeliveryNoteView {
  const byLineId = new Map(
    candidate.lines.map((line) => [line.lineId, line] as const),
  );
  return {
    id: created.id,
    code: created.code,
    salesOrderId: created.salesOrderId,
    orderCode: candidate.orderCode,
    customerName: candidate.customerName,
    customerFullName: candidate.customerFullName ?? null,
    state: created.state,
    photoKey: created.photoKey,
    postedBy: created.postedBy,
    postedAt: created.postedAt,
    createdAt: created.createdAt,
    lines: created.lines.map((line) => {
      const match = byLineId.get(line.salesOrderLineId);
      return {
        productName: match?.productName ?? "",
        productFullName: match?.productFullName ?? null,
        unit: match?.unit ?? "piece",
        quantity: String(line.quantityMicros / 1_000_000),
        unitPrice: line.unitPrice,
      };
    }),
  };
}

export function DeliveryPanel({
  board,
  onChanged,
}: {
  board: DeliveryBoard;
  onChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"candidates" | "notes">("candidates");
  const [, setParams] = useSearchParams();
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState>(null);
  const pdfPreview = usePdfPreview();

  const doneNotes = board.notes.filter(
    (entry) => entry.state === "delivery_done",
  );
  const candidate =
    board.candidates.find((entry) => entry.orderId === activeOrderId) ?? null;

  function selectTab(nextTab: "candidates" | "notes") {
    setTab(nextTab);
    setParams(
      (prev) => {
        if (!prev.has("page")) return prev;
        const next = new URLSearchParams(prev);
        next.delete("page");
        return next;
      },
      { replace: true },
    );
  }

  return (
    <>
      <div className="catalog-toolbar">
        <div
          className="tabs inventory-delivery__tabs"
          role="tablist"
          aria-label={labelFor("screen", "delivery")}
        >
          <button
            type="button"
            role="tab"
            className="tabs__tab"
            aria-selected={tab === "candidates"}
            data-testid="delivery-tab-candidates"
            onClick={() => selectTab("candidates")}
          >
            {labelFor("field", "delivery_candidates")}
          </button>
          <button
            type="button"
            role="tab"
            className="tabs__tab"
            aria-selected={tab === "notes"}
            data-testid="delivery-tab-notes"
            onClick={() => selectTab("notes")}
          >
            {labelFor("delivery_state", "delivery_done")}
          </button>
        </div>
        <div className="catalog-toolbar__actions">
          {tab === "candidates" ? (
            <DeliveryCandidatesExport candidates={board.candidates} />
          ) : (
            <DeliveryNotesExport notes={doneNotes} />
          )}
        </div>
      </div>

      {tab === "candidates" ? (
        <DeliveryCandidatesTable
          candidates={board.candidates}
          notes={board.notes}
          onSelect={setActiveOrderId}
        />
      ) : (
        <DeliveredNotesTable
          notes={doneNotes}
          onViewPhoto={(note) => {
            if (note.photoKey !== null) {
              setLightbox({
                src: photoUrl(note.photoKey),
                title: `${note.code} · ${note.orderCode}`,
              });
            }
          }}
          onPrint={(note) => {
            void pdfPreview.open(deliveryNotePdfSpec(note));
          }}
        />
      )}

      {candidate === null ? null : (
        <DeliveryOrderDrawer
          key={candidate.orderId}
          candidate={candidate}
          draft={
            board.notes.find(
              (entry) =>
                entry.salesOrderId === candidate.orderId &&
                entry.state === "delivery_draft",
            ) ?? null
          }
          doneNotes={doneNotes.filter(
            (entry) => entry.salesOrderId === candidate.orderId,
          )}
          onClose={() => setActiveOrderId(null)}
          onChanged={onChanged}
          onPrint={(note) => {
            void pdfPreview.open(deliveryNotePdfSpec(note));
          }}
          onViewPhoto={setLightbox}
        />
      )}

      <PdfPreviewModal
        state={pdfPreview.state}
        onClose={pdfPreview.close}
        onDownload={pdfPreview.download}
        onPrint={pdfPreview.print}
      />

      {lightbox === null ? null : (
        <PhotoLightbox
          src={lightbox.src}
          title={lightbox.title}
          onClose={() => setLightbox(null)}
        />
      )}
    </>
  );
}

export const deliveryCandidatesCsvColumns: CsvColumn<DeliveryCandidate>[] = [
  {
    header: labelFor("field", "order_code"),
    value: (entry) => entry.orderCode,
  },
  {
    header: labelFor("entity", "customer"),
    value: (entry) => externalName(entry.customerFullName, entry.customerName),
  },
  {
    header: labelFor("field", "payment_mode"),
    value: (entry) => labelFor("payment_mode", entry.paymentMode),
  },
  {
    header: labelFor("entity", "product"),
    value: (entry) => lineProductsExternal(entry.lines),
  },
  {
    header: labelFor("field", "quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.ordered)),
  },
  {
    header: labelFor("field", "produced_quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.produced)),
  },
  {
    header: labelFor("field", "delivered_quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.delivered)),
  },
  {
    header: labelFor("field", "deliverable_quantity"),
    value: (entry) => quantities(entry.lines.map((line) => line.deliverable)),
  },
  {
    header: labelFor("field", "status"),
    value: (entry) =>
      entry.blocked === null
        ? labelFor("delivery_block", "ready")
        : labelFor("delivery_block", entry.blocked),
  },
];

export const deliveryNotesCsvColumns: CsvColumn<DeliveryNoteView>[] = [
  {
    header: labelFor("field", "delivery_code"),
    value: (entry) => entry.code,
  },
  {
    header: labelFor("field", "order_code"),
    value: (entry) => entry.orderCode,
  },
  {
    header: labelFor("entity", "customer"),
    value: (entry) => externalName(entry.customerFullName, entry.customerName),
  },
  {
    header: labelFor("entity", "product"),
    value: (entry) => noteProductsExternal(entry.lines),
  },
  {
    header: labelFor("field", "status"),
    value: (entry) => labelFor("delivery_state", entry.state),
  },
  {
    header: labelFor("field", "created_date"),
    value: (entry) => entry.createdAt.slice(0, 10),
  },
  {
    header: labelFor("field", "proof_photo"),
    value: (entry) => (entry.photoKey === null ? null : entry.photoKey),
  },
];

export function DeliveryCandidatesExport({
  candidates,
}: {
  candidates: DeliveryCandidate[];
}) {
  return (
    <ExportCsvButton
      testId="export-delivery-candidates-csv"
      filename="giao-hang-ung-vien.csv"
      rows={candidates}
      columns={deliveryCandidatesCsvColumns}
    />
  );
}

export function DeliveryNotesExport({ notes }: { notes: DeliveryNoteView[] }) {
  return (
    <ExportCsvButton
      testId="export-delivery-notes-csv"
      filename="phieu-giao.csv"
      rows={notes}
      columns={deliveryNotesCsvColumns}
    />
  );
}

function DeliveryCandidatesTable({
  candidates,
  notes,
  onSelect,
}: {
  candidates: DeliveryCandidate[];
  notes: DeliveryNoteView[];
  onSelect: (orderId: string) => void;
}) {
  const page = useTablePage(candidates.length, "delivery-candidates");
  const visible = candidates.slice(page.start, page.start + page.pageSize);
  const draftByOrder = new Map<string, DeliveryNoteView>();
  for (const note of notes) {
    if (
      note.state === "delivery_draft" &&
      !draftByOrder.has(note.salesOrderId)
    ) {
      draftByOrder.set(note.salesOrderId, note);
    }
  }

  return (
    <section className="catalog-section">
      <CatalogTable
        testId="delivery-candidates-table"
        wrapRef={page.wrapRef}
        padY={page.padY}
        total={candidates.length}
        colgroup={
          <colgroup>
            <col style={{ width: "15%" }} />
            <col style={{ width: "20%" }} />
            <col style={{ width: "22%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "9%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "9%" }} />
          </colgroup>
        }
        headers={[
          <th scope="col" key="order">
            {labelFor("field", "order_code")}
          </th>,
          <th scope="col" key="customer">
            {labelFor("entity", "customer")}
          </th>,
          <th scope="col" key="product">
            {labelFor("entity", "product")}
          </th>,
          <th
            scope="col"
            key="progress"
            className="num"
          >{`${labelFor("field", "delivered_quantity")} / SL`}</th>,
          <th scope="col" key="deliverable" className="num">
            {labelFor("field", "deliverable_quantity")}
          </th>,
          <th scope="col" key="blocked" className="center">
            {labelFor("field", "status")}
          </th>,
          <th scope="col" key="action" className="num">
            {labelFor("field", "action")}
          </th>,
        ]}
      >
        {visible.map((entry) => {
          const products = lineProducts(entry.lines);
          const orderedText = quantitiesText(
            entry.lines.map((line) => line.ordered),
          );
          const producedText = quantitiesText(
            entry.lines.map((line) => line.produced),
          );
          const deliveredText = quantitiesText(
            entry.lines.map((line) => line.delivered),
          );
          const deliverableText = quantitiesText(
            entry.lines.map((line) => line.deliverable),
          );
          const draft = draftByOrder.get(entry.orderId) ?? null;
          const isBlocked = entry.blocked !== null;
          const statusLabel = isBlocked
            ? labelFor("delivery_block", entry.blocked!)
            : draft !== null
              ? `${labelFor("field", "delivery_in_transit")} · ${draft.code}`
              : labelFor("delivery_block", "ready");
          const pillTone = isBlocked
            ? "danger"
            : draft !== null
              ? "warning"
              : "success";

          return (
            <tr
              key={entry.orderId}
              className={isBlocked ? undefined : "catalog-table__row"}
              data-testid={`delivery-candidate-${entry.orderId}`}
              data-blocked={entry.blocked ?? "ready"}
              onClick={isBlocked ? undefined : () => onSelect(entry.orderId)}
            >
              <td className="delivery-order-cell">
                <span>{entry.orderCode}</span>
                {entry.paymentMode !== "prepaid" ? (
                  <span className="delivery-order-mode">
                    {labelFor("payment_mode", entry.paymentMode)}
                  </span>
                ) : null}
              </td>
              <td className="cell-primary" title={entry.customerName}>
                {entry.customerName}
              </td>
              <td title={products}>{products}</td>
              <td
                className="num"
                title={`Đặt: ${orderedText} · Đã SX: ${producedText} · Đã giao: ${deliveredText}`}
              >
                {`${deliveredText} / ${orderedText}`}
              </td>
              <td className="num">{deliverableText}</td>
              <td className="center">
                <span className={`pill pill--${pillTone}`} title={statusLabel}>
                  {isBlocked ? <LockIcon /> : null}
                  {statusLabel}
                </span>
              </td>
              <td className="num">
                {isBlocked ? (
                  "—"
                ) : (
                  <button
                    type="button"
                    className={`button ${draft !== null ? "button--primary" : "button--secondary"} table-action-btn`}
                    data-testid={`delivery-open-${entry.orderId}`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelect(entry.orderId);
                    }}
                  >
                    {labelFor(
                      "action",
                      draft !== null
                        ? "confirm_draft_delivery"
                        : "deliver_order",
                    )}
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </CatalogTable>
      <Pagination
        safePage={page.safePage}
        pageCount={page.pageCount}
        pageItems={page.pageItems}
        onPageChange={page.setPage}
        testId="delivery-candidates-pagination"
      />
    </section>
  );
}

function DeliveredNotesTable({
  notes,
  onViewPhoto,
  onPrint,
}: {
  notes: DeliveryNoteView[];
  onViewPhoto: (note: DeliveryNoteView) => void;
  onPrint: (note: DeliveryNoteView) => void;
}) {
  const page = useTablePage(notes.length, "delivery-notes");
  const visible = notes.slice(page.start, page.start + page.pageSize);

  return (
    <section className="catalog-section">
      <CatalogTable
        testId="delivery-notes-table"
        wrapRef={page.wrapRef}
        padY={page.padY}
        total={notes.length}
        colgroup={
          <colgroup>
            <col style={{ width: "14%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "20%" }} />
            <col style={{ width: "24%" }} />
            <col style={{ width: "11%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "8%" }} />
          </colgroup>
        }
        headers={[
          <th scope="col" key="code">
            {labelFor("field", "delivery_code")}
          </th>,
          <th scope="col" key="order">
            {labelFor("field", "order_code")}
          </th>,
          <th scope="col" key="customer">
            {labelFor("entity", "customer")}
          </th>,
          <th scope="col" key="product">
            {labelFor("entity", "product")}
          </th>,
          <th scope="col" key="created">
            {labelFor("field", "created_date")}
          </th>,
          <th scope="col" key="photo">
            {labelFor("field", "proof_photo")}
          </th>,
          <th scope="col" key="action" className="num">
            {labelFor("field", "action")}
          </th>,
        ]}
      >
        {visible.map((entry) => {
          const products = noteProductsSummary(entry.lines);
          return (
            <tr key={entry.id} data-testid={`delivery-note-${entry.id}`}>
              <td className="cell-primary">{entry.code}</td>
              <td>{entry.orderCode}</td>
              <td title={entry.customerName}>{entry.customerName}</td>
              <td title={products}>{products}</td>
              <td className="cell-muted">
                <SmartDate at={entry.createdAt} />
              </td>
              <td>
                {entry.photoKey === null ? (
                  "—"
                ) : (
                  <button
                    type="button"
                    className="inventory-delivery__thumb-btn"
                    data-testid={`delivery-note-photo-${entry.id}`}
                    title={labelFor("field", "proof_photo")}
                    onClick={() => onViewPhoto(entry)}
                  >
                    <img
                      className="inventory-delivery__thumb"
                      src={photoUrl(entry.photoKey)}
                      alt={labelFor("field", "proof_photo")}
                    />
                  </button>
                )}
              </td>
              <td className="num">
                <button
                  type="button"
                  className="button button--secondary table-action-btn"
                  data-testid={`delivery-note-print-${entry.id}`}
                  onClick={() => onPrint(entry)}
                >
                  {labelFor("action", "print")}
                </button>
              </td>
            </tr>
          );
        })}
      </CatalogTable>
      <Pagination
        safePage={page.safePage}
        pageCount={page.pageCount}
        pageItems={page.pageItems}
        onPageChange={page.setPage}
        testId="delivery-notes-pagination"
      />
    </section>
  );
}

function DeliveryOrderDrawer({
  candidate,
  draft,
  doneNotes,
  onClose,
  onChanged,
  onPrint,
  onViewPhoto,
}: {
  candidate: DeliveryCandidate;
  draft: DeliveryNoteView | null;
  doneNotes: DeliveryNoteView[];
  onClose: () => void;
  onChanged: () => Promise<void>;
  onPrint: (note: DeliveryNoteView) => void;
  onViewPhoto: (lightbox: LightboxState) => void;
}) {
  const [amounts, setAmounts] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      candidate.lines.map((line) => [line.lineId, line.deliverable]),
    ),
  );
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectDraftFile = (picked: File | null) => {
    setFile(picked);
    if (picked === null) {
      setPreviewUrl(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setPreviewUrl(reader.result);
    };
    reader.readAsDataURL(picked);
  };

  const activePhotoSrc =
    draft !== null
      ? draft.photoKey !== null
        ? photoUrl(draft.photoKey)
        : null
      : previewUrl;

  const uploadDraftPhotoNow = async (picked: File) => {
    if (draft === null) return;
    setPending(true);
    setError(null);
    let photoKey: string;
    try {
      photoKey = await uploadPhoto(picked);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "photo_upload_failed",
      );
      setPending(false);
      return;
    }
    let response: Response;
    try {
      response = await apiFetch(`/api/inventory/deliveries/${draft.id}/photo`, {
        method: "POST",
        json: { photoKey },
      });
    } catch {
      setError("offline");
      setPending(false);
      return;
    }
    const body = await tryReadJson<{ error?: string }>(response);
    setPending(false);
    if (!response.ok) {
      setError(body?.error ?? "unknown_error");
      return;
    }
    await onChanged();
  };

  const handleConfirm = async () => {
    setPending(true);
    setError(null);

    if (draft !== null) {
      let response: Response;
      try {
        response = await apiFetch(
          `/api/inventory/deliveries/${draft.id}/confirm`,
          {
            method: "POST",
            headers: { "idempotency-key": crypto.randomUUID() },
          },
        );
      } catch {
        setError("offline");
        setPending(false);
        return;
      }
      const body = await tryReadJson<{ error?: string }>(response);
      setPending(false);
      if (!response.ok) {
        setError(body?.error ?? "unknown_error");
        return;
      }
      await onChanged();
      onClose();
      return;
    }

    if (file === null) {
      setError("photo_required");
      setPending(false);
      return;
    }

    let photoKey: string;
    try {
      photoKey = await uploadPhoto(file);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "photo_upload_failed",
      );
      setPending(false);
      return;
    }

    let response: Response;
    try {
      response = await apiFetch("/api/inventory/deliveries", {
        method: "POST",
        headers: { "idempotency-key": crypto.randomUUID() },
        json: {
          salesOrderId: candidate.orderId,
          lines: candidate.lines.map((line) => ({
            lineId: line.lineId,
            quantity: amounts[line.lineId] ?? line.deliverable,
          })),
          photoKey,
          confirm: true,
        },
      });
    } catch {
      setError("offline");
      setPending(false);
      return;
    }
    const body = await tryReadJson<CreatedDeliveryResponse>(response);
    setPending(false);
    if (!response.ok) {
      setError(body?.error ?? "unknown_error");
      return;
    }
    await onChanged();
    onClose();
  };

  const handlePrintBefore = async () => {
    if (draft !== null) {
      onPrint(draft);
      return;
    }
    setPending(true);
    setError(null);
    let photoKey: string | null = null;
    try {
      if (file !== null) photoKey = await uploadPhoto(file);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "photo_upload_failed",
      );
      setPending(false);
      return;
    }

    let response: Response;
    try {
      response = await apiFetch("/api/inventory/deliveries", {
        method: "POST",
        json: {
          salesOrderId: candidate.orderId,
          lines: candidate.lines.map((line) => ({
            lineId: line.lineId,
            quantity: amounts[line.lineId] ?? line.deliverable,
          })),
          photoKey,
          confirm: false,
        },
      });
    } catch {
      setError("offline");
      setPending(false);
      return;
    }
    const body = await tryReadJson<CreatedDeliveryResponse>(response);
    setPending(false);
    if (!response.ok || body?.delivery === undefined) {
      setError(body?.error ?? "unknown_error");
      return;
    }
    selectDraftFile(null);
    const createdView = buildCreatedNoteView(body.delivery, candidate);
    await onChanged();
    onPrint(createdView);
  };

  const handleCancelDraft = async () => {
    if (draft === null) return;
    setPending(true);
    setError(null);
    let response: Response;
    try {
      response = await apiFetch(
        `/api/inventory/deliveries/${draft.id}/cancel`,
        { method: "POST" },
      );
    } catch {
      setError("offline");
      setPending(false);
      return;
    }
    const body = await tryReadJson<{ error?: string }>(response);
    setPending(false);
    if (!response.ok) {
      setError(body?.error ?? "unknown_error");
      return;
    }
    await onChanged();
  };

  const statusText =
    draft !== null
      ? `${labelFor("field", "delivery_in_transit")} · ${draft.code}`
      : labelFor("delivery_block", "ready");

  return (
    <Drawer
      isOpen
      title={candidate.orderCode}
      status={
        <span
          className={`pill pill--${draft !== null ? "warning" : "success"}`}
          title={statusText}
        >
          {statusText}
        </span>
      }
      onPrint={draft !== null ? () => onPrint(draft) : undefined}
      onClose={onClose}
    >
      <div className="drawer-view" data-testid="delivery-draft-drawer">
        <div className="drawer-view__body">
          {error === null ? null : (
            <p
              className="strip strip--danger"
              role="alert"
              data-testid="delivery-error"
            >
              {deliveryErrorLabel(error)}
            </p>
          )}
          {draft === null ? null : (
            <p className="inventory-delivery__transit-notice">
              <span>{`${labelFor("field", "delivery_in_transit")} · ${draft.code}`}</span>
            </p>
          )}

          <dl className="property-list">
            <div className="property-item">
              <dt>{labelFor("entity", "customer")}</dt>
              <dd>{candidate.customerName}</dd>
            </div>
            <div className="property-item">
              <dt>{labelFor("field", "payment_mode")}</dt>
              <dd>{labelFor("payment_mode", candidate.paymentMode)}</dd>
            </div>
            <div className="property-item">
              <dt>{labelFor("field", "quantity")}</dt>
              <dd className="num">
                {quantitiesText(candidate.lines.map((line) => line.ordered))}
              </dd>
            </div>
            <div className="property-item">
              <dt>{labelFor("field", "produced_quantity")}</dt>
              <dd className="num">
                {quantitiesText(candidate.lines.map((line) => line.produced))}
              </dd>
            </div>
            <div className="property-item">
              <dt>{labelFor("field", "delivered_quantity")}</dt>
              <dd className="num">
                {quantitiesText(candidate.lines.map((line) => line.delivered))}
              </dd>
            </div>
            <div className="property-item">
              <dt>{labelFor("field", "deliverable_quantity")}</dt>
              <dd className="num">
                {quantitiesText(
                  candidate.lines.map((line) => line.deliverable),
                )}
              </dd>
            </div>
          </dl>

          <section className="drawer-section">
            <h3 className="drawer-section__title">
              {labelFor("field", "delivery_batch_qty")}
            </h3>
            {draft !== null
              ? draft.lines.map((line, index) => (
                  <div
                    className="inventory-delivery__line"
                    key={`${draft.id}-${String(index)}`}
                  >
                    <span className="inventory-delivery__line-name">
                      {line.productName}
                    </span>
                    <span className="num">
                      {formatGroupedInput(line.quantity, true)}{" "}
                      {labelFor("unit", line.unit)}
                    </span>
                  </div>
                ))
              : candidate.lines.map((line) => (
                  <div className="inventory-delivery__line" key={line.lineId}>
                    <span className="inventory-delivery__line-name">
                      {line.productName}
                    </span>
                    {line.source === "production" ? (
                      <InlineField suffix={labelFor("unit", line.unit)}>
                        <input
                          type="text"
                          className="inline-field__input num"
                          inputMode="decimal"
                          value={formatGroupedInput(
                            amounts[line.lineId] ?? "",
                            true,
                          )}
                          aria-label={labelFor("field", "deliverable_quantity")}
                          data-testid={`delivery-line-qty-${line.lineId}`}
                          onChange={(event) =>
                            setAmounts((current) => ({
                              ...current,
                              [line.lineId]: parseGroupedInput(
                                event.target.value,
                                true,
                              ),
                            }))
                          }
                        />
                      </InlineField>
                    ) : (
                      <span
                        className="num"
                        data-testid={`delivery-line-qty-${line.lineId}`}
                      >
                        {formatGroupedInput(line.deliverable, true)}{" "}
                        {labelFor("unit", line.unit)}
                      </span>
                    )}
                  </div>
                ))}
          </section>

          <section className="drawer-section">
            <h3 className="drawer-section__title">
              {labelFor("field", "proof_photo")}
            </h3>
            {activePhotoSrc === null ? null : (
              <button
                type="button"
                className="inventory-delivery__photo-btn"
                onClick={() =>
                  onViewPhoto({
                    src: activePhotoSrc,
                    title: draft?.code ?? candidate.orderCode,
                  })
                }
              >
                <img
                  className="inventory-delivery__photo"
                  src={activePhotoSrc}
                  alt={labelFor("field", "proof_photo")}
                  data-testid="delivery-photo"
                />
              </button>
            )}
            <div className="inventory-delivery__photo-actions">
              <label className="inventory-delivery__photo-pick">
                <span className="button button--secondary">
                  {labelFor(
                    "action",
                    activePhotoSrc !== null ? "replace_photo" : "choose_photo",
                  )}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  data-testid="delivery-photo-input"
                  disabled={pending}
                  onChange={(event) => {
                    const picked = event.target.files?.[0] ?? null;
                    if (picked === null) return;
                    if (draft !== null) {
                      void uploadDraftPhotoNow(picked);
                    } else {
                      selectDraftFile(picked);
                    }
                  }}
                />
                {draft === null && file !== null ? (
                  <span className="inventory-delivery__file-name">
                    {file.name}
                  </span>
                ) : null}
              </label>
              {draft === null && file !== null ? (
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => selectDraftFile(null)}
                >
                  {labelFor("action", "cancel")}
                </button>
              ) : null}
            </div>
          </section>

          {doneNotes.length === 0 ? null : (
            <section
              className="drawer-section"
              data-testid="delivery-previous-batches"
            >
              <h3 className="drawer-section__title">
                {labelFor("field", "delivery_previous_batches")}
              </h3>
              <table className="catalog-table inventory-card-table">
                <thead>
                  <tr>
                    <th scope="col">{labelFor("field", "delivery_code")}</th>
                    <th scope="col">{labelFor("field", "created_date")}</th>
                    <th scope="col" className="num">
                      {labelFor("field", "quantity")}
                    </th>
                    <th scope="col" className="num">
                      {labelFor("field", "action")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {doneNotes.map((dn) => (
                    <tr key={dn.id}>
                      <td>{dn.code}</td>
                      <td className="cell-muted">
                        <SmartDate at={dn.createdAt} />
                      </td>
                      <td className="num">{noteQuantitiesSummary(dn.lines)}</td>
                      <td className="num">
                        <div className="drawer-footer__actions">
                          {dn.photoKey === null ? null : (
                            <button
                              type="button"
                              className="button button--secondary table-action-btn"
                              onClick={() =>
                                onViewPhoto({
                                  src: photoUrl(dn.photoKey!),
                                  title: `${dn.code} · ${dn.orderCode}`,
                                })
                              }
                            >
                              {labelFor("action", "view_photo")}
                            </button>
                          )}
                          <button
                            type="button"
                            className="button button--secondary table-action-btn"
                            onClick={() => onPrint(dn)}
                          >
                            {labelFor("action", "print")}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </div>

        <div className="drawer-footer drawer-footer--between">
          {draft !== null ? (
            <>
              <div className="drawer-footer__left">
                <button
                  type="button"
                  className="button button--ghost"
                  data-testid="delivery-cancel"
                  disabled={pending}
                  onClick={() => {
                    void handleCancelDraft();
                  }}
                >
                  {labelFor("action", "cancel_voucher")}
                </button>
              </div>
              <div className="drawer-footer__actions">
                <button
                  type="button"
                  className="button button--secondary"
                  data-testid="delivery-print-before"
                  disabled={pending}
                  onClick={() => onPrint(draft)}
                >
                  {labelFor("action", "print")}
                </button>
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="delivery-confirm"
                  disabled={pending}
                  onClick={() => {
                    void handleConfirm();
                  }}
                >
                  {labelFor("action", "desktop_delivery_confirm")}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="drawer-footer__left">
                <button
                  type="button"
                  className="button button--secondary"
                  data-testid="delivery-print-before"
                  disabled={pending}
                  onClick={() => {
                    void handlePrintBefore();
                  }}
                >
                  {labelFor("action", "print_delivery_before")}
                </button>
              </div>
              <div className="drawer-footer__actions">
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="delivery-confirm"
                  disabled={pending}
                  onClick={() => {
                    void handleConfirm();
                  }}
                >
                  {labelFor("action", "desktop_delivery_confirm")}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </Drawer>
  );
}

function PhotoLightbox({
  src,
  title,
  onClose,
}: {
  src: string;
  title: string;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <div data-testid="delivery-photo-lightbox">
        <img
          src={src}
          alt={title}
          style={{
            maxWidth: "100%",
            maxHeight: "75vh",
            objectFit: "contain",
            borderRadius: "var(--radius-md)",
          }}
        />
      </div>
    </Modal>
  );
}
