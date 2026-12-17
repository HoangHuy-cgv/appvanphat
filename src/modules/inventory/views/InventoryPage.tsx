import { useRef, useState } from "react";
import {
  useLoaderData,
  useNavigation,
  useRevalidator,
  useSearchParams,
  type LoaderFunctionArgs,
} from "react-router";

import { labelFor } from "../../../labels/index.ts";
import { readScreenMe, ScreenRefusal } from "../../access/public.ts";
import {
  apiFetch,
  CatalogTable,
  ExportCsvButton,
  formatNumber,
  formatQuantityNumber,
  formatTableMoney,
  Pagination,
  readJson,
  SearchField,
  tryReadJson,
  useIsMobile,
  useTablePage,
} from "../../platform/public.ts";
import {
  clearOffcutFilter,
  readOffcutFilter,
  INVENTORY_PERIODS,
  VAN_PHAT_STOCK_TABS,
  resolveInventoryGroup,
  resolveInventoryPeriod,
  resolveInventoryView,
  type InventoryPeriod,
  type InventoryScope,
  type InventoryView,
  type StockGroup,
  type StockStatus,
} from "../model/inventory.ts";
import { ScrapSaleExport, ScrapSalePanel } from "./ScrapSalePanel.tsx";
import { stockBalanceCsvColumns } from "./csv-columns.ts";
import { StockCardDrawer, stockErrorLabel } from "./StockCardDrawer.tsx";
import type {
  ScrapSaleView,
  StockBalanceRow,
  StockBalanceView,
  StockCardView,
} from "./shapes.ts";

export type InventoryLoaderData =
  | { allowed: false }
  | {
      allowed: true;
      canAdjust: boolean;
      canSellScrap: boolean;
      balance: StockBalanceView;
      card: StockCardView | null;
      cardError: string | null;
      scrapSales: ScrapSaleView[];
    };

function readView(params: URLSearchParams): InventoryView {
  return resolveInventoryView(params);
}

function readPeriod(params: URLSearchParams): InventoryPeriod {
  return resolveInventoryPeriod(params);
}

function resolveGroup(
  params: URLSearchParams,
  scope: InventoryScope,
  view: InventoryView,
): StockGroup {
  return resolveInventoryGroup(params, scope, view);
}

async function loadInventory(
  request: Request,
  scope: InventoryScope,
): Promise<InventoryLoaderData> {
  const screenPath =
    scope === "blowing_machine"
      ? "/api/inventory/blowing-screen"
      : "/api/inventory/screen";
  const url = new URL(request.url);
  const query = new URLSearchParams();
  for (const key of [
    "view",
    "period",
    "group",
    "search",
    "card",
    "warehouse",
    "offcut",
    "offcuts",
    "targetWidth",
    "materials",
  ]) {
    const value = url.searchParams.get(key);
    if (value !== null) query.set(key, value);
  }
  const [me, screenResponse] = await Promise.all([
    readScreenMe("inventory"),
    apiFetch(`${screenPath}?${query.toString()}`),
  ]);
  if (me === null || !screenResponse.ok) return { allowed: false };
  const screen = await readJson<{
    balance: StockBalanceView;
    card: StockCardView | null;
    cardError: string | null;
    scrapSales: ScrapSaleView[];
  }>(screenResponse);
  return {
    allowed: true,
    canAdjust: me.actions.includes("record_stock_adjustment"),
    canSellScrap: me.actions.includes("record_scrap_sale"),
    balance: screen.balance,
    card: screen.card,
    cardError: screen.cardError,
    scrapSales: screen.scrapSales,
  };
}

export function inventoryLoader({
  request,
}: LoaderFunctionArgs): Promise<InventoryLoaderData> {
  return loadInventory(request, "van_phat");
}

export function blowingInventoryLoader({
  request,
}: LoaderFunctionArgs): Promise<InventoryLoaderData> {
  return loadInventory(request, "blowing_machine");
}

function groupLabel(group: StockGroup): string {
  if (group === "blowing_machine")
    return labelFor("accounting_unit", "blowing_machine");
  if (group === "pouch_ngcs") return labelFor("product_group", "tui_ngcs");
  return labelFor("stock_group", group);
}

