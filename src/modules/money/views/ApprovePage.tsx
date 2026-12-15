import { useState } from "react";
import { useLoaderData, useRevalidator } from "react-router";

import { readScreenMe, ScreenRefusal } from "../../access/public.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  formatDong,
  pillClassName,
  readJson,
  SmartDate,
  tryReadJson,
} from "../../platform/public.ts";
import type { PendingPaymentVoucher } from "../public.ts";
import {
  accountLabel,
  categoryLabel,
  ledgerSubject,
  moneyErrorLabel,
  stateLabel,
  unitLabel,
} from "./labels.ts";

export type ApproveLoaderData =
  { allowed: false } | { allowed: true; vouchers: PendingPaymentVoucher[] };

export async function approveLoader(): Promise<ApproveLoaderData> {
  const me = await readScreenMe("money");
  if (me === null || me.employee.role !== "director") return { allowed: false };
  const response = await apiFetch("/api/money/approval-queue");
  if (!response.ok) return { allowed: false };
  const body = await readJson<{ vouchers: PendingPaymentVoucher[] }>(response);
  return { allowed: true, vouchers: body.vouchers };
}

export default function ApprovePage() {
  const data = useLoaderData<typeof approveLoader>();
  const revalidator = useRevalidator();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  if (!data.allowed) return <ScreenRefusal screen="money" />;

  const selected =
    data.vouchers.find((voucher) => voucher.id === selectedId) ?? null;
  const total = data.vouchers.reduce((sum, voucher) => sum + voucher.amount, 0);

  function openVoucher(voucherId: string): void {
    setSelectedId(voucherId);
    setError("");
    setRejecting(false);
    setReason("");
  }

  function closeDetail(): void {
    setSelectedId(null);
    setError("");
    setRejecting(false);
    setReason("");
  }

  async function approve(voucher: PendingPaymentVoucher): Promise<void> {
    setPending(true);
    setError("");
    const response = await apiFetch(
      `/api/money/vouchers/${voucher.id}/approve`,
      {
        method: "POST",
        json: {},
      },
    );
    if (!response.ok) {
      const body = await tryReadJson<{ error?: string }>(response);
      setError(moneyErrorLabel(body?.error ?? ""));
      setPending(false);
      return;
    }
    setPending(false);
    closeDetail();
    revalidator.revalidate();
  }

  async function reject(voucher: PendingPaymentVoucher): Promise<void> {
    if (reason.trim() === "") return;
    setPending(true);
    setError("");
    const response = await apiFetch(
      `/api/money/vouchers/${voucher.id}/cancel`,
      {
        method: "POST",
        json: { reason: reason.trim() },
      },
    );
    if (!response.ok) {
      const body = await tryReadJson<{ error?: string }>(response);
      setError(moneyErrorLabel(body?.error ?? ""));
      setPending(false);
      return;
    }
    setPending(false);
    closeDetail();
    revalidator.revalidate();
  }

  return (
    <div
      className="page mobile-page mobile-approve-page"
      data-testid="mobile-approve-page"
    >
      <h1 className="page__title" data-testid="mobile-approve-title">
        {labelFor("mobile", "approve_expense")}
      </h1>

      {selected === null ? (
        <>
          <div className="mobile-approve-summary" data-testid="approve-summary">
            <span>
              {`${data.vouchers.length} ${labelFor("mobile", "pending_expense")}`}
            </span>
            <span className="num-tabular">{formatDong(total)}</span>
          </div>
          {data.vouchers.length === 0 ? (
            <p className="mobile-approve-empty" data-testid="approve-empty">
              {labelFor("mobile", "empty_approvals")}
            </p>
          ) : (
            <ul className="mobile-approve-list">
              {data.vouchers.map((voucher) => {
                const subject = ledgerSubject(voucher);
                const note = voucher.note?.trim() ?? "";
                const showNote =
                  note !== "" &&
                  note.toLocaleLowerCase("vi") !==
                    subject.trim().toLocaleLowerCase("vi");
                return (
                  <li key={voucher.id}>
                    <button
                      type="button"
                      className="mobile-approve-card"
                      data-testid={`approve-card-${voucher.id}`}
                      onClick={() => openVoucher(voucher.id)}
                    >
                      <span className="mobile-approve-card__head">
                        <span className="mobile-approve-card__code">
                          {voucher.code}
                        </span>
                        <span className="mobile-approve-card__date">
                          <SmartDate at={voucher.createdAt} />
                        </span>
                      </span>
                      <span className="mobile-approve-card__amount num-tabular">
                        {formatDong(voucher.amount)}
                      </span>
                      <span className="mobile-approve-card__subject">
                        {subject || "—"}
                      </span>
                      <span className="mobile-approve-card__meta">
                        {`${categoryLabel(voucher.category, voucher.kind)} · ${accountLabel(voucher.account)}`}
                      </span>
                      {showNote ? (
                        <span className="mobile-approve-card__note">
                          {voucher.note}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <div className="mobile-approve-detail" data-testid="approve-detail">
          <div className="mobile-approve-detail__head">
            <button
              type="button"
              className="button button--ghost"
              data-testid="approve-back"
              onClick={closeDetail}
            >
              {labelFor("mobile", "back")}
            </button>
            <span className={pillClassName(selected.state)}>
              {stateLabel(selected.state)}
            </span>
          </div>
          <div className="mobile-approve-detail__code">{selected.code}</div>
          <dl className="money-spec-grid">
            <div className="money-spec-item">
              <dt>{labelFor("field", "amount")}</dt>
              <dd className="num-tabular mobile-approve-detail__amount">
                {formatDong(selected.amount)}
              </dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "recipient")}</dt>
              <dd>{ledgerSubject(selected) || "—"}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "cash_category")}</dt>
              <dd>{categoryLabel(selected.category, selected.kind)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "account")}</dt>
              <dd>{accountLabel(selected.account)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "date")}</dt>
              <dd className="num-tabular">
                <SmartDate at={selected.createdAt} />
              </dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("accounting_unit", "unit")}</dt>
              <dd>{unitLabel(selected.unit)}</dd>
            </div>
            <div className="money-spec-item">
              <dt>{labelFor("field", "general_note")}</dt>
              <dd className="money-spec-item__note">{selected.note ?? "—"}</dd>
            </div>
            {selected.creatorName ? (
              <div className="money-spec-item">
                <dt>{labelFor("field", "creator")}</dt>
                <dd>{selected.creatorName}</dd>
              </div>
            ) : null}
          </dl>
          {error === "" ? null : (
            <p
              className="strip strip--danger"
              role="alert"
              data-testid="approve-error"
            >
              {error}
            </p>
          )}
          {rejecting ? (
            <div className="mobile-approve-reject">
              <label className="mobile-approve-reject__label">
                <span>{labelFor("field", "rejection_reason")}</span>
                <textarea
                  className="mobile-approve-reject__input"
                  data-testid="approve-reject-reason"
                  rows={3}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <div className="mobile-approve-actions">
                <button
                  type="button"
                  className="button button--secondary"
                  data-testid="approve-reject-cancel"
                  disabled={pending}
                  onClick={() => {
                    setRejecting(false);
                    setReason("");
                  }}
                >
                  {labelFor("action", "cancel")}
                </button>
                <button
                  type="button"
                  className="button button--danger"
                  data-testid="approve-reject-confirm"
                  disabled={pending || reason.trim() === ""}
                  onClick={() => void reject(selected)}
                >
                  {labelFor("mobile", "confirm_reject")}
                </button>
              </div>
            </div>
          ) : (
            <div className="mobile-approve-actions">
              <button
                type="button"
                className="button button--danger"
                data-testid="approve-reject-open"
                disabled={pending}
                onClick={() => {
                  setRejecting(true);
                  setError("");
                }}
              >
                {labelFor("mobile", "reject_action")}
              </button>
              <button
                type="button"
                className="button button--primary"
                data-testid="approve-confirm"
                disabled={pending}
                onClick={() => void approve(selected)}
              >
                {labelFor("mobile", "approve_expense")}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
