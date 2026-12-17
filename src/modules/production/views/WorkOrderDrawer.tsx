import { useState } from "react";
import { labelFor } from "../../../labels/index.ts";
import {
  changeFieldLabel,
  changeValueText,
  Drawer,
  formatGroupedInput,
  InlineField,
  parseGroupedInput,
  SmartDate,
  type PillTone,
} from "../../platform/public.ts";
import {
  prepGate,
  type PrepEntry,
  type PrepTrack,
} from "../model/material-prep.ts";
import { MaterialPrepSheet } from "./MaterialPrepSheet.tsx";
import { errorText, formatQuantity } from "./format.ts";
import type {
  MaterialOption,
  ProductionRights,
  WorkOrderHistoryView,
  WorkOrderView,
} from "./types.ts";

function stateTone(state: WorkOrderView["state"]): PillTone {
  if (state === "done") return "success";
  if (state === "cancel") return "danger";
  if (state === "in_progress") return "info";
  return "muted";
}

function historyLabel(field: string): string {
  return changeFieldLabel(field, "work_order");
}

function historyValue(entry: WorkOrderHistoryView): string {
  if (entry.reason !== null && entry.reason !== "") return entry.reason;
  return changeValueText(entry.field, entry.after, "work_order");
}

export function WorkOrderDrawer({
  order,
  materials,
  rights,
  onClose,
  onApprove,
  onSaveMaterials,
  onSaveMaterialPrep,
  onSlit,
  slitCode,
  onSaveLaminateTarget,
  onCorrectOutput,
  onIssue,
  onSetPriority,
  onPause,
  onResume,
  onCloseOrder,
  onCancelOrder,
  onRework,
  error,
  pending,
}: {
  order: WorkOrderView;
  materials: MaterialOption[];
  rights: ProductionRights;
  onClose: () => void;
  onApprove: () => void;
  onSlit?: (() => void) | undefined;
  slitCode?: string | undefined;
  onSaveMaterialPrep: (track: PrepTrack, entry: PrepEntry) => void;
  onSaveMaterials: (lines: { materialId: string; quantity: number }[]) => void;
  onSaveLaminateTarget: (target: number | null) => void;
  onCorrectOutput: (stage: string, quantity: number) => void;
  onIssue: (payload: {
    materialId: string;
    quantity: number;
    note?: string;
  }) => void;
  onSetPriority: (priority: boolean) => void;
  onPause: (reason: string) => void;
  onResume: () => void;
  onCloseOrder: () => void;
  onCancelOrder: () => void;
  onRework: () => void;
  error: string;
  pending: boolean;
}) {
  const orderCode = order.code;
  const [laminateTarget, setLaminateTarget] = useState(
    order.laminateTarget === null ? "" : String(order.laminateTarget),
  );
  const canCorrect =
    rights.correct &&
    order.state !== "cancel" &&
    !order.paused &&
    order.stages.length > 0;
  const [correctStage, setCorrectStage] = useState(
    order.stages[0]?.stage ?? "",
  );
  const [correctQty, setCorrectQty] = useState("");
  const [issueMaterialId, setIssueMaterialId] = useState("");
  const [issueQty, setIssueQty] = useState("");
  const [materialQtys, setMaterialQtys] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      order.materials.map((line) => [
        line.materialId,
        String(line.plannedQuantity),
      ]),
    ),
  );
  const running = order.state === "ready" || order.state === "in_progress";
  const prepBlock = running
    ? prepGate(order.materialPrep, order.currentStage, order.stages)
    : null;
  const showCancel = order.canCancel && rights.cancel;
  const showApprove = order.canApprove && rights.create;
  const showClose = order.canClose && rights.create;
  const showRework =
    order.state === "done" && order.salesOrderLineId !== null && rights.create;
  const hasFooterAction = showCancel || showApprove || showClose || showRework;

  return (
    <Drawer
      isOpen
      title={order.productName}
      status={
        <span
          className={`pill pill--${stateTone(order.state)}`}
          data-testid="production-view-pill"
        >
          {labelFor("work_order_state", order.state)}
        </span>
      }
      onClose={onClose}
    >
      <div className="drawer-view">
        <div className="drawer-view__body">
          <div className="production-group">
            <dl className="property-list">
              <div className="property-item">
                <dt>{labelFor("entity", "work_order")}</dt>
                <dd data-testid="production-view-code">{orderCode}</dd>
              </div>
              <div className="property-item">
                <dt>{labelFor("entity", "product")}</dt>
                <dd data-testid="production-view-product">
                  {order.productName}
                </dd>
              </div>
              <div className="property-item">
                <dt>{labelFor("entity", "sales_order")}</dt>
                <dd>
                  {order.salesOrderCode === null
                    ? labelFor("work_order_origin", "stock")
                    : `${order.salesOrderCode} · ${order.customerName ?? ""}`}
                </dd>
              </div>
              <div className="property-item">
                <dt>{labelFor("field", "quantity")}</dt>
                <dd>{formatQuantity(order.quantity, order.unit)}</dd>
              </div>
              <div className="property-item">
                <dt>{labelFor("field", "produced_quantity")}</dt>
                <dd data-testid="production-view-produced">
                  {formatQuantity(order.producedQuantity, order.unit)}
                </dd>
              </div>
              <div className="property-item">
                <dt>{labelFor("field", "created_date")}</dt>
                <dd>
                  <SmartDate at={order.createdAt} />
                </dd>
              </div>
              {order.note === null ? null : (
                <div className="property-item">
                  <dt>{labelFor("field", "work_order_note")}</dt>
                  <dd>{order.note}</dd>
                </div>
              )}
            </dl>
            {order.awaitingSettlement ? (
              <p
                className="pill pill--warning"
                data-testid="production-settlement-notice"
              >
                {labelFor("production_badge", "awaiting_settlement")}
              </p>
            ) : null}
            {order.paused ? (
              <p
                className="pill pill--danger"
                data-testid="production-paused-notice"
              >
                {labelFor("job_card_state", "paused")}
                {order.pauseReason === null ? null : ` · ${order.pauseReason}`}
              </p>
            ) : null}
          </div>

          {prepBlock ? (
            <p role="status" data-testid="production-prep-block">
              {errorText(prepBlock)}
            </p>
          ) : null}
          {order.materialPrep ? (
            <MaterialPrepSheet
              key={order.id}
              prep={order.materialPrep}
              cuttingReady={
                prepGate(order.materialPrep, "cut", order.stages) === null
              }
              canEdit={rights.create && order.state !== "cancel"}
              pending={pending}
              onSave={onSaveMaterialPrep}
              onSlit={onSlit}
              slitCode={slitCode}
            />
          ) : null}
          <div className="production-group">
            <div className="table-scroll">
              <table
                className="production-table"
                data-testid="production-stages"
              >
                <thead>
                  <tr>
                    <th scope="col">{labelFor("entity", "job_card")}</th>
                    <th scope="col" className="num">
                      {labelFor("field", "stage_total")}
                    </th>
                    <th scope="col" className="num">
                      {labelFor("field", "quantity")}
                    </th>
                    <th scope="col" className="center">
                      {labelFor("field", "status")}
                    </th>
                    <th scope="col" className="num">
                      {labelFor("field", "scrap_kg")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {order.stages.map((stage) => (
                    <tr
                      key={stage.id}
                      data-testid={`production-stage-${stage.stage}`}
                    >
                      <td>{labelFor("work_step", stage.stage)}</td>
                      <td className="num">
                        {formatQuantity(stage.outputQuantity, order.unit)}
                      </td>
                      <td className="num">
                        {stage.targetQuantity === null
                          ? "—"
                          : formatQuantity(stage.targetQuantity, order.unit)}
                      </td>
                      <td className="center">
                        <span
                          className={`pill ${stage.done ? "pill--success" : stage.claimed ? "pill--info" : "pill--muted"}`}
                        >
                          {stage.done
                            ? labelFor("job_card_state", "finished")
                            : stage.claimed
                              ? labelFor("job_card_state", "running")
                              : labelFor("job_card_state", "open")}
                        </span>
                      </td>
                      <td
                        className="num"
                        data-testid={`production-stage-scrap-${stage.stage}`}
                      >
                        {stage.scrapQuantity === null
                          ? "—"
                          : formatQuantity(stage.scrapQuantity, "kg")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canCorrect ? (
              <form
                className="production-form"
                data-testid="production-correct-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  onCorrectOutput(
                    correctStage,
                    Number(parseGroupedInput(correctQty, true)),
                  );
                }}
              >
                <InlineField>
                  <select
                    className="inline-field__select"
                    name="stage"
                    data-testid="production-correct-stage"
                    aria-label={labelFor("entity", "job_card")}
                    value={correctStage}
                    onChange={(event) => setCorrectStage(event.target.value)}
                  >
                    {order.stages.map((stage) => (
                      <option key={stage.id} value={stage.stage}>
                        {labelFor("work_step", stage.stage)}
                      </option>
                    ))}
                  </select>
                </InlineField>
                <InlineField>
                  <input
                    className="inline-field__input num"
                    name="quantity"
                    data-testid="production-correct-output"
                    aria-label={labelFor("field", "stage_total")}
                    placeholder={labelFor("field", "stage_total")}
                    inputMode="decimal"
                    value={formatGroupedInput(correctQty, true)}
                    onChange={(event) =>
                      setCorrectQty(parseGroupedInput(event.target.value, true))
                    }
                  />
                </InlineField>
                <button
                  type="submit"
                  className="button button--secondary"
                  data-testid="production-correct-submit"
                >
                  {labelFor("action", "correct_step")}
                </button>
              </form>
            ) : null}
            {order.hasLaminate ? (
              <form
                className="production-form"
                data-testid="production-laminate-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const text = parseGroupedInput(laminateTarget, true).trim();
                  onSaveLaminateTarget(text === "" ? null : Number(text));
                }}
              >
                <InlineField prefix={labelFor("field", "laminate_target")}>
                  <input
                    className="inline-field__input num"
                    data-testid="production-laminate-target"
                    aria-label={labelFor("field", "laminate_target")}
                    inputMode="decimal"
                    value={formatGroupedInput(laminateTarget, true)}
                    disabled={!order.canApprove}
                    onChange={(event) =>
                      setLaminateTarget(
                        parseGroupedInput(event.target.value, true),
                      )
                    }
                  />
                </InlineField>
                {order.canApprove ? (
                  <button
                    type="submit"
                    className="button button--secondary"
                    data-testid="production-laminate-save"
                  >
                    {labelFor("action", "save")}
                  </button>
                ) : null}
              </form>
            ) : null}
          </div>

          {rights.priority || rights.pause ? (
            <div className="production-group">
              <div className="production-form">
                {rights.priority ? (
                  <button
                    type="button"
                    className="button button--secondary"
                    data-testid="production-priority"
                    disabled={pending}
                    onClick={() => onSetPriority(!order.priority)}
                  >
                    {order.priority
                      ? labelFor("action", "clear_priority")
                      : labelFor("action", "mark_priority")}
                  </button>
                ) : null}
                {rights.pause && running ? (
                  order.paused ? (
                    <button
                      type="button"
                      className="button button--secondary"
                      data-testid="production-resume"
                      disabled={pending}
                      onClick={onResume}
                    >
                      {labelFor("action", "resume_work_order")}
                    </button>
                  ) : (
                    <form
                      className="production-form"
                      data-testid="production-pause-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const data = new FormData(event.currentTarget);
                        onPause(String(data.get("reason") ?? ""));
                      }}
                    >
                      <InlineField>
                        <input
                          className="inline-field__input"
                          name="reason"
                          data-testid="production-pause-reason"
                          aria-label={labelFor("field", "pause_reason")}
                          placeholder={labelFor("field", "pause_reason")}
                        />
                      </InlineField>
                      <button
                        type="submit"
                        className="button button--secondary"
                        data-testid="production-pause-submit"
                      >
                        {labelFor("action", "pause_work_order")}
                      </button>
                    </form>
                  )
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="production-group">
            <div className="table-scroll">
              <table
                className="production-table"
                data-testid="production-materials"
              >
                <thead>
                  <tr>
                    <th scope="col">{labelFor("field", "material_name")}</th>
                    <th scope="col" className="num">
                      {labelFor("field", "planned_quantity")}
                    </th>
                    <th scope="col" className="num">
                      {labelFor("field", "issued_quantity")}
                    </th>
                    <th scope="col" className="num">
                      {labelFor("field", "returned_quantity")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {order.materials.map((line) => (
                    <tr
                      key={line.id}
                      data-testid={`production-material-${line.materialId}`}
                    >
                      <td>{line.name}</td>
                      <td className="num">
                        {order.canApprove ? (
                          <InlineField size="sm">
                            <input
                              className="inline-field__input num"
                              data-testid={`production-material-qty-${line.materialId}`}
                              aria-label={labelFor("field", "planned_quantity")}
                              placeholder={labelFor(
                                "field",
                                "planned_quantity",
                              )}
                              value={formatGroupedInput(
                                materialQtys[line.materialId] ?? "",
                                true,
                              )}
                              onChange={(event) =>
                                setMaterialQtys((current) => ({
                                  ...current,
                                  [line.materialId]: parseGroupedInput(
                                    event.target.value,
                                    true,
                                  ),
                                }))
                              }
                              inputMode="decimal"
                            />
                          </InlineField>
                        ) : (
                          <>{formatQuantity(line.plannedQuantity, line.unit)}</>
                        )}
                      </td>
                      <td className="num">
                        {formatQuantity(line.issuedQuantity, line.unit)}
                      </td>
                      <td className="num">
                        {formatQuantity(line.returnedQuantity, line.unit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {order.canApprove && rights.create ? (
              <form
                id="production-material-form"
                data-testid="production-material-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  onSaveMaterials(
                    order.materials.map((line) => ({
                      materialId: line.materialId,
                      quantity: Number(
                        parseGroupedInput(
                          materialQtys[line.materialId] ?? "",
                          true,
                        ),
                      ),
                    })),
                  );
                }}
              >
                <button
                  type="submit"
                  className="button button--secondary"
                  data-testid="production-material-save"
                >
                  {labelFor("action", "save_materials")}
                </button>
              </form>
            ) : null}
          </div>

          {running && rights.create ? (
            <div className="production-group">
              <form
                className="production-form"
                data-testid="production-issue-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  onIssue({
                    materialId: issueMaterialId,
                    quantity: Number(parseGroupedInput(issueQty, true)),
                  });
                }}
              >
                <InlineField>
                  <select
                    className="inline-field__select"
                    name="materialId"
                    data-testid="production-issue-material"
                    aria-label={labelFor("entity", "material")}
                    value={issueMaterialId}
                    onChange={(event) => setIssueMaterialId(event.target.value)}
                  >
                    <option value="">
                      {labelFor("action", "pick_material")}
                    </option>
                    {materials.map((material) => (
                      <option key={material.id} value={material.id}>
                        {`${material.name} (${material.unit})`}
                      </option>
                    ))}
                  </select>
                </InlineField>
                <InlineField>
                  <input
                    className="inline-field__input num"
                    name="quantity"
                    data-testid="production-issue-qty"
                    aria-label={labelFor("field", "quantity")}
                    placeholder={labelFor("field", "quantity")}
                    inputMode="decimal"
                    value={formatGroupedInput(issueQty, true)}
                    onChange={(event) =>
                      setIssueQty(parseGroupedInput(event.target.value, true))
                    }
                  />
                </InlineField>
                <button
                  type="submit"
                  className="button button--secondary"
                  data-testid="production-issue-submit"
                >
                  {labelFor("action", "issue_material")}
                </button>
              </form>
            </div>
          ) : null}

          <div className="production-group">
            <div className="table-scroll">
              <table
                className="production-table"
                data-testid="production-issues"
              >
                <thead>
                  <tr>
                    <th scope="col">{labelFor("field", "date")}</th>
                    <th scope="col">{labelFor("field", "status")}</th>
                    <th scope="col">{labelFor("field", "material_name")}</th>
                    <th scope="col" className="num">
                      {labelFor("field", "quantity")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {order.issues.length === 0 ? (
                    <tr>
                      <td colSpan={4}>{labelFor("empty", "list")}</td>
                    </tr>
                  ) : (
                    order.issues.map((issue) => (
                      <tr key={issue.id}>
                        <td>
                          <SmartDate at={issue.createdAt} />
                        </td>
                        <td>
                          {labelFor(
                            "stock_move",
                            issue.kind === "issue" ? "issue" : "issue_return",
                          )}
                        </td>
                        <td>{issue.name}</td>
                        <td className="num">
                          {formatQuantity(issue.quantity, issue.unit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {order.history.length === 0 ? null : (
            <div className="production-group">
              <div className="table-scroll">
                <table
                  className="production-table"
                  data-testid="production-history"
                >
                  <thead>
                    <tr>
                      <th scope="col">{labelFor("field", "date")}</th>
                      <th scope="col">{labelFor("field", "status")}</th>
                      <th scope="col">
                        {labelFor("field", "work_order_note")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.history.map((entry, index) => (
                      <tr
                        key={`${entry.field}-${String(index)}`}
                        data-testid="production-history-row"
                      >
                        <td>
                          <SmartDate at={entry.at} />
                        </td>
                        <td>{historyLabel(entry.field)}</td>
                        <td>{historyValue(entry)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {error === "" ? null : (
            <p
              role="alert"
              className="production-alert"
              data-testid="production-alert"
            >
              {error}
            </p>
          )}
        </div>
        {hasFooterAction ? (
          <div className="drawer-footer">
            {showCancel ? (
              <button
                type="button"
                className="button button--secondary"
                data-testid="production-cancel"
                disabled={pending}
                onClick={onCancelOrder}
              >
                {labelFor("action", "cancel_work_order")}
              </button>
            ) : null}
            <div className="drawer-footer__actions">
              {showApprove ? (
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="production-approve"
                  disabled={pending}
                  onClick={onApprove}
                >
                  {labelFor("action", "approve_work_order")}
                </button>
              ) : null}
              {showClose ? (
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="production-close"
                  disabled={pending}
                  onClick={onCloseOrder}
                >
                  {labelFor("action", "close_work_order")}
                </button>
              ) : null}
              {showRework ? (
                <button
                  type="button"
                  className="button button--secondary"
                  data-testid="production-rework"
                  disabled={pending}
                  onClick={onRework}
                >
                  {labelFor("action", "rework")}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