function statusTone(status: StockStatus): "success" | "warning" | "danger" {
  if (status === "in_stock") return "success";
  if (status === "low_stock") return "warning";
  return "danger";
}

export default function InventoryPage() {
  return <InventoryWorkspace scope="van_phat" />;
}

export function BlowingInventoryPage() {
  return <InventoryWorkspace scope="blowing_machine" />;
}

function InventoryWorkspace({ scope }: { scope: InventoryScope }) {
  const data = useLoaderData<typeof inventoryLoader>();
  const revalidator = useRevalidator();
  const isMobile = useIsMobile();
  const navigation = useNavigation();
  const [params, setParams] = useSearchParams();
  const [card, setCard] = useState<StockCardView | null>(
    data.allowed ? data.card : null,
  );
  const [cardError, setCardError] = useState<string | null>(
    data.allowed ? data.cardError : null,
  );
  const [openingCardId, setOpeningCardId] = useState<string | null>(null);
  const scrapOpener = useRef<(() => void) | null>(null);

  const isBlowing = scope === "blowing_machine";
  const period = readPeriod(params);
  const view: InventoryView = readView(params);
  const canSell = data.allowed ? data.canSellScrap : false;
  const group = resolveGroup(params, scope, view);
  const search = params.get("search") ?? "";
  const balance = data.allowed ? data.balance : null;
  const rows = balance?.rows ?? [];
  const isPlainFilm = !isBlowing && group === "plain_film";
  const offcutFilter = isPlainFilm ? readOffcutFilter(params) : null;
  const offcutsOnly = offcutFilter !== null;
  const checkboxFilter =
    navigation.location?.pathname === "/inventory"
      ? readOffcutFilter(new URLSearchParams(navigation.location.search))
      : offcutFilter;
  const targetWidth = offcutFilter?.targetWidth ?? null;
  const visibleRows = offcutsOnly ? rows.filter((row) => row.isOffcut) : rows;
  const scopedScrapSales = data.allowed
    ? data.scrapSales.filter((entry) => entry.warehouse === scope)
    : [];
  const showsTable = view === "stock" || !canSell;
  const busy = navigation.state === "loading" || openingCardId !== null;

  function setView(next: {
    view?: InventoryView;
    period?: InventoryPeriod;
    group?: StockGroup;
    search?: string;
  }) {
    const query = new URLSearchParams(params);
    query.delete("page");
    const nextView = next.view ?? view;
    const nextPeriod = next.period ?? period;
    const nextGroup = next.group ?? group;
    const nextSearch = next.search ?? search;
    if (nextView === "stock") query.delete("view");
    else query.set("view", nextView);
    if (nextPeriod === "month") query.delete("period");
    else query.set("period", nextPeriod);
    if (isBlowing || nextView === "scrap") query.delete("group");
    else if (nextGroup === "printed_film") query.delete("group");
    else query.set("group", nextGroup);
    if (isPlainFilm && (nextView !== "stock" || nextGroup !== "plain_film")) {
      clearOffcutFilter(query);
    }
    if (nextSearch.trim() === "") query.delete("search");
    else query.set("search", nextSearch);
    setParams(query, { replace: true });
  }

  async function loadCard(row: StockBalanceRow) {
    setOpeningCardId(`${row.id}|${row.warehouse}`);
    setCardError(null);
    const query = new URLSearchParams({ warehouse: row.warehouse });
    const response = await apiFetch(
      `/api/inventory/stock-card/${encodeURIComponent(row.id)}?${query.toString()}`,
    );
    if (!response.ok) {
      const body = await tryReadJson<{ error?: string }>(response);
      setCardError(body?.error ?? "unknown_error");
      setOpeningCardId(null);
      return;
    }
    const view = await readJson<StockCardView>(response);
    setCard(view);
    setOpeningCardId(null);
  }

  if (!data.allowed || balance === null) {
    return <ScreenRefusal screen="inventory" />;
  }

  async function refreshAfterAdjust(current: StockCardView) {
    revalidator.revalidate();
    const query = new URLSearchParams({ warehouse: current.warehouse });
    const response = await apiFetch(
      `/api/inventory/stock-card/${encodeURIComponent(current.item.id)}?${query.toString()}`,
    );
    if (response.ok) setCard(await readJson<StockCardView>(response));
    setOpeningCardId(null);
  }

  return (
    <div className="page page--inventory" data-testid="inventory-page">
      <div className="catalog-toolbar">
        <h1 className="page__title sr-only" data-testid="inventory-title">
          {isBlowing ? "Kho máy thổi" : labelFor("screen", "inventory")}
        </h1>
        {isBlowing ? (
          <div
            className="tabs"
            role="tablist"
            aria-label={labelFor("screen", "inventory")}
          >
            <button
              type="button"
              role="tab"
              className="tabs__tab"
              aria-selected={view === "stock"}
              data-testid="blowing-inventory-view-stock"
              onClick={() => setView({ view: "stock" })}
            >
              {labelFor("entity", "stock_balance")}
            </button>
            {data.canSellScrap ? (
              <button
                type="button"
                role="tab"
                className="tabs__tab"
                aria-selected={view === "scrap"}
                data-testid="blowing-inventory-view-scrap"
                onClick={() => setView({ view: "scrap" })}
              >
                {labelFor("stock_group", "scrap")}
              </button>
            ) : null}
          </div>
        ) : (
          <div
            className="tabs"
            role="tablist"
            aria-label={labelFor("screen", "inventory")}
          >
            {VAN_PHAT_STOCK_TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                className="tabs__tab"
                aria-selected={view === "stock" && group === id}
                data-testid={`inventory-tab-${id}`}
                onClick={() => setView({ view: "stock", group: id })}
              >
                {groupLabel(id)}
              </button>
            ))}
            <button
              type="button"
              role="tab"
              className="tabs__tab"
              aria-selected={view === "scrap"}
              data-testid="inventory-view-scrap"
              onClick={() => setView({ view: "scrap" })}
            >
              {labelFor("stock_group", "scrap")}
            </button>
          </div>
        )}
        {showsTable || (view === "scrap" && data.canSellScrap) ? (
          <div className="catalog-toolbar__actions">
            {showsTable && isPlainFilm ? (
              <label className="button button--ghost">
                <input
                  type="checkbox"
                  data-testid="inventory-offcuts-only"
                  checked={checkboxFilter !== null}
                  onChange={(event) => {
                    const query = new URLSearchParams(params);
                    query.delete("page");
                    if (event.target.checked) query.set("offcut", "1");
                    else clearOffcutFilter(query);
                    setParams(query, { replace: true });
                  }}
                />
                Cuộn dư
              </label>
            ) : null}
            {targetWidth !== null && offcutFilter ? (
              <button
                type="button"
                className="button button--ghost"
                data-testid="inventory-offcut-filter"
                aria-label="Bỏ lọc cuộn dư theo khổ và vật liệu"
                onClick={() => {
                  const query = new URLSearchParams(params);
                  clearOffcutFilter(query);
                  setParams(query, { replace: true });
                }}
              >
                ~{formatQuantityNumber(targetWidth)}mm
                {offcutFilter.materials.length > 0
                  ? ` · ${offcutFilter.materials.join("/")}`
                  : ""}
                {" ×"}
              </button>
            ) : null}
            {!isMobile && view === "scrap" && data.canSellScrap ? (
              <button
                type="button"
                className="button button--primary"
                data-testid="inventory-scrap-open"
                onClick={() => scrapOpener.current?.()}
              >
                {labelFor("field", "scrap_sale")}
              </button>
            ) : null}
            {showsTable ? (
              <div
                className="seg-group"
                role="group"
                aria-label={labelFor("field", "stock_period")}
              >
                {INVENTORY_PERIODS.map((id) => (
                  <button
                    key={id}
                    type="button"
                    className="seg-btn"
                    aria-pressed={period === id}
                    data-testid={`inventory-period-${id}`}
                    onClick={() => setView({ period: id })}
                  >
                    {labelFor("time_span", id)}
                  </button>
                ))}
              </div>
            ) : null}
            {showsTable ? (
              <SearchField
                testId="inventory-search"
                searchLabel={
                  isPlainFilm
                    ? "Tìm tên, khổ, dày"
                    : labelFor("field", "stock_search")
                }
                placeholder={
                  isPlainFilm
                    ? "Tìm tên, khổ, dày"
                    : labelFor("field", "stock_search")
                }
                query={search}
                onQuery={(value) => setView({ search: value })}
              />
            ) : null}
            {!isMobile && showsTable ? (
              <StockBalanceExport rows={visibleRows} />
            ) : null}
            {!isMobile && view === "scrap" && data.canSellScrap ? (
              <ScrapSaleExport sales={scopedScrapSales} />
            ) : null}
          </div>
        ) : null}
      </div>
      {cardError === null ? null : (
        <p
          className="strip strip--danger"
          role="alert"
          data-testid="inventory-card-error"
        >
          {stockErrorLabel(cardError)}
        </p>
      )}
      {showsTable ? (
        <StockBalanceTable
          rows={visibleRows}
          isPlainFilm={isPlainFilm}
          queryKey={`${scope}:${period}:${group}:${search}:${offcutsOnly}:${targetWidth}:${offcutFilter?.materials.join(",")}`}
          busy={busy}
          onSelectRow={(row) => {
            void loadCard(row);
          }}
        />
      ) : null}
      {view === "scrap" && data.canSellScrap ? (
        <ScrapSalePanel
          sales={scopedScrapSales}
          canSell={data.canSellScrap}
          defaultWarehouse={scope}
          bare
          openerRef={scrapOpener}
          onChanged={async () => {
            revalidator.revalidate();
          }}
        />
      ) : null}
      {card === null ? null : (
        <StockCardDrawer
          key={`${card.item.id}|${card.warehouse}`}
          card={card}
          bookQuantity={
            rows.find(
              (row) =>
                row.id === card.item.id && row.warehouse === card.warehouse,
            )?.closingQuantity ??
            card.rows[0]?.runningBalance ??
            0
          }
          canAdjust={data.canAdjust && !isMobile}
          onClose={() => {
            setCard(null);
            setCardError(null);
          }}
          onAdjusted={() => refreshAfterAdjust(card)}
        />
      )}
    </div>
  );
}

