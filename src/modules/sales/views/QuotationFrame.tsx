import { PeriodChips } from "../../platform/public.ts";
import { useId, useRef, useState } from "react";
import { Form, Link, useNavigation, useSearchParams } from "react-router";

import {
  apiFetch,
  CatalogTable,
  ChangeLog,
  Drawer,
  ExportCsvButton,
  formatGroupedInput,
  InlineField,
  Pagination,
  parseGroupedInput,
  PdfPreviewModal,
  pillClassName,
  SearchField,
  readJson,
  SmartDate,
  useIsMobile,
  usePdfPreview,
  useTablePage,
  type ChangeRecord,
} from "../../platform/public.ts";
import { allowsDecimalQuantity } from "../model/order.ts";
import { labelFor } from "../../../labels/index.ts";
import type { QuotationView } from "../model/quotation.ts";
import { QuotationFormDrawer } from "./QuotationFormDrawer.tsx";
import {
  QuotationPriceBreakdown,
  QuotationPricingPanel,
  QuotationSpecCockpit,
  type PriceInputRow,
} from "./QuotationSpecCockpit.tsx";
import { errorLabel, formatAmount, frameAlert } from "./frame.ts";
import { GROUP_UNIT, QUOTATION_STATE_LABEL } from "./labels.ts";
import {
  DEFAULT_QUOTATION_TAB,
  nextQuotationParams,
  readQuotationQuery,
  readQuotationTab,
} from "./quotation-frame-url.ts";
import {
  QUOTATION_TABS,
  emptyQuoteDraft,
  projectQuotations,
  quoteDraftFromView,
  type QuoteDraft,
  type QuotationTab,
} from "./quotation-frame.ts";
import {
  buildConvertPayload,
  buildPricePayload,
} from "./quotation-payloads.ts";
import { quotationPdfSpec } from "./sales-pdf-model.ts";
import type { SalesActionData } from "./sales-action.ts";
import type {
  OptionCustomer,
  OptionProduct,
  OrderHistoryBody,
} from "./types.ts";

type QuoteDrawer =
  | { kind: "closed" }
  | { kind: "create" }
  | { kind: "view"; quoteId: string }
  | { kind: "edit"; quoteId: string };

