import { PeriodChips, periodPath } from "../../platform/public.ts";
import { useState } from "react";
import { useLoaderData, useRevalidator, useSearchParams } from "react-router";
import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  formatGroupedInput,
  InlineField,
  Modal,
  parseGroupedInput,
  readJson,
  SearchField,
  tryReadJson,
  useIsMobile,
} from "../../platform/public.ts";
import {
  can,
  readScreenMe,
  ScreenRefusal,
  type ActionCode,
  type Role,
} from "../../access/public.ts";
import { patchBoardWithOrder } from "./board-patch.ts";
import {
  CreateWorkOrderDrawer,
  type CreatePayload,
  type ReworkTarget,
} from "./CreateWorkOrderDrawer.tsx";
import { postStageReport } from "./report-flow.ts";
import { WorkOrderDrawer } from "./WorkOrderDrawer.tsx";
import { errorText, formatQuantity } from "./format.ts";
import type {
  BoardCard,
  BoardColumn,
  ProductionBoardData,
  ProductionOptionsData,
  ProductionRights,
  WorkOrderView,
} from "./types.ts";

export type ProductionLoaderData =
  | { allowed: false }
  | {
      allowed: true;
      role: Role;
      rights: ProductionRights;
      board: ProductionBoardData;
      options: ProductionOptionsData;
      history?: ProductionHistoryRow[];
    };

function rightsOf(role: Role): ProductionRights {
  const allowed = (action: ActionCode): boolean =>
    can(role, action) === "allow";
  return {
    report: allowed("report_work_step"),
    complete: allowed("complete_work_stage"),
    correct: allowed("correct_step_report"),
    create: allowed("create_work_order"),
    claim: allowed("claim_work_stage"),
    cancel: allowed("cancel_draft_work_order"),
    priority: allowed("mark_card_priority"),
    pause: allowed("pause_work_order"),
  };
}

type ProductionHistoryRow = {
  id: string;
  code: string;
  state: "done" | "cancel";
  productName: string;
};

export async function productionLoader({
  request,
}: { request?: Request } = {}): Promise<ProductionLoaderData> {
  const [me, screenRes] = await Promise.all([
    readScreenMe("production"),
    apiFetch(periodPath("/api/production/screen", request)),
  ]);
  if (me === null || !screenRes.ok) return { allowed: false };
  const screenBody = await readJson<{
    board: ProductionBoardData;
    options: ProductionOptionsData;
    history?: ProductionHistoryRow[];
  }>(screenRes);
  return {
    allowed: true,
    role: me.employee.role,
    rights: rightsOf(me.employee.role),
    board: screenBody.board,
    options: screenBody.options,
    history: screenBody.history ?? [],
  };
}

export async function productionAction() {
  return null;
}

type DrawerState = { kind: "none" } | { kind: "create" } | { kind: "order" };

type FilterKey = "all" | "priority" | "paused" | "settlement" | "stock";

const FILTERS: { key: FilterKey; text: string }[] = [
  { key: "all", text: labelFor("production_filter", "all") },
  { key: "priority", text: labelFor("production_badge", "priority") },
  { key: "paused", text: labelFor("job_card_state", "paused") },
  {
    key: "settlement",
    text: labelFor("production_badge", "awaiting_settlement"),
  },
  { key: "stock", text: labelFor("production_filter", "stock") },
];

const MOBILE_FILTERS: { key: FilterKey; text: string }[] = [
  { key: "all", text: labelFor("production_filter", "all") },
  { key: "priority", text: labelFor("production_badge", "priority") },
  { key: "paused", text: labelFor("job_card_state", "paused") },
];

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

type ReportModal = {
  order: WorkOrderView;
  quantity: string;
  scrapKind: string;
  scrapQuantity: string;
  pending: boolean;
  error: string;
};

async function failureOf(response: Response): Promise<string> {
  const body = await tryReadJson<{ error?: string }>(response);
  return body?.error ?? "";
}

function columnTitle(column: BoardColumn): string {
  if (column.column === "draft") return labelFor("entity", "work_order");
  return labelFor("work_step", column.column);
}