export function StockBalanceExport({ rows }: { rows: StockBalanceRow[] }) {
  return (
    <ExportCsvButton
      testId="export-inventory-csv"
      filename="ton-kho.csv"
      rows={rows}
      columns={stockBalanceCsvColumns}
    />
  );
}

function StockBalanceTable({
  rows,
  isPlainFilm,
  queryKey,
  busy,
  onSelectRow,
}: {
  rows: StockBalanceRow[];
  isPlainFilm: boolean;
  queryKey: string;
  busy: boolean;
  onSelectRow: (row: StockBalanceRow) => void;
}) {
  const page = useTablePage(rows.length, queryKey);
  const visible = rows.slice(page.start, page.start + page.pageSize);
  const headers = [
    <th scope="col" key="stock-item">
      {labelFor("field", "stock_item")}
    </th>,
    ...(isPlainFilm
      ? [
          <th scope="col" key="width-mm" className="num">
            Khổ
          </th>,
          <th scope="col" key="thickness-mic" className="num">
            Dày
          </th>,
        ]
      : []),
    <th scope="col" key="unit">
      {labelFor("field", "unit")}
    </th>,
    <th scope="col" key="opening-quantity" className="num">
      {labelFor("field", "opening_quantity")}
    </th>,
    <th scope="col" key="in-quantity" className="num">
      {labelFor("field", "in_quantity")}
    </th>,
    <th scope="col" key="out-quantity" className="num">
      {labelFor("field", "out_quantity")}
    </th>,
    <th scope="col" key="closing-quantity" className="num">
      {labelFor("field", "closing_quantity")}
    </th>,
    <th scope="col" key="incoming-quantity" className="num">
      {labelFor("field", "incoming_quantity")}
    </th>,
    <th scope="col" key="unit-price" className="num">
      {labelFor("field", "unit_price")}
    </th>,
    <th scope="col" key="closing-value" className="num">
      {labelFor("field", "closing_value")}
    </th>,
    <th scope="col" key="status" className="center">
      {labelFor("field", "status")}
    </th>,
  ];
  const colgroup = isPlainFilm ? (
    <colgroup>
      <col style={{ width: "18%" }} />
      <col style={{ width: "6.5%" }} />
      <col style={{ width: "6%" }} />
      <col style={{ width: "8.5%" }} />
      <col style={{ width: "7%" }} />
      <col style={{ width: "6%" }} />
      <col style={{ width: "6%" }} />
      <col style={{ width: "7.5%" }} />
      <col style={{ width: "7%" }} />
      <col style={{ width: "9%" }} />
      <col style={{ width: "9.5%" }} />
      <col style={{ width: "9%" }} />
    </colgroup>
  ) : (
    <colgroup>
      <col style={{ width: "18%" }} />
      <col style={{ width: "10%" }} />
      <col style={{ width: "9%" }} />
      <col style={{ width: "8%" }} />
      <col style={{ width: "8%" }} />
      <col style={{ width: "10%" }} />
      <col style={{ width: "8%" }} />
      <col style={{ width: "10%" }} />
      <col style={{ width: "10%" }} />
      <col style={{ width: "9%" }} />
    </colgroup>
  );

  return (
    <section className="catalog-section" aria-busy={busy}>
      <CatalogTable
        testId="inventory-table"
        wrapRef={page.wrapRef}
        padY={page.padY}
        total={rows.length}
        headers={headers}
        colgroup={colgroup}
      >
        {visible.map((row) => (
          <tr
            key={`${row.id}|${row.warehouse}`}
            className="catalog-table__row"
            data-testid={`inventory-row-${row.id}`}
            data-warehouse={row.warehouse}
            onClick={() => onSelectRow(row)}
          >
            <td className="cell-primary" title={row.name}>
              <span>{row.name}</span>
              {row.isOffcut ? (
                <>
                  {" "}
                  <span
                    className="pill pill--warning"
                    data-testid={`inventory-offcut-pill-${row.id}`}
                  >
                    Cuộn dư
                  </span>
                </>
              ) : null}
            </td>
            {isPlainFilm ? (
              <td className="num" data-testid={`inventory-width-${row.id}`}>
                {row.widthMm !== null && row.widthMm !== undefined ? (
                  `${formatQuantityNumber(row.widthMm)}mm`
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
            ) : null}
            {isPlainFilm ? (
              <td className="num" data-testid={`inventory-thickness-${row.id}`}>
                {row.thicknessMic !== null && row.thicknessMic !== undefined ? (
                  `${formatQuantityNumber(row.thicknessMic)}mic`
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
            ) : null}
            <td>{labelFor("unit", row.unit)}</td>
            <td className="num">{formatNumber(row.openingQuantity)}</td>
            <td className="num">{formatNumber(row.inQuantity)}</td>
            <td className="num">{formatNumber(row.outQuantity)}</td>
            <td className="num">{formatNumber(row.closingQuantity)}</td>
            <td className="num">
              {row.incomingQuantity === 0
                ? "—"
                : formatNumber(row.incomingQuantity)}
            </td>
            <td className="num">
              {formatTableMoney(row.unitPrice) ?? (
                <span className="cell-faint">—</span>
              )}
            </td>
            <td className="num">
              {formatTableMoney(row.closingValue) ?? (
                <span className="cell-faint">—</span>
              )}
            </td>
            <td className="center">
              <span className={`pill pill--${statusTone(row.status)}`}>
                {labelFor("stock_status", row.status)}
              </span>
            </td>
          </tr>
        ))}
      </CatalogTable>
      <Pagination
        safePage={page.safePage}
        pageCount={page.pageCount}
        pageItems={page.pageItems}
        onPageChange={page.setPage}
        testId="inventory-pagination"
      />
    </section>
  );
}