export function QuotationFrame({
  quotations,
  offcutHints,
  customers,
  products,
  actionData,
  actions,
}: {
  quotations: QuotationView[];
  offcutHints: import("./types.ts").QuotationOffcutHints;
  customers: OptionCustomer[];
  products: OptionProduct[];
  actionData: SalesActionData | undefined;
  actions: string[];
}) {
  const brandListId = useId();
  const priceFormId = useId();
  const convertFormId = useId();
  const navigation = useNavigation();
  const isMobile = useIsMobile();
  const pending = navigation.state !== "idle";
  const pdfPreview = usePdfPreview();

  const [params, setParams] = useSearchParams();
  const [postTab, setPostTab] = useState<{
    at: string;
    tab: QuotationTab;
  } | null>(null);
  const [queryDraft, setQueryDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const urlTab: QuotationTab =
    params.get("tab") === null
      ? DEFAULT_QUOTATION_TAB
      : readQuotationTab(params);
  const tab: QuotationTab =
    postTab !== null && postTab.at === params.toString() ? postTab.tab : urlTab;
  const query = queryDraft ?? readQuotationQuery(params);

  if (queryDraft !== null && queryDraft === readQuotationQuery(params)) {
    draftRef.current = null;
    setQueryDraft(null);
  }

  function commitDraft(): void {
    const draft = draftRef.current;
    if (draft === null) return;
    const target = navigation.state === "idle" ? null : navigation.location;
    const base = new URLSearchParams(target?.search ?? params.toString());
    const next = nextQuotationParams(base, { query: draft, page: 1 });
    if (next.toString() !== base.toString()) setParams(next, { replace: true });
  }

  function stageQuery(next: string): void {
    draftRef.current = next;
    setQueryDraft(next);
  }

  function commitOnEnter(event: { key: string }): void {
    if (event.key === "Enter") commitDraft();
  }

  const [drawer, setDrawer] = useState<QuoteDrawer>({ kind: "closed" });
  const [draft, setDraft] = useState<QuoteDraft>(() => emptyQuoteDraft());
  const [historyState, setHistoryState] = useState<{
    quoteId: string;
    entries: ChangeRecord[];
  } | null>(null);
  const [prevAction, setPrevAction] = useState<SalesActionData | undefined>(
    actionData,
  );

  const [priceInputs, setPriceInputs] = useState<Record<string, PriceInputRow>>(
    {},
  );
  const [cylQtyInput, setCylQtyInput] = useState("");
  const [cylPriceInput, setCylPriceInput] = useState("");
  const [plateFeeInput, setPlateFeeInput] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [convertOpen, setConvertOpen] = useState(false);
  const [convertBrand, setConvertBrand] = useState("");
  const [convertQty, setConvertQty] = useState<Record<string, string>>({});
  const seqRef = useRef(0);

  function go(
    patch: { tab?: QuotationTab; query?: string; page?: number },
    opts?: { replace?: boolean },
  ): void {
    setPostTab(null);
    const draft = draftRef.current;
    const target = navigation.state === "idle" ? null : navigation.location;
    const base = new URLSearchParams(target?.search ?? params.toString());
    const fullPatch = draft === null ? patch : { ...patch, query: draft };
    const next = nextQuotationParams(base, fullPatch);
    if (next.toString() !== base.toString()) setParams(next, opts);
  }

  if (actionData !== prevAction) {
    setPrevAction(actionData);
    if (actionData && actionData.status < 400 && !actionData.error) {
      if (
        actionData.intent === "create-quote" ||
        actionData.intent === "update-quote"
      ) {
        setDrawer({ kind: "closed" });
        setDraft(emptyQuoteDraft());
      } else if (actionData.intent === "price-quote") {
        setPostTab({ at: params.toString(), tab: "priced" });
        setPriceInputs({});
        setCylQtyInput("");
        setCylPriceInput("");
        setPlateFeeInput("");
      } else if (
        actionData.intent === "reject-quote" ||
        actionData.intent === "cancel-quote"
      ) {
        setPostTab({ at: params.toString(), tab: "history" });
        setRejectOpen(false);
        setRejectReason("");
        setConvertOpen(false);
      } else if (actionData.intent === "convert-quote") {
        setPostTab({ at: params.toString(), tab: "history" });
        setConvertOpen(false);
      }
      if (actionData.history && drawer.kind === "view") {
        setHistoryState({
          quoteId: drawer.quoteId,
          entries: actionData.history,
        });
      }
    }
  }

  const allowCreate = actions.includes("create_or_edit_quotation") && !isMobile;
  const allowPriceOrReject =
    actions.includes("price_or_reject_quotation") && !isMobile;
  const allowDeclineOrCancel =
    actions.includes("decline_or_cancel_quotation") && !isMobile;
  const allowConvert = actions.includes("convert_quotation") && !isMobile;

  async function openView(quoteId: string) {
    const seq = ++seqRef.current;
    setDrawer({ kind: "view", quoteId });
    setRejectOpen(false);
    setRejectReason("");
    setConvertOpen(false);
    const quote = quotations.find((entry) => entry.id === quoteId);
    setConvertBrand(quote?.brand ?? "");
    try {
      const res = await apiFetch(`/api/sales/quotations/${quoteId}/history`);
      if (!res.ok) return;
      const body = await readJson<OrderHistoryBody>(res);
      if (seqRef.current !== seq) return;
      setHistoryState({ quoteId, entries: body.history });
    } catch {
      if (seqRef.current === seq) setHistoryState({ quoteId, entries: [] });
    }
  }

  const allRows = projectQuotations(quotations, query);
  const rows = allRows.filter((row) => row.tab === tab);
  const {
    wrapRef,
    padY,
    pageSize,
    safePage,
    pageCount,
    start,
    setPage,
    pageItems,
  } = useTablePage(rows.length, `${tab}:${query}`);
  const visibleRows = rows.slice(start, start + pageSize);

  const activeQuote =
    drawer.kind === "view" || drawer.kind === "edit"
      ? (quotations.find((entry) => entry.id === drawer.quoteId) ?? null)
      : null;
  const activeCustomer = activeQuote
    ? (customers.find((entry) => entry.id === activeQuote.customer.id) ?? null)
    : null;
  const activeHistory =
    activeQuote && historyState?.quoteId === activeQuote.id
      ? historyState.entries
      : [];
  const viewAlert =
    actionData && actionData.error ? errorLabel(actionData.error) : null;
  const formAlert = frameAlert(
    actionData,
    drawer.kind === "edit"
      ? { kind: "edit", orderId: drawer.quoteId }
      : { kind: "create" },
  );

  const isBulkQuote = activeQuote?.productGroup === "single_film_pouch";
  const leadProductName = activeQuote?.lines[0]?.productName ?? "";
  const viewTitle = activeQuote
    ? convertOpen
      ? "Chuyển thành đơn hàng"
      : leadProductName || activeQuote.customer.name
    : "";

  return (
    <div className="page page--sales">
      <div className="catalog-toolbar">
        <h1 className="page__title sr-only" data-testid="quote-title">
          {labelFor("screen", "quotations")}
        </h1>
        <div className="tabs" role="tablist" aria-label="Trạng thái xin giá">
          {QUOTATION_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              data-testid={item.testId}
              className="tabs__tab"
              onClick={() => {
                go({ tab: item.id, page: 1 });
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="catalog-toolbar__actions">
          <PeriodChips />
          <div
            onBlur={commitDraft}
            onKeyDown={commitOnEnter}
            style={{ display: "contents" }}
          >
            <SearchField
              testId="quote-search"
              searchLabel="Tìm phiếu xin giá"
              placeholder={labelFor("field", "search_hint")}
              query={query}
              onQuery={stageQuery}
            />
          </div>
          {!isMobile ? (
            <ExportCsvButton
              testId="export-quotations-csv"
              filename="phieu-xin-gia.csv"
              rows={rows}
              columns={[
                {
                  header: labelFor("field", "date"),
                  value: (row) => row.createdAt,
                },
                {
                  header: labelFor("entity", "customer"),
                  value: (row) => row.customerName,
                },
                { header: "Nhóm hàng", value: (row) => row.groupLabel },
                {
                  header: labelFor("field", "print_type"),
                  value: (row) => row.printLabel,
                },
                {
                  header: labelFor("entity", "product"),
                  value: (row) => row.lineCountLabel,
                },
                { header: "Hạn xin giá", value: (row) => row.expiresAt },
                {
                  header: labelFor("field", "status"),
                  value: (row) => row.stateLabel,
                },
              ]}
            />
          ) : null}
          {allowCreate ? (
            <button
              type="button"
              data-testid="quote-create-open"
              className="button button--primary"
              onClick={() => {
                setDraft(emptyQuoteDraft());
                setDrawer({ kind: "create" });
              }}
            >
              Tạo xin giá
            </button>
          ) : null}
        </div>
      </div>

      <section className="catalog-section">
        <CatalogTable
          testId="quotations-table"
          wrapRef={wrapRef}
          padY={padY}
          total={rows.length}
          colgroup={
            <colgroup>
              <col style={{ width: "10%" }} />
              <col style={{ width: "22%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "21%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "13%" }} />
            </colgroup>
          }
          headers={[
            <th scope="col" key="date">
              {labelFor("field", "date")}
            </th>,
            <th scope="col" key="customer">
              {labelFor("entity", "customer")}
            </th>,
            <th scope="col" key="group">
              Nhóm hàng
            </th>,
            <th scope="col" key="print-type">
              {labelFor("field", "print_type")}
            </th>,
            <th scope="col" key="product">
              {labelFor("entity", "product")}
            </th>,
            <th scope="col" key="expires">
              Hạn xin giá
            </th>,
            <th scope="col" key="status">
              {labelFor("field", "status")}
            </th>,
          ]}
        >
          {visibleRows.map((row) => (
            <tr
              key={row.id}
              className="catalog-table__row"
              data-testid={`quote-row-${row.code}`}
              onClick={() => {
                void openView(row.id);
              }}
            >
              <td className="cell-muted">
                <SmartDate at={row.createdAt} />
              </td>
              <td className="cell-primary" title={row.customerName}>
                {row.customerName}
              </td>
              <td title={row.groupLabel}>{row.groupLabel}</td>
              <td>{row.printLabel}</td>
              <td title={row.lineCountLabel}>{row.lineCountLabel}</td>
              <td className={row.expiresAt ? "cell-muted" : "cell-faint"}>
                {row.expiresAt ? <SmartDate at={row.expiresAt} /> : "—"}
              </td>
              <td>
                <span className={pillClassName(row.state)}>
                  {row.stateLabel}
                </span>
              </td>
            </tr>
          ))}
        </CatalogTable>
        <Pagination
          safePage={safePage}
          pageCount={pageCount}
          pageItems={pageItems}
          onPageChange={setPage}
          testId="quote-pagination"
        />
      </section>

      <Drawer
        isOpen={drawer.kind === "create" && !isMobile}
        title="Tạo xin giá"
        onClose={() => setDrawer({ kind: "closed" })}
      >
        <QuotationFormDrawer
          mode="create"
          draft={draft}
          customers={customers}
          products={products}
          alert={formAlert}
          pending={pending}
          onDraft={setDraft}
          onCancel={() => setDrawer({ kind: "closed" })}
        />
      </Drawer>

      <Drawer
        isOpen={!isMobile && drawer.kind === "edit" && activeQuote !== null}
        title={
          activeQuote
            ? `Sửa · ${leadProductName || activeQuote.customer.name}`
            : "Sửa xin giá"
        }
        onClose={() => {
          if (activeQuote) setDrawer({ kind: "view", quoteId: activeQuote.id });
          else setDrawer({ kind: "closed" });
        }}
      >
        <QuotationFormDrawer
          mode="edit"
          draft={draft}
          customers={customers}
          products={products}
          alert={formAlert}
          pending={pending}
          onDraft={setDraft}
          onCancel={() => {
            if (activeQuote)
              setDrawer({ kind: "view", quoteId: activeQuote.id });
          }}
        />
      </Drawer>

      <Drawer
        isOpen={drawer.kind === "view" && activeQuote !== null}
        title={viewTitle}
        status={
          activeQuote && !convertOpen ? (
            <span
              className={pillClassName(activeQuote.effectiveState)}
              data-testid="quote-view-pill"
            >
              {QUOTATION_STATE_LABEL[activeQuote.effectiveState]}
            </span>
          ) : undefined
        }
        onPrint={
          !isMobile &&
          activeQuote &&
          !convertOpen &&
          (activeQuote.effectiveState === "priced" ||
            activeQuote.effectiveState === "converted")
            ? () => {
                void pdfPreview.open(quotationPdfSpec(activeQuote));
              }
            : undefined
        }
        onClose={() => {
          setDrawer({ kind: "closed" });
          setConvertOpen(false);
          setRejectOpen(false);
        }}
      >
        {activeQuote ? (
          <div className="drawer-view">
            <div className="drawer-view__body order-drawer">
              {viewAlert ? (
                <div
                  role="alert"
                  className="sales-alert"
                  data-testid="quote-view-alert"
                >
                  {viewAlert}
                </div>
              ) : null}

              {activeQuote.convertedOrderId ? (
                <div
                  className="sales-alert sales-alert--ok"
                  data-testid="quote-converted-banner"
                >
                  {labelFor("quotation_state", "converted")} ·{" "}
                  <Link
                    to={`/sales?open=${activeQuote.convertedOrderId}`}
                    className="sales-inline-link"
                    data-testid="quote-open-converted-order"
                  >
                    Mở {labelFor("entity", "sales_order").toLowerCase()} →
                  </Link>
                </div>
              ) : null}

              {!isMobile &&
              convertOpen &&
              activeQuote.effectiveState === "priced" ? (
                <Form
                  id={convertFormId}
                  method="post"
                  className="quote-v1-stack"
                  data-testid="quote-convert-form"
                >
                  <input type="hidden" name="intent" value="convert-quote" />
                  <input type="hidden" name="id" value={activeQuote.id} />
                  <input
                    type="hidden"
                    name="payload"
                    value={buildConvertPayload(
                      activeQuote,
                      convertQty,
                      convertBrand,
                    )}
                  />

                  <div className="quote-cockpit">
                    <div className="quote-cockpit__row">
                      <span className="quote-cockpit__label">Tên hàng:</span>
                      <span className="quote-cockpit__value">
                        {activeQuote.lines
                          .map((entry) => entry.productName)
                          .join(", ")}
                      </span>
                    </div>
                    <div className="quote-cockpit__row">
                      <span className="quote-cockpit__label">
                        {labelFor("entity", "customer")}:
                      </span>
                      <span className="quote-cockpit__value">
                        {activeQuote.customer.name}
                      </span>
                    </div>
                    {activeQuote.lines[0]?.unitPrice ? (
                      <div className="quote-cockpit__row">
                        <span className="quote-cockpit__label">
                          {labelFor("field", "unit_price")}:
                        </span>
                        <span className="quote-cockpit__value num">
                          {formatAmount(activeQuote.lines[0].unitPrice)}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {isBulkQuote ? (
                    <div className="quote-line-input-row">
                      <label className="inline-row">
                        <span className="inline-row__label">Thương hiệu</span>
                        <InlineField>
                          <input
                            type="text"
                            aria-label="Thương hiệu đơn hàng"
                            data-testid="quote-convert-brand"
                            className="inline-field__input"
                            placeholder={labelFor("entity", "brand")}
                            list={
                              activeCustomer && activeCustomer.brands.length > 0
                                ? brandListId
                                : undefined
                            }
                            value={convertBrand}
                            onChange={(event) =>
                              setConvertBrand(event.target.value)
                            }
                          />
                        </InlineField>
                      </label>
                      {activeCustomer && activeCustomer.brands.length > 0 ? (
                        <datalist id={brandListId}>
                          {activeCustomer.brands.map((brand) => (
                            <option key={brand} value={brand} />
                          ))}
                        </datalist>
                      ) : null}
                    </div>
                  ) : null}

                  {activeQuote.lines.map((line, index) => (
                    <div key={line.id} className="quote-line-input-row">
                      {activeQuote.lines.length > 1 ? (
                        <span className="quote-line-input-row__name">
                          {line.productName}
                        </span>
                      ) : null}
                      <label className="field quote-inline-unit--flex">
                        <span className="field__label">
                          {`Số lượng đặt ${line.productName}`}
                        </span>
                        <InlineField
                          suffix={GROUP_UNIT[activeQuote.productGroup]}
                        >
                          <input
                            type="text"
                            inputMode={
                              allowsDecimalQuantity(activeQuote.productGroup)
                                ? "decimal"
                                : "numeric"
                            }
                            aria-label={`Số lượng đặt ${line.productName}`}
                            data-testid={`quote-convert-qty-${index}`}
                            className="inline-field__input num"
                            placeholder={`MOQ ${line.moq ?? line.quantity}`}
                            value={formatGroupedInput(
                              convertQty[line.id] ??
                                String(line.moq ?? line.quantity),
                              allowsDecimalQuantity(activeQuote.productGroup),
                            )}
                            onChange={(event) =>
                              setConvertQty({
                                ...convertQty,
                                [line.id]: parseGroupedInput(
                                  event.target.value,
                                  allowsDecimalQuantity(
                                    activeQuote.productGroup,
                                  ),
                                ),
                              })
                            }
                          />
                        </InlineField>
                      </label>
                    </div>
                  ))}
                </Form>
              ) : (
                <>
                  <QuotationSpecCockpit
                    quote={activeQuote}
                    offcutHints={offcutHints}
                    hideLines={
                      activeQuote.effectiveState === "pending_price" &&
                      allowPriceOrReject
                    }
                  />

                  {activeQuote.effectiveState === "pending_price" &&
                  allowPriceOrReject ? (
                    <QuotationPricingPanel
                      quote={activeQuote}
                      priceInputs={priceInputs}
                      cylQtyInput={cylQtyInput}
                      cylPriceInput={cylPriceInput}
                      plateFeeInput={plateFeeInput}
                      rejectOpen={rejectOpen}
                      rejectReason={rejectReason}
                      formId={priceFormId}
                      payload={buildPricePayload(
                        activeQuote,
                        priceInputs,
                        cylQtyInput,
                        cylPriceInput,
                        plateFeeInput,
                      )}
                      onPriceChange={(lineId, patch) =>
                        setPriceInputs((prev) => ({
                          ...prev,
                          [lineId]: {
                            unitPrice:
                              patch.unitPrice ?? prev[lineId]?.unitPrice ?? "",
                            moq: patch.moq ?? prev[lineId]?.moq ?? "",
                          },
                        }))
                      }
                      onCylQtyChange={setCylQtyInput}
                      onCylPriceChange={setCylPriceInput}
                      onPlateFeeChange={setPlateFeeInput}
                      onRejectReasonChange={setRejectReason}
                    />
                  ) : (
                    <QuotationPriceBreakdown quote={activeQuote} />
                  )}

                  {activeQuote.note ? (
                    <div className="quote-note-display">
                      <span className="sales-hint">Ghi chú: </span>
                      <span>{activeQuote.note}</span>
                    </div>
                  ) : null}

                  {rejectOpen && activeQuote.effectiveState === "priced" ? (
                    <label className="inline-row">
                      <span className="inline-row__label">
                        {labelFor("field", "rejection_reason")}
                      </span>
                      <InlineField invalid>
                        <input
                          type="text"
                          aria-label={labelFor("field", "rejection_reason")}
                          data-testid="quote-reject-reason"
                          className="inline-field__input"
                          placeholder="Nhập lý do khách từ chối..."
                          value={rejectReason}
                          onChange={(event) =>
                            setRejectReason(event.target.value)
                          }
                        />
                      </InlineField>
                    </label>
                  ) : null}

                  <details className="sales-details">
                    <summary className="sales-details__title">
                      Lịch sử sửa ({activeHistory.length})
                    </summary>
                    <ChangeLog history={activeHistory} />
                  </details>
                </>
              )}
            </div>

            {!isMobile &&
            convertOpen &&
            activeQuote.effectiveState === "priced" ? (
              <div className="drawer-footer drawer-footer--between">
                <button
                  type="button"
                  className="button button--ghost"
                  disabled={pending}
                  onClick={() => setConvertOpen(false)}
                >
                  ← Quay lại
                </button>
                <button
                  type="submit"
                  form={convertFormId}
                  data-testid="quote-convert-submit"
                  className="button button--primary"
                  disabled={pending}
                >
                  ✓ Xác nhận chuyển đơn
                </button>
              </div>
            ) : (
              (() => {
                const canCancelQuote =
                  (activeQuote.effectiveState === "pending_price" ||
                    activeQuote.effectiveState === "priced") &&
                  allowDeclineOrCancel;
                const canStartReject =
                  ((activeQuote.effectiveState === "pending_price" &&
                    allowPriceOrReject) ||
                    (activeQuote.effectiveState === "priced" &&
                      allowDeclineOrCancel)) &&
                  !rejectOpen;
                const hasLeft = canCancelQuote || canStartReject || rejectOpen;
                const canEditQuote =
                  activeQuote.effectiveState === "pending_price" && allowCreate;
                const canPriceQuote =
                  activeQuote.effectiveState === "pending_price" &&
                  allowPriceOrReject &&
                  !rejectOpen;
                const canConvertQuote =
                  activeQuote.effectiveState === "priced" &&
                  allowConvert &&
                  !rejectOpen;
                const hasRight =
                  canEditQuote || canPriceQuote || canConvertQuote;
                if (!hasLeft && !hasRight) return null;
                return (
                  <div className="drawer-footer drawer-footer--between">
                    {hasLeft ? (
                      <div className="drawer-footer__left">
                        {canCancelQuote ? (
                          <Form method="post">
                            <input
                              type="hidden"
                              name="intent"
                              value="cancel-quote"
                            />
                            <input
                              type="hidden"
                              name="id"
                              value={activeQuote.id}
                            />
                            <input
                              type="hidden"
                              name="reason"
                              value="Hủy phiếu xin giá"
                            />
                            <button
                              type="submit"
                              data-testid="quote-cancel-btn"
                              className="button button--danger"
                              disabled={pending}
                            >
                              {labelFor("action", "cancel_voucher")}
                            </button>
                          </Form>
                        ) : null}

                        {canStartReject ? (
                          <button
                            type="button"
                            data-testid="quote-reject-open"
                            className="button button--ghost"
                            onClick={() => setRejectOpen(true)}
                          >
                            {labelFor("quotation_state", "rejected")}
                          </button>
                        ) : null}

                        {rejectOpen ? (
                          <>
                            <Form method="post">
                              <input
                                type="hidden"
                                name="intent"
                                value="reject-quote"
                              />
                              <input
                                type="hidden"
                                name="id"
                                value={activeQuote.id}
                              />
                              <input
                                type="hidden"
                                name="reason"
                                value={rejectReason}
                              />
                              <button
                                type="submit"
                                data-testid="quote-reject-submit"
                                className="button button--danger"
                                disabled={pending}
                              >
                                Xác nhận từ chối
                              </button>
                            </Form>
                            <button
                              type="button"
                              className="button button--ghost"
                              onClick={() => {
                                setRejectOpen(false);
                                setRejectReason("");
                              }}
                            >
                              Quay lại
                            </button>
                          </>
                        ) : null}
                      </div>
                    ) : null}

                    {hasRight ? (
                      <div className="drawer-footer__actions">
                        {canEditQuote ? (
                          <button
                            type="button"
                            data-testid="quote-edit-open"
                            className={
                              canPriceQuote
                                ? "button button--secondary"
                                : "button button--primary"
                            }
                            onClick={() => {
                              setDraft(quoteDraftFromView(activeQuote));
                              setDrawer({
                                kind: "edit",
                                quoteId: activeQuote.id,
                              });
                            }}
                          >
                            Sửa
                          </button>
                        ) : null}

                        {canPriceQuote ? (
                          <button
                            type="submit"
                            form={priceFormId}
                            data-testid="quote-price-submit"
                            className="button button--primary"
                            disabled={pending}
                          >
                            ✓ Duyệt giá
                          </button>
                        ) : null}

                        {canConvertQuote ? (
                          <button
                            type="button"
                            data-testid="quote-convert-open"
                            className="button button--primary"
                            onClick={() => setConvertOpen(true)}
                          >
                            Chuyển thành đơn hàng →
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })()
            )}
          </div>
        ) : null}
      </Drawer>
      <PdfPreviewModal
        state={pdfPreview.state}
        onClose={pdfPreview.close}
        onDownload={pdfPreview.download}
        onPrint={pdfPreview.print}
      />
    </div>
  );
}