export default function ProductionPage() {
  const data = useLoaderData<typeof productionLoader>();
  const revalidator = useRevalidator();
  const isMobile = useIsMobile();
  const [searchParams] = useSearchParams();
  const [drawer, setDrawer] = useState<DrawerState>({ kind: "none" });
  const [selected, setSelected] = useState<WorkOrderView | null>(null);
  const [rework, setRework] = useState<ReworkTarget | null>(null);
  const [createKey, setCreateKey] = useState(0);
  const [filter, setFilter] = useState<FilterKey>(() => {
    const raw = searchParams.get("filter");
    return raw === "priority" || raw === "paused" ? raw : "all";
  });
  const [query, setQuery] = useState("");
  const [mobileStage, setMobileStage] = useState("");
  const [floorStage, setFloorStage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [report, setReport] = useState<ReportModal | null>(null);
  const [localBoard, setLocalBoard] = useState<{
    base: ProductionBoardData;
    board: ProductionBoardData;
  } | null>(null);
  const [pause, setPause] = useState<{
    id: string;
    code: string;
    reason: string;
    pending: boolean;
  } | null>(null);

  if (!data.allowed) return <ScreenRefusal screen="production" />;

  const { options, rights } = data;
  const board =
    localBoard !== null && localBoard.base === data.board
      ? localBoard.board
      : data.board;
  const activeMobileStage = board.columns.some(
    (column) => column.column === mobileStage,
  )
    ? mobileStage
    : (board.columns[0]?.column ?? "");
  const floorColumns = board.columns.filter(
    (column) => column.column !== "draft",
  );
  const needle = query.trim().toLocaleLowerCase("vi");
  const matches = (card: BoardCard): boolean => {
    if (filter === "priority" && !card.priority) return false;
    if (filter === "paused" && !card.paused) return false;
    if (filter === "settlement" && !card.awaitingSettlement) return false;
    if (filter === "stock" && card.origin !== "stock") return false;
    if (needle === "") return true;
    return [card.orderCode, card.productName, card.customerName ?? ""].some(
      (value) => value.toLocaleLowerCase("vi").includes(needle),
    );
  };

  const fallbackFloorStage = (() => {
    const preferred = floorColumns.find((column) => column.cards.some(matches));
    return preferred?.column ?? floorColumns[0]?.column ?? "";
  })();
  const activeFloorStage = floorColumns.some(
    (column) => column.column === floorStage,
  )
    ? floorStage
    : fallbackFloorStage;

  const refresh = () => {
    revalidator.revalidate();
  };

  const openOrder = async (orderId: string) => {
    setError("");
    const response = await apiFetch(`/api/production/orders/${orderId}`);
    if (!response.ok) {
      setError(errorText(await failureOf(response)));
      return;
    }
    const body = await readJson<{ order: WorkOrderView }>(response);
    setSelected(body.order);
    setDrawer({ kind: "order" });
  };

  const run = async (action: () => Promise<Response>) => {
    try {
      setPending(true);
      setError("");
      const response = await action();
      if (!response.ok) {
        setError(errorText(await failureOf(response)));
        return;
      }
      const body = await readJson<{ order?: WorkOrderView }>(response);
      if (body.order !== undefined) setSelected(body.order);
      refresh();
    } catch (failure) {
      setError(errorText(failure instanceof Error ? failure.message : ""));
    } finally {
      setPending(false);
    }
  };

  const actOnCard = (action: () => Promise<Response>) => void run(action);

  const create = async (payload: CreatePayload) => {
    const response = await apiFetch("/api/production/orders", {
      method: "POST",
      json: payload,
    });
    if (!response.ok) throw new Error(await failureOf(response));
    const body = await readJson<{ order: WorkOrderView }>(response);
    setSelected(body.order);
    setRework(null);
    setDrawer({ kind: "order" });
    refresh();
  };

  const startRework = (order: WorkOrderView) => {
    if (order.salesOrderLineId === null) return;
    setRework({
      orderId: order.id,
      salesOrderLineId: order.salesOrderLineId,
      productName: order.productName,
      quantity: order.quantity,
      unit: order.unit,
      createdAt: order.createdAt,
    });
    setCreateKey((value) => value + 1);
    setError("");
    setDrawer({ kind: "create" });
  };

  const openReport = async (card: BoardCard) => {
    setError("");
    const response = await apiFetch(`/api/production/orders/${card.id}`);
    if (!response.ok) {
      setError(errorText(await failureOf(response)));
      return;
    }
    const body = await readJson<{ order: WorkOrderView }>(response);
    const current =
      body.order.stages.find(
        (stage) => stage.stage === body.order.currentStage,
      ) ?? null;
    const target =
      current?.targetQuantity ?? (isMobile ? card.targetQuantity : null);
    const output = current?.outputQuantity ?? 0;
    const remaining = target !== null ? target - output : 0;
    setReport({
      order: body.order,
      quantity: remaining > 0 ? String(remaining) : "",
      scrapKind: "laminated_film",
      scrapQuantity: "0",
      pending: false,
      error: "",
    });
  };

  const submitReport = async (mode: "partial" | "complete") => {
    if (report === null) return;
    const { order } = report;
    const stage = order.currentStage;
    if (stage === null) return;
    const added = Number(report.quantity);
    if (mode === "partial" && !(added > 0)) {
      setReport({ ...report, error: errorText("invalid_quantity") });
      return;
    }
    setReport({ ...report, pending: true, error: "" });
    try {
      if (
        added === 0 &&
        (mode === "partial" ||
          !order.stages.some(
            (entry) => entry.stage === stage && entry.outputQuantity > 0,
          ))
      ) {
        setReport({
          ...report,
          pending: false,
          error: errorText("invalid_quantity"),
        });
        return;
      }
      const result = await postStageReport(order.id, stage, {
        quantity: report.quantity,
        complete: mode === "complete",
        scrapKind: report.scrapKind,
        scrapQuantity: report.scrapQuantity,
      });
      if (!result.ok) {
        setReport({
          ...report,
          pending: false,
          error: errorText(result.error),
        });
        return;
      }
      const updated = result.order;
      setLocalBoard((current) => ({
        base: data.board,
        board: patchBoardWithOrder(
          current !== null && current.base === data.board
            ? current.board
            : data.board,
          updated,
        ),
      }));
      if (!isMobile && updated.allStagesDone && updated.state === "done") {
        setSelected(updated);
        setDrawer({ kind: "order" });
      } else if (selected?.id === order.id) {
        setSelected(updated);
      }
      setReport(null);
    } catch (failure) {
      setReport({
        ...report,
        pending: false,
        error: errorText(failure instanceof Error ? failure.message : ""),
      });
    }
  };

  const submitPause = async () => {
    if (pause === null || pause.reason.trim() === "") return;
    setPause({ ...pause, pending: true });
    try {
      const response = await apiFetch(
        `/api/production/orders/${pause.id}/pause`,
        {
          method: "POST",
          json: { reason: pause.reason.trim() },
        },
      );
      if (!response.ok) {
        setError(errorText(await failureOf(response)));
        return;
      }
      const body = await readJson<{ order: WorkOrderView }>(response);
      if (selected?.id === pause.id) setSelected(body.order);
      setPause(null);
      refresh();
    } finally {
      setPause((current) =>
        current === null ? current : { ...current, pending: false },
      );
    }
  };

  return (
    <div
      className={
        isMobile
          ? "page page--production page--production-mobile"
          : "page page--production"
      }
    >
      {isMobile ? (
        <>
          <h1 className="page__title sr-only">
            {labelFor("screen", "production")}
          </h1>
          <div
            className="production-mobile-filters"
            role="tablist"
            aria-label={labelFor("screen", "production")}
            data-testid="production-mobile-filters"
          >
            {MOBILE_FILTERS.map((entry) => (
              <button
                key={entry.key}
                type="button"
                role="tab"
                aria-selected={filter === entry.key}
                className={
                  filter === entry.key
                    ? "production-mobile-filter is-active"
                    : "production-mobile-filter"
                }
                data-testid={`production-mobile-filter-${entry.key}`}
                onClick={() => setFilter(entry.key)}
              >
                {entry.text}
              </button>
            ))}
          </div>
          <div
            className="production-stage-tabs production-mobile-stage-tabs"
            role="tablist"
            aria-label={labelFor("screen", "production")}
            data-testid="production-stage-tabs"
          >
            {floorColumns.map((column) => {
              const count = column.cards.filter(matches).length;
              const selected = column.column === activeFloorStage;
              return (
                <button
                  key={column.column}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={
                    selected
                      ? "production-stage-tab production-stage-tab--active"
                      : "production-stage-tab"
                  }
                  data-testid={`production-stage-tab-${column.column}`}
                  onClick={() => setFloorStage(column.column)}
                >
                  <span className="production-stage-tab__label">
                    {columnTitle(column)}
                  </span>
                  <span className="production-stage-tab__count">{count}</span>
                </button>
              );
            })}
          </div>
          <section
            className="production-board production-mobile-board"
            data-testid="production-board"
          >
            {floorColumns.map((column) => {
              const cards = column.cards.filter(matches);
              const active = column.column === activeFloorStage;
              return (
                <div
                  className={
                    active
                      ? "production-column production-column--active"
                      : "production-column"
                  }
                  key={column.column}
                  data-testid={`production-column-${column.column}`}
                >
                  <h2 className="production-column__title">
                    {columnTitle(column)}
                  </h2>
                  <div className="production-column__cards">
                    {cards.length === 0 ? (
                      <p className="production-column__empty">
                        {labelFor("empty", "work_orders")}
                      </p>
                    ) : (
                      cards.map((card) => (
                        <MobileFloorCard
                          key={card.id}
                          card={card}
                          column={column}
                          rights={rights}
                          onClaim={(id) =>
                            actOnCard(() =>
                              apiFetch(`/api/production/orders/${id}/claim`, {
                                method: "POST",
                                json: {},
                              }),
                            )
                          }
                          onReport={(target) => void openReport(target)}
                          onPause={(id) =>
                            setPause({
                              id,
                              code:
                                cards.find((entry) => entry.id === id)
                                  ?.orderCode ?? id,
                              reason: "",
                              pending: false,
                            })
                          }
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </section>
          <p
            className="production-mobile-note"
            data-testid="production-mobile-admin-note"
          >
            {labelFor("mobile", "admin_on_desktop")}
          </p>
        </>
      ) : (
        <>
          <div className="catalog-toolbar">
            <h1 className="page__title sr-only">
              {labelFor("screen", "production")}
            </h1>
            <div
              className="tabs"
              role="tablist"
              aria-label={labelFor("screen", "production")}
            >
              {FILTERS.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === entry.key}
                  className="tabs__tab"
                  data-testid={`production-filter-${entry.key}`}
                  onClick={() => setFilter(entry.key)}
                >
                  {entry.text}
                </button>
              ))}
            </div>
            <div className="catalog-toolbar__actions">
              <PeriodChips />
              <SearchField
                testId="production-search"
                searchLabel={labelFor("field", "work_order_search")}
                placeholder={labelFor("field", "work_order_search")}
                query={query}
                onQuery={setQuery}
              />
              {rights.create ? (
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="production-create-open"
                  onClick={() => {
                    setError("");
                    setRework(null);
                    setCreateKey((value) => value + 1);
                    setDrawer({ kind: "create" });
                  }}
                >
                  {labelFor("action", "create_work_order")}
                </button>
              ) : null}
            </div>
          </div>
          <div
            className="production-stage-tabs"
            role="tablist"
            aria-label={labelFor("screen", "production")}
            data-testid="production-stage-tabs"
          >
            {board.columns.map((column) => {
              const count = column.cards.filter(matches).length;
              const selected = column.column === activeMobileStage;
              return (
                <button
                  key={column.column}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={
                    selected
                      ? "production-stage-tab production-stage-tab--active"
                      : "production-stage-tab"
                  }
                  data-testid={`production-stage-tab-${column.column}`}
                  onClick={() => setMobileStage(column.column)}
                >
                  <span className="production-stage-tab__label">
                    {columnTitle(column)}
                  </span>
                  <span className="production-stage-tab__count">{count}</span>
                </button>
              );
            })}
          </div>
          <section className="production-board" data-testid="production-board">
            {board.columns.map((column) => {
              const cards = column.cards.filter(matches);
              const active = column.column === activeMobileStage;
              return (
                <div
                  className={
                    active
                      ? "production-column production-column--active"
                      : "production-column"
                  }
                  key={column.column}
                  data-testid={`production-column-${column.column}`}
                >
                  <h2 className="production-column__title">
                    {columnTitle(column)}
                  </h2>
                  <div className="production-column__cards">
                    {cards.length === 0 ? (
                      <p className="production-column__empty">
                        {labelFor("empty", "work_orders")}
                      </p>
                    ) : (
                      cards.map((card) => (
                        <BoardCardButton
                          key={card.id}
                          card={card}
                          rights={{
                            claim: rights.claim,
                            report: rights.report,
                            pause: rights.pause,
                            create: rights.create,
                          }}
                          onOpen={openOrder}
                          onApprove={(id) =>
                            actOnCard(() =>
                              apiFetch(`/api/production/orders/${id}/approve`, {
                                method: "POST",
                                json: {},
                              }),
                            )
                          }
                          onClaim={(id) =>
                            actOnCard(() =>
                              apiFetch(`/api/production/orders/${id}/claim`, {
                                method: "POST",
                                json: {},
                              }),
                            )
                          }
                          onReport={openReport}
                          onPause={(id) =>
                            setPause({
                              id,
                              code:
                                cards.find((entry) => entry.id === id)
                                  ?.orderCode ?? id,
                              reason: "",
                              pending: false,
                            })
                          }
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </section>
          {data.history?.length ? (
            <details>
              <summary>
                {labelFor("action", "view_history")} ({data.history.length})
              </summary>
              <ul>
                {data.history.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="button"
                      onClick={() => openOrder(row.id)}
                    >
                      {row.code} · {row.productName} ·{" "}
                      {labelFor("work_order_state", row.state)}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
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
      {report === null ? null : (
        <Modal
          title={`${isMobile ? labelFor("mobile", "report_output") : labelFor("action", "report_stage_output")} — ${report.order.code}`}
          onClose={() => setReport(null)}
          dismissOnBackdrop={false}
          actions={
            <>
              <button
                type="button"
                className="button button--secondary"
                data-testid="production-report-cancel"
                onClick={() => setReport(null)}
              >
                {labelFor("action", "cancel")}
              </button>
              <button
                type="button"
                className="button button--secondary"
                data-testid="production-report-save"
                disabled={report.pending}
                onClick={() => void submitReport("partial")}
              >
                {labelFor("action", "save_partial_output")}
              </button>
              {rights.complete ? (
                <button
                  type="submit"
                  form="production-report-form"
                  className="button button--primary"
                  data-testid="production-report-complete"
                  disabled={report.pending}
                >
                  {isMobile
                    ? labelFor("action", "complete_stage_output")
                    : report.order.stages.filter((stage) => !stage.done)
                          .length <= 1
                      ? labelFor("action", "complete_and_close")
                      : labelFor("action", "complete_stage_output")}
                </button>
              ) : null}
            </>
          }
        >
          <form
            id="production-report-form"
            data-testid="production-report-modal"
            onSubmit={(event) => {
              event.preventDefault();
              void submitReport("complete");
            }}
          >
            <p data-testid="production-report-recorded">
              {`${labelFor("field", "stage_total")}: ${formatQuantity(report.order.stages.find((stage) => stage.stage === report.order.currentStage)?.outputQuantity ?? 0, report.order.currentStage === "laminate" ? "meter" : "piece")}`}
            </p>
            <div className="inline-form">
              <label className="inline-row">
                <span className="inline-row__label">
                  {labelFor("field", "stage_output")}
                </span>
                <InlineField>
                  <input
                    className="inline-field__input num"
                    data-testid="production-report-qty"
                    inputMode="decimal"
                    value={formatGroupedInput(report.quantity, true)}
                    onChange={(event) =>
                      setReport({
                        ...report,
                        quantity: parseGroupedInput(event.target.value, true),
                      })
                    }
                  />
                </InlineField>
              </label>
              <label className="inline-row">
                <span className="inline-row__label">
                  {labelFor("field", "scrap_kg")}
                </span>
                <InlineField>
                  <input
                    className="inline-field__input num"
                    data-testid="production-report-scrap"
                    inputMode="decimal"
                    value={formatGroupedInput(report.scrapQuantity, true)}
                    onChange={(event) =>
                      setReport({
                        ...report,
                        scrapQuantity: parseGroupedInput(
                          event.target.value,
                          true,
                        ),
                      })
                    }
                  />
                </InlineField>
              </label>
              <label className="inline-row">
                <span className="inline-row__label">
                  {isMobile
                    ? labelFor("field", "scrap_kind")
                    : labelFor("scrap_kind", "laminated_film")}
                </span>
                <InlineField>
                  <select
                    className="inline-field__select"
                    data-testid="production-report-scrap-kind"
                    value={report.scrapKind}
                    onChange={(event) =>
                      setReport({ ...report, scrapKind: event.target.value })
                    }
                  >
                    {(
                      ["laminated_film", "mono_film", "blown_plastic"] as const
                    ).map((kind) => (
                      <option key={kind} value={kind}>
                        {labelFor("scrap_kind", kind)}
                      </option>
                    ))}
                  </select>
                </InlineField>
              </label>
            </div>
            {report.error === "" ? null : (
              <p
                role="alert"
                className="production-alert"
                data-testid="production-report-error"
              >
                {report.error}
              </p>
            )}
          </form>
        </Modal>
      )}
      {pause === null ? null : (
        <Modal
          title={`${isMobile ? labelFor("job_card_state", "paused") : labelFor("action", "pause_stage")} ${pause.code}`}
          onClose={() => setPause(null)}
          dismissOnBackdrop={false}
          actions={
            <>
              <button
                type="button"
                className="button button--secondary"
                data-testid="production-pause-cancel"
                onClick={() => setPause(null)}
              >
                {labelFor("action", "cancel")}
              </button>
              <button
                type="submit"
                form="production-pause-form"
                className="button button--primary"
                data-testid="production-pause-confirm"
                disabled={pause.pending || pause.reason.trim() === ""}
              >
                {isMobile
                  ? labelFor("job_card_state", "paused")
                  : labelFor("action", "pause_stage")}
              </button>
            </>
          }
        >
          <form
            id="production-pause-form"
            data-testid="production-pause-modal"
            onSubmit={(event) => {
              event.preventDefault();
              void submitPause();
            }}
          >
            <label className="inline-row">
              <span className="inline-row__label">
                {labelFor("field", "pause_reason")}
              </span>
              <InlineField>
                <input
                  className="inline-field__input"
                  data-testid="production-pause-reason"
                  value={pause.reason}
                  onChange={(event) =>
                    setPause({ ...pause, reason: event.target.value })
                  }
                />
              </InlineField>
            </label>
          </form>
        </Modal>
      )}
      {isMobile ? null : (
        <>
          <CreateWorkOrderDrawer
            key={createKey}
            isOpen={drawer.kind === "create"}
            options={options}
            rework={rework}
            onClose={() => setDrawer({ kind: "none" })}
            onCreate={create}
          />
          {selected !== null && drawer.kind === "order" ? (
            <WorkOrderDrawer
              order={selected}
              materials={options.materials}
              rights={rights}
              onClose={() => setDrawer({ kind: "none" })}
              error={error}
              pending={pending}
              onApprove={() =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}/approve`, {
                    method: "POST",
                    json: {},
                  }),
                )
              }
              onSaveMaterials={(lines) =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}`, {
                    method: "PATCH",
                    json: {
                      updatedAt: selected.updatedAt,
                      lines: lines.map((line) => ({
                        ...line,
                        quantity: String(line.quantity),
                      })),
                    },
                  }),
                )
              }
              onSaveLaminateTarget={(target) =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}`, {
                    method: "PATCH",
                    json: {
                      updatedAt: selected.updatedAt,
                      laminateTarget: target === null ? null : String(target),
                    },
                  }),
                )
              }
              onCorrectOutput={(stage, quantity) =>
                void run(() =>
                  apiFetch(
                    `/api/production/orders/${selected.id}/stages/${stage}/correct`,
                    {
                      method: "POST",
                      json: { quantity },
                    },
                  ),
                )
              }
              onIssue={(payload) =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}/issues`, {
                    method: "POST",
                    json: payload,
                  }),
                )
              }
              onSetPriority={(priority) =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}/priority`, {
                    method: "POST",
                    json: { priority },
                  }),
                )
              }
              onPause={(reason) =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}/pause`, {
                    method: "POST",
                    json: { reason },
                  }),
                )
              }
              onResume={() =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}/resume`, {
                    method: "POST",
                    json: {},
                  }),
                )
              }
              onCloseOrder={() =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}/close`, {
                    method: "POST",
                    json: {},
                  }),
                )
              }
              onRework={() => startRework(selected)}
              onCancelOrder={() =>
                void run(() =>
                  apiFetch(`/api/production/orders/${selected.id}/cancel`, {
                    method: "POST",
                    json: {},
                  }),
                )
              }
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function progressOf(card: BoardCard): number | null {
  if (card.targetQuantity === null || card.targetQuantity <= 0) return null;
  return Math.min(
    100,
    Math.round((card.outputQuantity / card.targetQuantity) * 100),
  );
}

function MobileFloorCard({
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

function BoardCardButton({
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
