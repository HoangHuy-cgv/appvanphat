import { useState } from "react";
import {
  useActionData,
  useFetcher,
  useLoaderData,
  useNavigation,
  useSearchParams,
} from "react-router";

import { ScreenRefusal } from "../../access/public.ts";
import { labelFor } from "../../../labels/index.ts";
import { SearchField, useIsMobile } from "../../platform/public.ts";
import { composeContext } from "./commands.ts";
import { BlowingDrawer } from "./blowing/Drawer.tsx";
import { BlowingExport, BlowingTable } from "./blowing/Table.tsx";
import {
  BlowingDocumentsExport,
  BlowingDocumentsTable,
  type BlowingDocTab,
} from "./blowing/DocumentsTable.tsx";
import { FilmSaleDrawer } from "./blowing/FilmSaleDrawer.tsx";
import { FilmTradeDrawer } from "./blowing/FilmTradeDrawer.tsx";
import {
  BlowingDocumentDrawer,
  CloseMonthForm,
  type BlowingDocumentKind,
} from "./blowing/DocumentForms.tsx";
import { ComposeForm } from "./compose/Form.tsx";
import {
  ictMonth,
  knownDocument,
  previousIctMonth,
  resolveBlowing,
  type ComposeDocument,
} from "./lens.ts";
import { formatDong, moneyErrorLabel } from "./labels.ts";
import { blowingAction, blowingLoader } from "./post.ts";

type BlowingPanel = BlowingDocumentKind | "close";

const PANELS = new Set<BlowingPanel>(["output", "sale", "purchase", "close"]);

function knownPanel(raw: string | null): BlowingPanel | null {
  if (raw === null) return null;
  for (const panel of PANELS) {
    if (raw === panel) return panel;
  }
  return null;
}

const DOC_TABS: readonly {
  id: BlowingDocTab;
  label: string;
  testId: string;
}[] = [
  {
    id: "all",
    label: labelFor("time_span", "all"),
    testId: "blowing-doc-tab-all",
  },
  { id: "output", label: "Sản lượng", testId: "blowing-doc-tab-output" },
  {
    id: "sale",
    label: labelFor("action", "create_film_sale"),
    testId: "blowing-doc-tab-sale",
  },
  {
    id: "purchase",
    label: labelFor("action", "record_film_purchase"),
    testId: "blowing-doc-tab-purchase",
  },
];

export function BlowingCashPage() {
  return (
    <>
      <title>{labelFor("screen", "blowing_cashbook")}</title>
      <BlowingPage mode="cash" />
    </>
  );
}

export function BlowingDocumentsPage() {
  return (
    <>
      <title>{labelFor("screen", "blowing_documents")}</title>
      <BlowingPage mode="documents" />
    </>
  );
}

