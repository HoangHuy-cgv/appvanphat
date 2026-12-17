import { useState } from "react";

import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  Drawer,
  formatNumber,
  InlineField,
  readJson,
  tryReadJson,
} from "../../platform/public.ts";
import type { SlitSource } from "../../inventory/public.ts";

type SlitOrder = { id: string; code: string };

export function FilmSlitDrawer({
  candidates,
  loadError,
  order,
  orders,
  initialWidth,
  onClose,
  onSlitted,
}: {
  candidates: SlitSource[] | null;
  loadError: string;
  order: SlitOrder | null;
  orders: SlitOrder[];
  initialWidth: number | null;
  onClose: () => void;
  onSlitted: (code: string) => void;
}) {
  const [sourceMaterialId, setSourceMaterialId] = useState("");
  const [workOrderId, setWorkOrderId] = useState(order?.id ?? "");
  const [trimWidthMm, setTrimWidthMm] = useState("");
  const [trimScrapKg, setTrimScrapKg] = useState("");
  const [lengthMeters, setLengthMeters] = useState("");
  const [targetWidthMm, setTargetWidthMm] = useState(
    initialWidth?.toString() ?? "",
  );
  const [cutCount, setCutCount] = useState("1");
  const [keepOffcutOverride, setKeepOffcutOverride] = useState<boolean | null>(
    null,
  );
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setErrorMsg] = useState("");
  const errorMsg = loadError || submitError;

  const close = () => {
    if (!submitting) onClose();
  };

  const source =
    candidates?.find((row) => row.id === sourceMaterialId) ??
    candidates?.[0] ??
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
  const offcutWidth = rem - Number(trimWidthMm);
  const keepOffcut =
    offcutWidth > 0 && (keepOffcutOverride ?? offcutWidth >= 100);

  const handleDimensionChange = (nextTarget: string, nextCount: string) => {
    setTargetWidthMm(nextTarget);
    setCutCount(nextCount);
    setTrimWidthMm("");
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
      const res = await apiFetch("/api/production/slit", {
        method: "POST",
        json: {
          sourceMaterialId: source.id,
          lengthMeters: lengthNum,
          targetWidthMm: targetWidthNum,
          cutCount: cutCountNum,
          offcutWidthMm: keepOffcut ? offcutWidth : null,
          trimScrapKg: trimScrapKg === "" ? null : Number(trimScrapKg),
          workOrderId: workOrderId || null,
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
      const { slit } = await readJson<{ slit: { code: string } }>(res);
      onSlitted(slit.code);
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
    <Drawer isOpen title={labelFor("action", "slit_film")} onClose={close}>
      <form className="drawer-form" onSubmit={handleSubmit}>
        <div className="drawer-body">
          {candidates === null && !loadError ? (
            <p role="status">Đang tải cuộn màng nguồn…</p>
          ) : null}
          {candidates?.length === 0 ? (
            <p className="strip strip--warning" role="status">
              Không có cuộn màng trơn tồn kho hợp lệ tại kho Vạn Phát.
            </p>
          ) : null}

          {order ? (
            <p>
              Lệnh sản xuất <strong>{order.code}</strong>
            </p>
          ) : orders.length > 0 ? (
            <label className="inline-row">
              <span className="inline-row__label">Lệnh sản xuất</span>
              <InlineField>
                <select
                  className="inline-field__input"
                  value={workOrderId}
                  onChange={(event) => setWorkOrderId(event.target.value)}
                >
                  <option value="">Chia độc lập</option>
                  {orders.map(({ id, code }) => (
                    <option key={id} value={id}>
                      {code}
                    </option>
                  ))}
                </select>
              </InlineField>
            </label>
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
                  setTrimWidthMm("");
                  setKeepOffcutOverride(null);
                }}
              >
                {candidates?.map((row) => (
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
            <label className="inline-row">
              <span className="inline-row__label">Khổ phế biên (mm)</span>
              <InlineField>
                <input
                  className="inline-field__input"
                  type="number"
                  min="0"
                  max={rem}
                  step="1"
                  value={trimWidthMm}
                  onChange={(event) => setTrimWidthMm(event.target.value)}
                />
              </InlineField>
            </label>
          ) : null}

          <label className="inline-row">
            <span className="inline-row__label">Phế biên cân được (kg)</span>
            <InlineField>
              <input
                className="inline-field__input"
                type="number"
                min="0.000001"
                step="any"
                value={trimScrapKg}
                onChange={(event) => setTrimScrapKg(event.target.value)}
              />
            </InlineField>
          </label>

          {offcutWidth > 0 ? (
            <label className="inline-row" data-testid="slit-keep-offcut-row">
              <span className="inline-row__label">
                Giữ cuộn dư ({offcutWidth}mm)
              </span>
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
            onClick={close}
            disabled={submitting}
          >
            {labelFor("action", "cancel")}
          </button>
          <button
            type="submit"
            className="button button--primary"
            data-testid="slit-submit-btn"
            disabled={submitting || !source}
          >
            {labelFor("action", "slit_film")}
          </button>
        </div>
      </form>
    </Drawer>
  );
}
