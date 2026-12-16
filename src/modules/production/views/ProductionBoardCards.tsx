import { labelFor } from "../../../labels/index.ts";
import { formatQuantity } from "./format.ts";
import type { BoardCard, BoardColumn, ProductionRights } from "./types.ts";

function mobileStageUnit(column: BoardColumn): string {
  if (column.column === "laminate") return labelFor("unit", "meter");
  if (column.column === "cut" || column.column === "accessories")
    return labelFor("product_group_unit", "laminated_pouch");
  return "";
}

function floorNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 6,
  }).format(value);
}

function floorQuantity(value: number, column: BoardColumn): string {
  const unit = mobileStageUnit(column);
  const number = floorNumber(value);
  return unit === "" ? number : `${number} ${unit}`;
}

function floorProgress(
  output: number,
  target: number,
  column: BoardColumn,
): string {
  const unit = mobileStageUnit(column);
  const base = `${floorNumber(output)} / ${floorNumber(target)}`;
  return unit === "" ? base : `${base} ${unit}`;
}

function progressOf(card: BoardCard): number | null {
  if (card.targetQuantity === null || card.targetQuantity <= 0) return null;
  return Math.min(
    100,
    Math.round((card.outputQuantity / card.targetQuantity) * 100),
  );
}

export function MobileFloorCard({
  card,
  column,
  rights,
  onClaim,
  onReport,
  onPause,
}: {
  card: BoardCard;
  column: BoardColumn;
  rights: ProductionRights;
  onClaim: (orderId: string) => void;
  onReport: (card: BoardCard) => void;
  onPause: (orderId: string) => void;
}) {
  const progress = progressOf(card);
  const isComplete = progress !== null && progress >= 100;
  const statusLabel = card.paused
    ? labelFor("job_card_state", "paused")
    : card.active
      ? labelFor("job_card_state", "running")
      : labelFor("job_card_state", "open");
  const statusTone = card.paused
    ? "pill--warning"
    : card.active
      ? "pill--success"
      : "pill--muted";
  return (
    <article
      className={
        card.paused || card.priority
          ? "production-mobile-card is-flagged"
          : "production-mobile-card"
      }
      data-testid={`production-card-${card.id}`}
    >
      <div className="production-mobile-card__head">
        <span className="production-mobile-card__code">{card.orderCode}</span>
        <span className="production-mobile-card__pills">
          {card.priority ? (
            <span className="production-card__flag is-priority">
              {labelFor("production_badge", "priority")}
            </span>
          ) : null}
          <span className={`pill ${statusTone}`}>{statusLabel}</span>
        </span>
      </div>
      <div className="production-mobile-card__name">{card.productName}</div>
      <div className="production-mobile-card__customer">
        {card.customerName ?? labelFor("production_filter", "stock")}
      </div>
      <div className="production-mobile-card__meter">
        <span
          className={`production-card__output${isComplete ? " is-complete" : ""}`}
          data-testid={`production-card-output-${card.id}`}
        >
          {card.targetQuantity === null
            ? floorQuantity(card.outputQuantity, column)
            : floorProgress(card.outputQuantity, card.targetQuantity, column)}
        </span>
        {progress === null ? null : (
          <span className="production-card__bar">
            <span
              className={`production-card__fill${isComplete ? " is-complete" : ""}`}
              style={{ width: `${progress}%` }}
            />
          </span>
        )}
      </div>
      {card.paused && card.pauseReason !== null ? (
        <div
          className="production-mobile-card__reason"
          data-testid={`production-card-pause-reason-${card.id}`}
        >
          {card.pauseReason}
        </div>
      ) : null}
      <div className="production-mobile-card__actions">
        {card.awaitingSettlement ? (
          <button
            type="button"
            className="button button--secondary"
            data-testid={`production-card-locked-${card.id}`}
            disabled
          >
            {labelFor("production_badge", "awaiting_settlement")}
          </button>
        ) : card.active ? (
          <>
            {rights.report ? (
              <button
                type="button"
                className="button button--primary"
                data-testid={`production-card-report-${card.id}`}
                onClick={() => onReport(card)}
              >
                {labelFor("mobile", "report_output")}
              </button>
            ) : null}
            {rights.pause ? (
              <button
                type="button"
                className="button button--secondary"
                data-testid={`production-card-pause-${card.id}`}
                onClick={() => onPause(card.id)}
              >
                {labelFor("job_card_state", "paused")}
              </button>
            ) : null}
          </>
        ) : rights.claim ? (
          <button
            type="button"
            className="button button--primary"
            data-testid={`production-card-claim-${card.id}`}
            onClick={() => onClaim(card.id)}
          >
            {card.paused
              ? labelFor("action", "continue_stage")
              : labelFor("mobile", "claim_job")}
          </button>
        ) : null}
      </div>
    </article>
  );
}

