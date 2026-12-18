import { Fragment, useState } from "react";
import { labelFor } from "../../../labels/index.ts";
import { hasBrandInName } from "../../catalog/public.ts";
import {
  Drawer,
  formatGroupedInput,
  InlineField,
  parseGroupedInput,
  PdfPreviewModal,
  useIsMobile,
  usePdfPreview,
} from "../../platform/public.ts";
import { formatMoney, formatNumber, printJobTone } from "./format.ts";
import { printJobPdfSpec } from "./purchase-pdf-model.ts";
import type { PrintJobView } from "./types.ts";

export function SilkJobViewDrawer({
  isOpen,
  job,
  onClose,
  onSendJob,
  onReturnJob,
  onCancelJob,
}: {
  isOpen: boolean;
  job: PrintJobView | null;
  onClose: () => void;
  onSendJob: (jobId: string) => Promise<void>;
  onReturnJob: (
    jobId: string,
    lines: Array<{
      lineId: string;
      returned?: number;
      damaged?: number;
      unitPrice?: number | null;
    }>,
  ) => Promise<void>;
  onCancelJob: (jobId: string) => Promise<void>;
}) {
  const [returning, setReturning] = useState(false);
  const [returnedQtys, setReturnedQtys] = useState<Record<string, string>>({});
  const [damagedQtys, setDamagedQtys] = useState<Record<string, string>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const pdfPreview = usePdfPreview();
  const isMobile = useIsMobile();

  if (!isOpen || !job) {
    return (
      <PdfPreviewModal
        state={pdfPreview.state}
        onClose={pdfPreview.close}
        onDownload={pdfPreview.download}
        onPrint={pdfPreview.print}
      />
    );
  }

  const handleStartReturn = () => {
    const ret: Record<string, string> = {};
    const dmg: Record<string, string> = {};
    const prc: Record<string, string> = {};
    for (const line of job.lines) {
      ret[line.id] = String(line.outstanding);
      dmg[line.id] = "0";
      if (line.unitPrice !== null) prc[line.id] = String(line.unitPrice);
    }
    setReturnedQtys(ret);
    setDamagedQtys(dmg);
    setPrices(prc);
    setReturning(true);
  };

  const handleConfirmReturn = async () => {
    try {
      setPending(true);
      setErrorMsg("");

      const lines = job.lines.map((line) => {
        const ret = Number(
          parseGroupedInput(returnedQtys[line.id] ?? "0", true),
        );
        const dmg = Number(
          parseGroupedInput(damagedQtys[line.id] ?? "0", true),
        );
        const prcStr = prices[line.id];
        const prc = prcStr ? Number(parseGroupedInput(prcStr, true)) : null;
        return {
          lineId: line.id,
          returned: ret,
          damaged: dmg,
          unitPrice: prc,
        };
      });

      await onReturnJob(job.id, lines);
      setReturning(false);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setPending(false);
    }
  };

  const handleSend = async () => {
    try {
      setPending(true);
      setErrorMsg("");
      await onSendJob(job.id);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setPending(false);
    }
  };

  const handleCancel = async () => {
    try {
      setPending(true);
      setErrorMsg("");
      await onCancelJob(job.id);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : labelFor("refusal", "unknown_error"),
      );
    } finally {
      setPending(false);
    }
  };

  return (
    <Fragment>
      <Drawer
        isOpen={isOpen}
        title={job.supplier.name}
        status={
          <span
            className={`pill pill--${printJobTone(job.state)}`}
            data-testid="silk-job-view-status"
          >
            {labelFor("print_job_state", job.state)}
          </span>
        }
        onPrint={
          isMobile
            ? undefined
            : () => {
                void pdfPreview.open(printJobPdfSpec(job));
              }
        }
        onClose={onClose}
      >
        <div className="purchase-drawer-body">
          <div className="table-scroll">
            <table className="purchase-drawer-lines-table">
              <thead>
                <tr>
                  <th scope="col">{labelFor("entity", "product")}</th>
                  <th scope="col" className="num">
                    {labelFor("print_job_state", "sent")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("receipt_state", "receipt_done")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("return_reason", "print_error")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("field", "unit_price")}
                  </th>
                  <th scope="col" className="num">
                    {labelFor("money", "line_amount")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {job.lines.map((line) => (
                  <tr key={line.id}>
                    <td>
                      {line.brand && !hasBrandInName(line.name, line.brand)
                        ? `${line.name} · ${line.brand}`
                        : line.name}
                    </td>
                    <td className="num">{formatNumber(line.sent)}</td>
                    <td className="num">{formatNumber(line.returned)}</td>
                    <td className="num">{formatNumber(line.damaged)}</td>
                    <td className="num">
                      {line.unitPrice !== null
                        ? formatMoney(line.unitPrice)
                        : "—"}
                    </td>
                    <td className="num">{formatMoney(line.lineAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="order-pay-sheet">
            <div />
            <div className="order-pay">
              <span className="order-pay__label order-pay__total">
                {labelFor("money", "goods_amount")}
              </span>
              <span className="num order-pay__total">
                {formatMoney(job.amount)}
              </span>

              <span className="order-pay__label">
                {labelFor("money", "paid_amount")}
              </span>
              <span className="num">{formatMoney(job.paid)}</span>

              <div className="order-pay__rule" />

              <span className="order-pay__label order-pay__total--payable">
                {labelFor("money", "payable")}
              </span>
              <span className="num order-pay__total--payable">
                {formatMoney(job.payable)}
              </span>
            </div>
          </div>

          {returning && !isMobile ? (
            <div className="purchase-inline-form">
              <div className="table-scroll">
                <table className="purchase-drawer-lines-table">
                  <thead>
                    <tr>
                      <th scope="col">{labelFor("entity", "product")}</th>
                      <th scope="col" className="num">
                        {labelFor("field", "returned_qty")}
                      </th>
                      <th scope="col" className="num">
                        {labelFor("return_reason", "damaged")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {job.lines.map((line) => (
                      <tr key={line.id}>
                        <td>
                          {line.brand && !hasBrandInName(line.name, line.brand)
                            ? `${line.name} · ${line.brand}`
                            : line.name}
                        </td>
                        <td className="num purchase-cell--input-sm">
                          <InlineField size="sm">
                            <input
                              type="text"
                              className="inline-field__input num"
                              inputMode="decimal"
                              value={formatGroupedInput(
                                returnedQtys[line.id] ?? "",
                                true,
                              )}
                              onChange={(e) =>
                                setReturnedQtys((prev) => ({
                                  ...prev,
                                  [line.id]: parseGroupedInput(
                                    e.target.value,
                                    true,
                                  ),
                                }))
                              }
                              data-testid={`silk-return-input-${line.id}`}
                            />
                          </InlineField>
                        </td>
                        <td className="num purchase-cell--input-sm">
                          <InlineField size="sm">
                            <input
                              type="text"
                              className="inline-field__input num"
                              inputMode="decimal"
                              value={formatGroupedInput(
                                damagedQtys[line.id] ?? "",
                                true,
                              )}
                              onChange={(e) =>
                                setDamagedQtys((prev) => ({
                                  ...prev,
                                  [line.id]: parseGroupedInput(
                                    e.target.value,
                                    true,
                                  ),
                                }))
                              }
                              data-testid={`silk-damaged-input-${line.id}`}
                            />
                          </InlineField>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="purchase-btn-group">
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="silk-return-confirm-btn"
                  onClick={handleConfirmReturn}
                  disabled={pending}
                >
                  Xác nhận nhận hàng
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => setReturning(false)}
                  disabled={pending}
                >
                  {labelFor("action", "cancel")}
                </button>
              </div>
            </div>
          ) : null}

          {errorMsg ? (
            <div className="strip strip--danger" role="alert">
              {errorMsg}
            </div>
          ) : null}
        </div>

        {!isMobile &&
        !returning &&
        (job.actions.send || job.actions.return || job.actions.cancel) ? (
          <div className="drawer-footer">
            {job.actions.cancel ? (
              <button
                type="button"
                className="button button--danger"
                data-testid="silk-cancel-btn"
                onClick={handleCancel}
                disabled={pending}
              >
                {labelFor("action", "cancel_voucher")}
              </button>
            ) : null}

            <div className="drawer-footer__actions">
              {job.actions.send ? (
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="silk-send-btn"
                  onClick={handleSend}
                  disabled={pending}
                >
                  Gửi in
                </button>
              ) : null}

              {job.actions.return ? (
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="silk-return-btn"
                  onClick={handleStartReturn}
                  disabled={pending}
                >
                  Ghi nhận trả hàng
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </Drawer>
      <PdfPreviewModal
        state={pdfPreview.state}
        onClose={pdfPreview.close}
        onDownload={pdfPreview.download}
        onPrint={pdfPreview.print}
      />
    </Fragment>
  );
}
