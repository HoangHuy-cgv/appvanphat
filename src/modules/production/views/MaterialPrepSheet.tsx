import { useState } from "react";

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
      {PREP_TRACKS.map((track) => (
        <PrepTrackForm
          key={JSON.stringify([track, prep[track]])}
          track={track}
          entry={prep[track]}
          disabled={disabled}
          canEdit={canEdit}
          onSave={onSave}
          onSlit={onSlit}
          slitCode={slitCode}
        />
      ))}
    </section>
  );
}

function PrepTrackForm({
  track,
  entry,
  disabled,
  canEdit,
  onSave,
  onSlit,
  slitCode,
}: {
  track: PrepTrack;
  entry: PrepEntry;
  disabled: boolean;
  canEdit: boolean;
  onSave: (track: PrepTrack, entry: PrepEntry) => void;
  onSlit?: (() => void) | undefined;
  slitCode?: string | undefined;
}) {
  const [status, setStatus] = useState(entry.status);
  const hint = [
    entry.widthMm === null ? null : `${entry.widthMm} mm`,
    entry.note,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <form
      data-status-dirty={status !== entry.status}
      aria-label={TRACK_NAMES[track]}
      data-testid={`material-prep-${track}`}
      onInvalidCapture={(event) => {
        const details =
          event.target instanceof HTMLElement
            ? event.target.closest("details")
            : null;
        if (details) details.open = true;
      }}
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
      <div className="production-prep__row">
        <h4>{TRACK_NAMES[track]}</h4>
        <InlineField>
          <select
            disabled={disabled}
            className="inline-field__select"
            aria-label={labelFor("field", "status")}
            name="status"
            value={status}
            onChange={(event) => {
              const next = event.currentTarget.value;
              if (isOneOf(PREP_STATUSES[track], next)) setStatus(next);
            }}
          >
            {PREP_STATUSES[track].map((status) => (
              <option key={status} value={status}>
                {STATUS_NAMES[status]}
              </option>
            ))}
          </select>
        </InlineField>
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
        {track === "printedFilm" && entry.purchaseOrderCode ? (
          <a
            className="production-prep__po"
            href={`/purchase?q=${encodeURIComponent(entry.purchaseOrderCode)}`}
          >
            {entry.purchaseOrderCode}
          </a>
        ) : null}
      </div>
      {track === "plainFilmSlitting" && slitCode ? (
        <p role="status">
          Đã ghi chia cuộn {slitCode}. Xác nhận sẵn sàng khi đủ màng.
        </p>
      ) : null}
      <details>
        <summary>
          Chi tiết
          {hint ? <span className="production-prep__hint">{hint}</span> : null}
        </summary>
        <div className="production-prep__fields">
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
        </div>
      </details>
      {canEdit ? (
        <button
          type="submit"
          className="button button--secondary production-prep__save"
          disabled={disabled}
        >
          {labelFor("action", "save")}
        </button>
      ) : null}
    </form>
  );
}
