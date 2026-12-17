import { useState } from "react";

import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  Drawer,
  formatNumber,
  InlineField,
  tryReadJson,
} from "../../platform/public.ts";
import type { StockBalanceRow } from "./shapes.ts";

export function FilmSlitDrawer({
  isOpen,
  rows,
  onClose,
  onSlitted,
}: {
  isOpen: boolean;
  rows: StockBalanceRow[];
  onClose: () => void;
  onSlitted: () => void;
}) {
  const candidates = rows.filter(
    (row) =>
      row.warehouse === "van_phat" &&
      row.group === "plain_film" &&
      row.active !== false &&
      row.closingQuantity > 0 &&
      row.widthMm !== null &&
      row.widthMm !== undefined &&
      row.unit === "meter",
  );

  const [sourceMaterialId, setSourceMaterialId] = useState(
    candidates[0]?.id ?? "",
  );
  const [lengthMeters, setLengthMeters] = useState("");
  const [targetWidthMm, setTargetWidthMm] = useState("");
  const [cutCount, setCutCount] = useState("1");
  const [keepOffcutOverride, setKeepOffcutOverride] = useState<boolean | null>(
    null,
  );
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  if (!isOpen) return null;

  const source =
    candidates.find((row) => row.id === sourceMaterialId) ??
    candidates[0] ??
    null;
  const sourceWidth = source?.widthMm ?? null;
  const targetWidthNum = Number(targetWidthMm);
  const cutCountNum = Number(cutCount);
  const validDims =
    sourceWidth !== null &&
    Number.isInteger(targetWidthNum) &&
    targetWidthNum > 0 &&
    Number.isInteger(cutCountNum) &&
    cutCountNum > 0;
  const rem = validDims ? sourceWidth - targetWidthNum * cutCountNum : 0;
  const keepOffcut = rem > 0 ? (keepOffcutOverride ?? rem >= 100) : false;

  const handleDimensionChange = (nextTarget: string, nextCount: string) => {
    setTargetWidthMm(nextTarget);
    setCutCount(nextCount);
    setKeepOffcutOverride(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!source) {
      setErrorMsg("Chưa có cuộn màng nguồn hợp lệ.");
      return;
    }
    const lengthNum = Number(lengthMeters);
    if (!Number.isFinite(lengthNum) || lengthNum <= 0) {
      setErrorMsg("Chiều dài xả phải lớn hơn 0.");
      return;
    }
    if (!Number.isInteger(targetWidthNum) || targetWidthNum <= 0) {
      setErrorMsg("Khổ cắt phải là số nguyên dương.");
      return;
    }
    if (!Number.isInteger(cutCountNum) || cutCountNum <= 0) {
      setErrorMsg("Số cuộn cắt phải là số nguyên dương.");
      return;
    }
    if (sourceWidth !== null && targetWidthNum * cutCountNum > sourceWidth) {
      setErrorMsg(
        `Tổng khổ cắt (${targetWidthNum * cutCountNum}mm) vượt khổ cuộn nguồn (${sourceWidth}mm).`,
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await apiFetch("/api/inventory/slit", {
        method: "POST",
        json: {
          sourceMaterialId: source.id,
          lengthMeters: lengthNum,
          targetWidthMm: targetWidthNum,
          cutCount: cutCountNum,
          offcutWidthMm: rem > 0 && keepOffcut ? rem : null,
          note: note.trim() || null,
        },
      });
      if (!res.ok) {
        const body = await tryReadJson<{ error?: string; message?: string }>(
          res,
        );
        setErrorMsg(
          body?.message ?? body?.error ?? labelFor("refusal", "unknown_error"),
        );
        return;
      }
      onSlitted();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      isOpen={isOpen}
      title={labelFor("action", "slit_film")}
      onClose={onClose}
    >
      <form className="drawer-form" onSubmit={handleSubmit}>
        <div className="drawer-body">
          {candidates.length === 0 ? (
            <p className="strip strip--warning" role="status">
              Không có cuộn màng trơn tồn kho hợp lệ tại kho Vạn Phát.
            </p>
          ) : null}

          <label className="inline-row">
            <span className="inline-row__label">Cuộn nguồn</span>
            <InlineField>
              <select
                className="inline-field__input"
                aria-label="Cuộn nguồn"
                data-testid="slit-source-select"
                value={source?.id ?? ""}
                onChange={(e) => {
                  setSourceMaterialId(e.target.value);
                  setKeepOffcutOverride(null);
                }}
              >
                {candidates.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} ({row.widthMm}mm ·{" "}
                    {formatNumber(row.closingQuantity)} m)
                  </option>
                ))}
              </select>
            </InlineField>
          </label>

          <label className="inline-row">
            <span className="inline-row__label">Chiều dài xả (m)</span>
            <InlineField>
              <input
                type="number"
                min="0.01"
                step="any"
                className="inline-field__input"
                aria-label="Chiều dài xả (m)"
                data-testid="slit-length-input"
                value={lengthMeters}
                onChange={(e) => setLengthMeters(e.target.value)}
                required
              />
            </InlineField>
          </label>

          <label className="inline-row">
            <span className="inline-row__label">Khổ cắt (mm)</span>
            <InlineField>
              <input
                type="number"
                min="1"
                step="1"
                className="inline-field__input"
                aria-label="Khổ cắt (mm)"
                data-testid="slit-target-width-input"
                value={targetWidthMm}
                onChange={(e) =>
                  handleDimensionChange(e.target.value, cutCount)
                }
                required
              />
            </InlineField>
          </label>

          <label className="inline-row">
            <span className="inline-row__label">Số cuộn cắt</span>
            <InlineField>
              <input
                type="number"
                min="1"
                step="1"
                className="inline-field__input"
                aria-label="Số cuộn cắt"
                data-testid="slit-cut-count-input"
                value={cutCount}
                onChange={(e) =>
                  handleDimensionChange(targetWidthMm, e.target.value)
                }
                required
              />
            </InlineField>
          </label>

          {rem > 0 ? (
            <label className="inline-row" data-testid="slit-keep-offcut-row">
              <span className="inline-row__label">Giữ cuộn dư ({rem}mm)</span>
              <input
                type="checkbox"
                data-testid="slit-keep-offcut-checkbox"
                checked={keepOffcut}
                onChange={(e) => setKeepOffcutOverride(e.target.checked)}
              />
            </label>
          ) : null}

          <label className="inline-row">
            <span className="inline-row__label">Ghi chú</span>
            <InlineField>
              <input
                type="text"
                className="inline-field__input"
                aria-label="Ghi chú"
                data-testid="slit-note-input"
                placeholder="Ghi chú chia cuộn..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </InlineField>
          </label>

          {errorMsg ? (
            <div
              className="pill pill--danger"
              role="alert"
              data-testid="slit-error"
            >
              {errorMsg}
            </div>
          ) : null}
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="button button--ghost"
            onClick={onClose}
            disabled={submitting}
          >
            {labelFor("action", "cancel")}
          </button>
          <button
            type="submit"
            className="button button--primary"
            data-testid="slit-submit-btn"
            disabled={submitting || candidates.length === 0}
          >
            {labelFor("action", "slit_film")}
          </button>
        </div>
      </form>
    </Drawer>
  );
}
