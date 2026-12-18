import { InlineField, isOneOf } from "../../platform/public.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  PREP_STATUSES,
  PREP_TRACKS,
  prepReadiness,
  type MaterialPrep,
  type PrepEntry,
  type PrepTrack,
} from "../model/material-prep.ts";

const TRACK_NAMES = {
  printedFilm: "Đặt màng in",
  plainFilmSlitting: "Chia màng trơn",
  bottomFilm: "Màng đáy rời",
} satisfies Record<PrepTrack, string>;

const STATUS_NAMES = {
  pending: "Chưa chuẩn bị",
  ordered: "Đã đặt",
  planned: "Đã lên kế hoạch",
  reserved: "Đã giữ màng",
  ready: "Sẵn sàng",
} satisfies Record<PrepEntry["status"], string>;

export function MaterialPrepSheet({
  prep,
  cuttingReady,
  canEdit,
  pending,
  onSave,
  onSlit,
  slitCode,
}: {
  prep: MaterialPrep;
  cuttingReady: boolean;
  canEdit: boolean;
  pending: boolean;
  onSlit?: (() => void) | undefined;
  slitCode?: string | undefined;
  onSave: (track: PrepTrack, entry: PrepEntry) => void;
}) {
  const { bodyReady } = prepReadiness(prep);
  const disabled = !canEdit || pending;
  return (
    <section
      className="production-group production-prep"
      aria-label="Chuẩn bị màng"
      data-testid="material-prep"
    >
      <h3>Chuẩn bị màng</h3>
      <div aria-live="polite">
        {bodyReady ? (
          <span className="pill pill--success">Đủ ghép thân</span>
        ) : null}{" "}
        {cuttingReady ? (
          <span className="pill pill--success">Đủ cắt túi</span>
        ) : null}
      </div>
      {PREP_TRACKS.map((track) => {
        const entry = prep[track];
        return (
          <form
            key={JSON.stringify([track, entry])}
            aria-label={TRACK_NAMES[track]}
            data-testid={`material-prep-${track}`}
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const width = data.get("widthMm");
              const status = data.get("status");
              if (disabled || !isOneOf(PREP_STATUSES[track], status)) return;
              onSave(track, {
                status,
                note: String(data.get("note") ?? ""),
                widthMm: width ? Number(width) : null,
                purchaseOrderCode: String(data.get("purchaseOrderCode") ?? ""),
              });
            }}
          >
            <h4>{TRACK_NAMES[track]}</h4>
            {track === "plainFilmSlitting" && onSlit ? (
              <button
                type="button"
                className="button button--ghost"
                data-testid="material-prep-slit-open"
                disabled={disabled}
                onClick={onSlit}
              >
                {labelFor("action", "slit_film")}
              </button>
            ) : null}
            {track === "plainFilmSlitting" && slitCode ? (
              <p role="status">
                Đã ghi chia cuộn {slitCode}. Xác nhận sẵn sàng khi đủ màng.
              </p>
            ) : null}
            <InlineField as="label" prefix={labelFor("field", "status")}>
              <select
                disabled={disabled}
                className="inline-field__select"
                name="status"
                defaultValue={entry.status}
              >
                {PREP_STATUSES[track].map((status) => (
                  <option key={status} value={status}>
                    {STATUS_NAMES[status]}
                  </option>
                ))}
              </select>
            </InlineField>
            {track === "printedFilm" ? (
              <>
                <InlineField as="label" prefix="Khổ in (mm)">
                  <input
                    disabled={disabled}
                    className="inline-field__input"
                    type="number"
                    name="widthMm"
                    min="1"
                    step="1"
                    defaultValue={entry.widthMm ?? ""}
                  />
                </InlineField>
                <InlineField as="label" prefix="Mã đơn mua">
                  <input
                    disabled={disabled}
                    className="inline-field__input"
                    name="purchaseOrderCode"
                    defaultValue={entry.purchaseOrderCode ?? ""}
                  />
                </InlineField>
              </>
            ) : null}
            <InlineField as="label" prefix={labelFor("field", "general_note")}>
              <input
                disabled={disabled}
                className="inline-field__input"
                name="note"
                defaultValue={
                  track === "plainFilmSlitting" && slitCode && !entry.note
                    ? `Đã chia cuộn ${slitCode}`
                    : (entry.note ?? "")
                }
              />
            </InlineField>
            {canEdit ? (
              <button
                type="submit"
                className="button button--secondary"
                disabled={disabled}
              >
                {labelFor("action", "save")}
              </button>
            ) : null}
            {entry.purchaseOrderCode !== null ? (
              <a
                className="inline-link"
                href={`/purchase?q=${encodeURIComponent(entry.purchaseOrderCode)}`}
              >
                {entry.purchaseOrderCode}
              </a>
            ) : null}
          </form>
        );
      })}
    </section>
  );
}