export default function BlowingPage({
  mode = "cash",
}: {
  mode?: "cash" | "documents";
}) {
  const desk = useLoaderData<typeof blowingLoader>();
  const actionData = useActionData<typeof blowingAction>();
  const [params, setParams] = useSearchParams();
  const navigation = useNavigation();
  const invoiceFetcher = useFetcher<typeof blowingAction>();
  const [query, setQuery] = useState("");
  const [docTab, setDocTab] = useState<BlowingDocTab>("all");
  const [sellerFilter, setSellerFilter] = useState<
    "van_phat" | "tue_nhi" | null
  >(null);
  const [statusFilter, setStatusFilter] = useState<
    "posted" | "unapproved" | null
  >(null);
  const isMobile = useIsMobile();

  if (desk.screen === "refused") {
    return <ScreenRefusal screen="blowing" />;
  }

  const submitting = navigation.state !== "idle";
  const error = actionData && "error" in actionData ? actionData.error : null;
  const toggleCommand =
    invoiceFetcher.state !== "idle"
      ? invoiceFetcher.formData?.get("command")
      : null;
  const toggleParsed: unknown =
    typeof toggleCommand === "string" ? JSON.parse(toggleCommand) : null;
  const togglingSaleId =
    toggleParsed !== null &&
    typeof toggleParsed === "object" &&
    "saleId" in toggleParsed &&
    typeof toggleParsed.saleId === "string"
      ? toggleParsed.saleId
      : null;

  function handleToggleFilmSaleInvoice(
    targetSaleId: string,
    invoiced: boolean,
    invoiceNumber?: string | null,
  ): void {
    invoiceFetcher.submit(
      {
        command: JSON.stringify({
          kind: "toggle-film-sale-invoiced",
          saleId: targetSaleId,
          invoiced,
          invoiceNumber: invoiceNumber ?? null,
        }),
      },
      { method: "post" },
    );
  }
  const monthParam = params.get("month");
  const openId = params.get("open");
  const composeParam = knownDocument(params.get("compose"));
  const panel = knownPanel(params.get("panel"));
  const saleId = params.get("sale");
  const tradeId = params.get("trade");
  const view = mode;

  const focus =
    composeParam !== null
      ? ({ mode: "compose", document: composeParam } as const)
      : openId !== null && openId !== ""
        ? ({ mode: "view", voucherId: openId } as const)
        : ({ mode: "shut" } as const);

  const now = new Date();
  const currentIctMonth = ictMonth(now);
  const prevIctMonth = previousIctMonth(currentIctMonth);
  const resolved = resolveBlowing(
    desk,
    monthParam,
    now,
    focus,
    desk.outputs.map((output) => output.month),
  );
  const pendingCount = resolved.rows.filter(
    (row) => row.state === "unapproved",
  ).length;
  const showPendingOnly = statusFilter === "unapproved" && pendingCount > 0;
  const visibleRows = showPendingOnly
    ? resolved.rows.filter((row) => row.state === "unapproved")
    : resolved.rows;
  const visibleSales =
    sellerFilter === null
      ? resolved.sales
      : resolved.sales.filter(
          (sale) => (sale.seller ?? sale.buyer) === sellerFilter,
        );
  const visibleTrades =
    sellerFilter === null
      ? desk.trades
      : desk.trades.filter((trade) =>
          trade.seller === "blowing_machine"
            ? sellerFilter === "van_phat"
            : trade.partnerId !== null && sellerFilter === "tue_nhi",
        );
  const selectedSale = resolved.sales.find((sale) => sale.id === saleId);
  const selectedTrade = desk.trades.find((trade) => trade.id === tradeId);

  function updateParams(update: (next: URLSearchParams) => void): void {
    const next = new URLSearchParams(params);
    update(next);
    setParams(next);
  }

  function handleMonth(nextMonth: string): void {
    updateParams((next) => {
      next.set("month", nextMonth);
      next.delete("page");
      next.delete("open");
      next.delete("compose");
      next.delete("panel");
      next.delete("sale");
      next.delete("trade");
    });
  }

  function handleOpen(voucherId: string): void {
    updateParams((next) => {
      next.set("open", voucherId);
      next.delete("compose");
      next.delete("panel");
      next.delete("sale");
      next.delete("trade");
    });
  }

  function handleOpenSale(id: string): void {
    updateParams((next) => {
      next.set("sale", id);
      next.delete("open");
      next.delete("compose");
      next.delete("panel");
      next.delete("trade");
    });
  }

  function handleOpenTrade(id: string): void {
    updateParams((next) => {
      next.set("trade", id);
      next.delete("open");
      next.delete("compose");
      next.delete("panel");
      next.delete("sale");
    });
  }

  function handleOpenCompose(): void {
    updateParams((next) => {
      next.set("compose", "receive");
      next.delete("open");
      next.delete("panel");
      next.delete("sale");
      next.delete("trade");
    });
  }

  function handlePanel(nextPanel: BlowingPanel): void {
    updateParams((next) => {
      next.set("panel", nextPanel);
      next.delete("open");
      next.delete("compose");
      next.delete("sale");
      next.delete("trade");
    });
  }

  function handleCloseDrawer(): void {
    updateParams((next) => {
      next.delete("open");
      next.delete("compose");
      next.delete("panel");
      next.delete("sale");
      next.delete("trade");
    });
  }

  function handleDocChange(doc: ComposeDocument): void {
    updateParams((next) => {
      next.set("compose", doc);
      next.delete("panel");
      next.delete("sale");
      next.delete("trade");
    });
  }

  return (
    <div
      className={
        view === "documents"
          ? "page money-page money-page--docs"
          : "page money-page"
      }
      data-testid="blowing-page"
    >
      <h1 className="page__title sr-only" data-testid="blowing-title">
        {view === "documents"
          ? labelFor("screen", "blowing_documents")
          : labelFor("screen", "blowing_cashbook")}
      </h1>
      {view === "cash" ? (
        <div className="catalog-toolbar">
          <div className="catalog-toolbar__actions">
            {pendingCount > 0 ? (
              <button
                type="button"
                className="money-pending-pill"
                data-testid="blowing-pending-filter"
                aria-pressed={showPendingOnly}
                onClick={() =>
                  setStatusFilter((current) =>
                    current === "unapproved" ? null : "unapproved",
                  )
                }
              >
                <span className="money-pending-pill__dot" aria-hidden="true" />
                <span>{labelFor("cash_voucher_state", "unapproved")}</span>
                <span className="money-pending-pill__count">
                  {pendingCount}
                </span>
              </button>
            ) : null}
          </div>
          <div className="catalog-toolbar__actions">
            <div className="seg-group" role="group" aria-label="Kỳ nhanh">
              <button
                type="button"
                className="seg-btn"
                data-testid="blowing-month-current"
                aria-pressed={resolved.month === currentIctMonth}
                onClick={() => handleMonth(currentIctMonth)}
              >
                Tháng này
              </button>
              <button
                type="button"
                className="seg-btn"
                data-testid="blowing-month-previous"
                aria-pressed={resolved.month === prevIctMonth}
                onClick={() => handleMonth(prevIctMonth)}
              >
                Tháng trước
              </button>
            </div>
            <div>
              <select
                className="money-month-select"
                data-testid="blowing-month"
                aria-label="Tháng"
                value={resolved.month}
                onChange={(event) => handleMonth(event.target.value)}
              >
                {resolved.months.map((month) => (
                  <option key={month} value={month}>
                    {month}
                  </option>
                ))}
              </select>
            </div>
            <SearchField
              testId="blowing-search"
              searchLabel="Tìm đối tác, mã, nội dung"
              placeholder="Tìm đối tác, mã, nội dung..."
              query={query}
              onQuery={setQuery}
            />
            {!isMobile ? (
              <>
                <BlowingExport rows={visibleRows} query={query} />
                <button
                  type="button"
                  className="button button--secondary"
                  data-testid="blowing-open-close"
                  onClick={() => handlePanel("close")}
                >
                  {labelFor("action", "close_blowing_month")}
                </button>
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="blowing-open-compose"
                  onClick={handleOpenCompose}
                >
                  {labelFor("action", "create_voucher")}
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="catalog-toolbar">
          <div className="tabs" role="tablist" aria-label="Loại chứng từ">
            {DOC_TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={docTab === item.id}
                data-testid={item.testId}
                className="tabs__tab"
                onClick={() => setDocTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="catalog-toolbar__actions">
            <div>
              <select
                className="money-month-select"
                data-testid="blowing-month"
                aria-label="Tháng"
                value={resolved.month}
                onChange={(event) => handleMonth(event.target.value)}
              >
                {resolved.months.map((month) => (
                  <option key={month} value={month}>
                    {month}
                  </option>
                ))}
              </select>
            </div>
            <SearchField
              testId="blowing-search"
              searchLabel="Tìm đối tác, mã, nội dung"
              placeholder="Tìm đối tác, mã, nội dung..."
              query={query}
              onQuery={setQuery}
            />
            <div
              className="seg-group"
              role="group"
              aria-label={labelFor("field", "film_seller")}
            >
              <button
                type="button"
                className="seg-btn"
                data-testid="blowing-seller-all"
                aria-pressed={sellerFilter === null}
                onClick={() => setSellerFilter(null)}
              >
                Tất cả
              </button>
              <button
                type="button"
                className="seg-btn"
                data-testid="blowing-seller-van-phat"
                aria-pressed={sellerFilter === "van_phat"}
                onClick={() =>
                  setSellerFilter(
                    sellerFilter === "van_phat" ? null : "van_phat",
                  )
                }
              >
                Vạn Phát
              </button>
              <button
                type="button"
                className="seg-btn"
                data-testid="blowing-seller-tue-nhi"
                aria-pressed={sellerFilter === "tue_nhi"}
                onClick={() =>
                  setSellerFilter(sellerFilter === "tue_nhi" ? null : "tue_nhi")
                }
              >
                Tuệ Nhi
              </button>
            </div>
            {!isMobile ? (
              <>
                <BlowingDocumentsExport
                  outputs={desk.outputs}
                  sales={visibleSales}
                  trades={visibleTrades}
                  docTab={docTab}
                  query={query}
                />
                <button
                  type="button"
                  className="button button--primary"
                  data-testid="blowing-open-compose-doc"
                  onClick={() =>
                    handlePanel(
                      docTab === "purchase"
                        ? "purchase"
                        : docTab === "output"
                          ? "output"
                          : "sale",
                    )
                  }
                >
                  Tạo chứng từ
                </button>
              </>
            ) : null}
          </div>
        </div>
      )}
      {view === "cash" ? (
        <div
          className="money-kpis"
          role="region"
          aria-label={labelFor("screen", "blowing")}
        >
          <div className="money-kpi money-kpi--static" data-tone="receivable">
            <span className="money-kpi__label">Doanh thu</span>
            <span className="money-kpi__value">
              {formatDong(resolved.totals.revenue)}
            </span>
          </div>
          <div className="money-kpi money-kpi--static" data-tone="payable">
            <span className="money-kpi__label">Chi phí</span>
            <span className="money-kpi__value">
              {formatDong(resolved.totals.expense)}
            </span>
          </div>
          <div
            className="money-kpi money-kpi--static"
            data-tone={resolved.totals.result < 0 ? "payable" : "accounts"}
          >
            <span className="money-kpi__label">
              {labelFor("accounting_unit", "unit_result")}
            </span>
            <span className="money-kpi__value">
              {formatDong(resolved.totals.result)}
            </span>
          </div>
          <div className="money-kpi money-kpi--static" data-tone="cashbook">
            <span className="money-kpi__label">
              {labelFor("accounting_unit", "blowing_fund")}
            </span>
            <span className="money-kpi__value">
              {formatDong(desk.board.blowing.fund)}
            </span>
          </div>
        </div>
      ) : null}
      {error !== null &&
      resolved.focus.mode === "shut" &&
      panel === null &&
      selectedSale === undefined ? (
        <p className="strip strip--danger" role="alert">
          {moneyErrorLabel(error)}
        </p>
      ) : null}
      {view === "cash" ? (
        <BlowingTable
          rows={visibleRows}
          query={query}
          month={resolved.month}
          statusFilter={statusFilter}
          onOpen={handleOpen}
        />
      ) : (
        <BlowingDocumentsTable
          outputs={desk.outputs}
          sales={visibleSales}
          trades={visibleTrades}
          month={resolved.month}
          docTab={docTab}
          sellerFilter={sellerFilter}
          query={query}
          togglingSaleId={togglingSaleId}
          onOpenSale={handleOpenSale}
          onOpenTrade={handleOpenTrade}
          onToggleSaleInvoice={handleToggleFilmSaleInvoice}
        />
      )}
      {resolved.focus.mode === "view" ? (
        <BlowingDrawer
          key={resolved.focus.row.id}
          focus={resolved.focus}
          submitting={submitting}
          error={error}
          onClose={handleCloseDrawer}
        />
      ) : null}
      {!isMobile && resolved.focus.mode === "compose" ? (
        <ComposeForm
          document={resolved.focus.document}
          ctx={composeContext(desk)}
          submitting={submitting}
          error={error}
          defaultUnit="blowing_machine"
          onClose={handleCloseDrawer}
          onDocumentChange={handleDocChange}
        />
      ) : null}
      {selectedSale !== undefined &&
      panel === null &&
      resolved.focus.mode === "shut" ? (
        <FilmSaleDrawer
          key={selectedSale.id}
          sale={selectedSale}
          submitting={submitting}
          togglingInvoice={togglingSaleId === selectedSale.id}
          error={error}
          onClose={handleCloseDrawer}
          onToggleInvoice={(invoiced, invoiceNumber) =>
            handleToggleFilmSaleInvoice(
              selectedSale.id,
              invoiced,
              invoiceNumber,
            )
          }
        />
      ) : null}
      {selectedTrade !== undefined &&
      panel === null &&
      resolved.focus.mode === "shut" ? (
        <FilmTradeDrawer
          key={selectedTrade.id}
          trade={selectedTrade}
          submitting={submitting}
          error={error}
          onClose={handleCloseDrawer}
        />
      ) : null}
      {!isMobile &&
      (panel === "sale" || panel === "purchase" || panel === "output") ? (
        <BlowingDocumentDrawer
          kind={panel}
          materials={desk.materials}
          parties={desk.parties}
          submitting={submitting}
          error={error}
          onKindChange={(next) => handlePanel(next)}
          onClose={handleCloseDrawer}
        />
      ) : null}
      {!isMobile && panel === "close" ? (
        <CloseMonthForm
          month={resolved.month}
          revenue={resolved.totals.revenue}
          cost={resolved.totals.expense}
          submitting={submitting}
          error={error}
          onClose={handleCloseDrawer}
        />
      ) : null}
    </div>
  );
}