export function BoardCardButton({
  card,
  rights,
  onOpen,
  onApprove,
  onClaim,
  onReport,
  onPause,
}: {
  card: BoardCard;
  rights: { claim: boolean; report: boolean; pause: boolean; create: boolean };
  onOpen: (orderId: string) => void;
  onApprove: (orderId: string) => void;
  onClaim: (orderId: string) => void;
  onReport: (card: BoardCard) => void;
  onPause: (orderId: string) => void;
}) {
  const progress = progressOf(card);
  const isComplete = progress !== null && progress >= 100;
  const tone = [
    card.active ? "is-active" : "",
    !card.active && (card.paused || card.priority) ? "is-flagged" : "",
    card.paused ? "is-paused" : "",
    !card.paused && card.priority ? "is-priority" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article
      className={tone ? `production-card ${tone}` : "production-card"}
      data-testid={`production-card-${card.id}`}
      onClick={() => onOpen(card.id)}
      title={
        card.paused && card.pauseReason !== null ? card.pauseReason : undefined
      }
    >
      <div className="production-card__row">
        <span className="production-card__code-wrap">
          {card.active ? (
            <span className="production-card__dot" aria-hidden="true" />
          ) : null}
          <span
            className="production-card__code"
            data-testid={`production-card-code-${card.id}`}
          >
            {card.orderCode}
          </span>
          {card.paused ? (
            <span className="production-card__flag is-paused">
              {labelFor("job_card_state", "paused")}
            </span>
          ) : card.priority ? (
            <span className="production-card__flag is-priority">
              {labelFor("production_badge", "priority")}
            </span>
          ) : null}
        </span>
        <span className="production-card__meta">
          {card.customerName ?? labelFor("production_filter", "stock")}
        </span>
      </div>
      <div className="production-card__name">{card.productName}</div>
      <div
        className="production-card__row"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="production-card__meter">
          <span
            className={`production-card__output${isComplete ? " is-complete" : ""}`}
            data-testid={`production-card-output-${card.id}`}
          >
            {card.column === "draft"
              ? formatQuantity(card.quantity, card.unit)
              : card.targetQuantity === null
                ? formatQuantity(card.outputQuantity, card.unit)
                : `${formatQuantity(card.outputQuantity, card.unit)} / ${formatQuantity(card.targetQuantity, card.unit)}`}
          </span>
          {progress === null ? null : (
            <span className="production-card__bar">
              <span
                className={`production-card__fill${isComplete ? " is-complete" : ""}`}
                style={{ width: `${progress}%` }}
              />
            </span>
          )}
        </div>
        <div className="production-card__actions">
          {card.column === "draft" ? (
            rights.create ? (
              <button
                type="button"
                className="button button--primary"
                data-testid={`production-card-approve-${card.id}`}
                onClick={() => onApprove(card.id)}
              >
                {labelFor("action", "issue_work_order")}
              </button>
            ) : null
          ) : card.active ? (
            <>
              {rights.report ? (
                <button
                  type="button"
                  className="button button--primary"
                  data-testid={`production-card-report-${card.id}`}
                  onClick={() => onReport(card)}
                >
                  {labelFor("action", "report_stage_output")}
                </button>
              ) : null}
              {rights.pause ? (
                <button
                  type="button"
                  className="button button--secondary"
                  data-testid={`production-card-pause-${card.id}`}
                  onClick={() => onPause(card.id)}
                >
                  {labelFor("action", "pause_stage")}
                </button>
              ) : null}
            </>
          ) : card.awaitingSettlement ? (
            <button
              type="button"
              className="button button--secondary"
              data-testid={`production-card-locked-${card.id}`}
              disabled
              title={labelFor("production_badge", "awaiting_settlement")}
            >
              {labelFor("action", "claim_locked")}
            </button>
          ) : rights.claim ? (
            <button
              type="button"
              className="button button--primary"
              data-testid={`production-card-claim-${card.id}`}
              onClick={() => onClaim(card.id)}
            >
              {card.paused
                ? labelFor("action", "continue_stage")
                : labelFor("action", "claim_stage")}
            </button>
          ) : rights.report ? (
            <button
              type="button"
              className="button button--primary"
              data-testid={`production-card-report-${card.id}`}
              onClick={() => onReport(card)}
            >
              {labelFor("action", "report_stage_output")}
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
