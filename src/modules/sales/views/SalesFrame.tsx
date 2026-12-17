import { PeriodChips } from "../../platform/public.ts";
import {
  Fragment,
  useRef,
  useState,
  type ClipboardEvent,
  type ReactNode,
} from "react";
import { useNavigation, useSearchParams, useSubmit } from "react-router";

import type { Role } from "../../access/public.ts";
import { hasBrandInName } from "../../catalog/public.ts";
import {
  CatalogTable,
  ChangeLog,
  Drawer,
  ExportCsvButton,
  formatTableMoney,
  Modal,
  Pagination,
  PdfPreviewModal,
  pillClassName,
  formatNumber,
  SearchField,
  SmartDate,
  useIsMobile,
  usePdfPreview,
  useTablePage,
  type ChangeRecord,
} from "../../platform/public.ts";
import type { OrderView, ProductGroup } from "../model/order.ts";
import { salesCsvColumns } from "./csv-columns.ts";
import { labelFor } from "../../../labels/index.ts";
import { OrderActions } from "./OrderActions.tsx";
import { MobileOrderDetail } from "./MobileOrderDetail.tsx";
import { OrderEdit, OrderFormBody } from "./OrderEdit.tsx";
import {
  DesignUploadFrame,
  designFileUrl,
  isDesignPdf,
  useDesignUpload,
} from "./MediaThumb.tsx";
import {
  OrderWorkspacePanel,
  type DrawerSubView,
} from "./OrderWorkspacePanel.tsx";
import { orderSheetPdfSpec } from "./sales-pdf-model.ts";
import { openSalesView, type SalesViewLoader } from "./sales-view-loader.ts";
import { ToolChargeDrawer } from "./ToolChargeDrawer.tsx";
import {
  FACE_LABEL,
  SALES_TABS,
  canCreateOrder,
  draftFromOrder,
  drawerMoney,
  emptyDraft,
  formatAmount,
  frameAlert,
  listLineWindow,
  placeOrder,
  projectOrders,
  quantityLabel,
  viewActions,
  type CreateDraft,
  type EditDraft,
  type FrameAlert,
  type FrameDrawer,
  type OrderRowView,
  type SalesTab,
} from "./frame.ts";
import {
  DEFAULT_SALES_TAB,
  nextSalesParams,
  readSalesQuery,
  readSalesTab,
} from "./sales-frame-url.ts";
import {
  CHILD_LABEL,
  ORDER_TYPE_LABEL,
  PAYMENT_LABEL,
  ROUTE_LABEL,
} from "./labels.ts";
import type { SalesActionData } from "./sales-action.ts";
import type {
  OptionCustomer,
  OptionProduct,
  OrderWorkspaceBody,
} from "./types.ts";

function OrderHeaderMeta({ order }: { order: OrderView }) {
  const parts: ReactNode[] = [];
  if (order.orderType) {
    parts.push(
      <span
        key="order-type"
        className={`order-type-text order-type-text--${order.orderType}`}
      >
        {ORDER_TYPE_LABEL[order.orderType]}
      </span>,
    );
  }
  if (order.route) {
    parts.push(<span key="route">{ROUTE_LABEL[order.route]}</span>);
  }
  if (order.paymentMode !== "prepaid") {
    parts.push(
      <span key="payment-mode">{PAYMENT_LABEL[order.paymentMode]}</span>,
    );
  }
  if (order.salesperson) {
    parts.push(<span key="salesperson">{order.salesperson}</span>);
  }
  if (parts.length === 0) return null;
  return (
    <div className="order-drawer-meta" data-testid="sales-view-meta">
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 ? (
            <span className="order-drawer-meta__sep" aria-hidden="true">
              ·
            </span>
          ) : null}
          {part}
        </Fragment>
      ))}
    </div>
  );
}

function AlertBox({ alert }: { alert: FrameAlert }) {
  return (
    <div role="alert" className="sales-alert" data-testid="sales-alert">
      <p>{alert.text}</p>
      {alert.children && alert.children.length > 0 ? (
        <ul>
          {alert.children.map((child, index) => (
            <li key={`${child.kind}-${child.id ?? index}`}>
              {CHILD_LABEL[child.kind] ?? child.kind}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function clipboardFile(data: DataTransfer | null): File | null {
  if (data === null) return null;
  for (const item of Array.from(data.items)) {
    if (item.kind !== "file") continue;
    if (!item.type.startsWith("image/") && item.type !== "application/pdf")
      continue;
    const file = item.getAsFile();
    if (file) return file;
  }
  return null;
}

function SalesExport({ rows }: { rows: readonly OrderRowView[] }) {
  return (
    <ExportCsvButton
      testId="export-sales-csv"
      filename="don-hang.csv"
      rows={rows}
      columns={salesCsvColumns}
    />
  );
}

export function SalesFrame({
  orders,
  customers,
  products,
  actionData,
  actions,
  role,
  initialOrderId = null,
  initialWorkspace = null,
  initialHistory = null,
}: {
  orders: OrderView[];
  customers: OptionCustomer[];
  products: OptionProduct[];
  actionData: SalesActionData | undefined;
  actions: string[];
  role: Role;
  initialOrderId?: string | null;
  initialWorkspace?: OrderWorkspaceBody | null;
  initialHistory?: ChangeRecord[] | null;
}) {
  const navigation = useNavigation();
  const isMobile = useIsMobile();
  const pending = navigation.state !== "idle";
  const confirmPending =
    navigation.state !== "idle" &&
    navigation.formData?.get("intent") === "confirm";
  const allowCreate = canCreateOrder(actions);

  const [params, setParams] = useSearchParams();
  const [postTab, setPostTab] = useState<{ at: string; tab: SalesTab } | null>(
    null,
  );
  const [queryDraft, setQueryDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const fallbackTab = (() => {
    if (!initialOrderId) return DEFAULT_SALES_TAB;
    const found = orders.find((entry) => entry.id === initialOrderId);
    return found ? placeOrder(found).tab : DEFAULT_SALES_TAB;
  })();
  const urlTab: SalesTab =
    params.get("tab") === null ? fallbackTab : readSalesTab(params);
  const tab: SalesTab =
    postTab !== null && postTab.at === params.toString() ? postTab.tab : urlTab;
  const query = queryDraft ?? readSalesQuery(params);

  if (queryDraft !== null && queryDraft === readSalesQuery(params)) {
    draftRef.current = null;
    setQueryDraft(null);
  }

  function commitDraft(): void {
    const draft = draftRef.current;
    if (draft === null) return;
    const target = navigation.state === "idle" ? null : navigation.location;
    const base = new URLSearchParams(target?.search ?? params.toString());
    const next = nextSalesParams(base, { query: draft, page: 1 });
    if (next.toString() !== base.toString()) setParams(next, { replace: true });
  }

  function stageQuery(next: string): void {
    draftRef.current = next;
    setQueryDraft(next);
  }

  function commitOnEnter(event: { key: string }): void {
    if (event.key === "Enter") commitDraft();
  }
  const [drawer, setDrawer] = useState<FrameDrawer>(() =>
    initialOrderId
      ? { kind: "view", orderId: initialOrderId }
      : { kind: "closed" },
  );
  const [subView, setSubView] = useState<DrawerSubView>(null);
  const [createDraft, setCreateDraft] = useState<CreateDraft>(() =>
    emptyDraft(),
  );
  const [createGroup, setCreateGroup] = useState<ProductGroup | null>(null);
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [zoomKey, setZoomKey] = useState<string | null>(null);
  const submit = useSubmit();
  const activeOrderRef = useRef<OrderView | null>(null);
  const {
    uploading: uploadingDesign,
    uploadError: uploadDesignError,
    handleFile: handleViewDesignFile,
  } = useDesignUpload((key) => {
    const order = activeOrderRef.current;
    if (order === null) return;
    const data = new FormData();
    data.set("intent", "design");
    data.set("id", order.id);
    data.set("orderId", order.id);
    data.set("key", key);
    submit(data, { method: "post" });
  });
  const createDesignUpload = useDesignUpload((key) => {
    setCreateDraft((current) => ({ ...current, designFileKey: key }));
  });
  const editDesignUpload = useDesignUpload((key) => {
    setEditDraft((current) =>
      current === null ? null : { ...current, designFileKey: key },
    );
  });

  const [workspaceState, setWorkspaceState] = useState<{
    orderId: string;
    data: OrderWorkspaceBody;
  } | null>(() =>
    initialOrderId && initialWorkspace
      ? { orderId: initialOrderId, data: initialWorkspace }
      : null,
  );
  const [historyState, setHistoryState] = useState<{
    orderId: string;
    entries: ChangeRecord[];
  } | null>(() =>
    initialOrderId && initialHistory
      ? { orderId: initialOrderId, entries: initialHistory }
      : null,
  );
  const [receiptToggle, setReceiptToggle] = useState<{
    orderId: string;
    open: boolean;
  } | null>(null);
  const pdfPreview = usePdfPreview();
  const [prevAction, setPrevAction] = useState<SalesActionData | undefined>(
    actionData,
  );
  const viewSeq = useRef(0);

  function go(
    patch: { tab?: SalesTab; query?: string; page?: number },
    opts?: { replace?: boolean },
  ): void {
    setPostTab(null);
    const draft = draftRef.current;
    const target = navigation.state === "idle" ? null : navigation.location;
    const base = new URLSearchParams(target?.search ?? params.toString());
    const fullPatch = draft === null ? patch : { ...patch, query: draft };
    const next = nextSalesParams(base, fullPatch);
    if (next.toString() !== base.toString()) setParams(next, opts);
  }

  if (actionData !== prevAction) {
    setPrevAction(actionData);
    if (actionData && actionData.status < 400 && !actionData.error) {
      if (actionData.intent === "cancel-draft") {
        setDrawer({ kind: "closed" });
        setSubView(null);
      } else if (actionData.intent === "create" && actionData.orderId !== "") {
        setDrawer({ kind: "view", orderId: actionData.orderId });
        setPostTab({ at: params.toString(), tab: "pending" });
        setSubView(null);
        setCreateDraft(emptyDraft());
        setCreateGroup(null);
      } else if (actionData.intent === "edit" && actionData.orderId !== "") {
        setDrawer({ kind: "view", orderId: actionData.orderId });
        setEditDraft(null);
        setSubView(null);
      } else if (actionData.intent === "confirm" && actionData.orderId !== "") {
        setPostTab({ at: params.toString(), tab: "active" });
        setSubView(null);
      } else if (
        actionData.intent === "record-pt" ||
        actionData.intent === "allocate-pt" ||
        actionData.intent === "approve-pt" ||
        actionData.intent === "edit-pt" ||
        actionData.intent === "cancel-pt" ||
        actionData.intent === "unlink-pt"
      ) {
        setSubView(null);
      }
      if (actionData.workspace) {
        setWorkspaceState({
          orderId: actionData.workspace.order.id,
          data: actionData.workspace,
        });
      }
      if (actionData.history) {
        setHistoryState({
          orderId: actionData.orderId,
          entries: actionData.history,
        });
      }
    }
  }

  const confirmedOrder =
    actionData !== undefined &&
    actionData.status < 400 &&
    !actionData.error &&
    actionData.order !== undefined
      ? actionData.order
      : null;
  const displayOrders =
    confirmedOrder === null
      ? orders
      : orders.some((entry) => entry.id === confirmedOrder.id)
        ? orders.map((entry) =>
            entry.id === confirmedOrder.id ? confirmedOrder : entry,
          )
        : [...orders, confirmedOrder];

  const loader: SalesViewLoader = {
    orders: displayOrders,
    viewSeq,
    setDrawer,
    setSubView,
    setZoomKey,
    setWorkspaceState,
    setHistoryState,
  };

  const allRows = projectOrders(displayOrders, query);
  const rows = allRows.filter((row) => row.tab === tab);
  const showStatus = tab === "pending" || tab === "active";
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

  const activeOrder =
    drawer.kind === "view" || drawer.kind === "edit"
      ? (displayOrders.find((entry) => entry.id === drawer.orderId) ?? null)
      : null;
  activeOrderRef.current = activeOrder;
  const activeDesignEditable =
    activeOrder !== null &&
    activeOrder.printed &&
    viewActions(activeOrder, actions).design;
  const activeAlert = frameAlert(actionData, drawer);
  const placedActive = activeOrder ? placeOrder(activeOrder) : null;
  const activeWorkspace =
    activeOrder && workspaceState?.orderId === activeOrder.id
      ? workspaceState.data
      : null;
  const activeHistory =
    activeOrder && historyState?.orderId === activeOrder.id
      ? historyState.entries
      : [];
  const canCollectActive =
    activeOrder !== null &&
    activeWorkspace !== null &&
    activeOrder.state !== "cancel" &&
    (activeWorkspace.permissions.canRecordReceipt ||
      (activeWorkspace.permissions.canAllocateAdvance &&
        activeWorkspace.unallocatedReceipts.length > 0)) &&
    (activeOrder.state === "draft"
      ? activeOrder.orderPaid < activeOrder.orderTotal
      : activeOrder.orderReceivable > 0);
  const receiptOpen =
    activeOrder !== null && receiptToggle?.orderId === activeOrder.id
      ? receiptToggle.open
      : placedActive?.face === "pending_deposit";

  function handlePaste(event: ClipboardEvent<HTMLDivElement>): void {
    const file = clipboardFile(event.clipboardData);
    if (file === null) return;
    if (drawer.kind === "view" && activeDesignEditable) {
      event.preventDefault();
      void handleViewDesignFile(file);
    } else if (drawer.kind === "create") {
      event.preventDefault();
      void createDesignUpload.handleFile(file);
    } else if (drawer.kind === "edit" && editDraft !== null) {
      event.preventDefault();
      void editDesignUpload.handleFile(file);
    }
  }

  return (
    <div className="page page--sales" onPaste={handlePaste}>
      <div className="catalog-toolbar">
        <h1 className="page__title sr-only" data-testid="sales-title">
          {labelFor("screen", "sales")}
        </h1>
        <div className="tabs" role="tablist" aria-label="Trạng thái đơn hàng">
          {SALES_TABS.map((item) => (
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
              testId="sales-search"
              searchLabel="Tìm đơn hàng"
              placeholder={labelFor("field", "search_hint")}
              query={query}
              onQuery={stageQuery}
            />
          </div>
          {allowCreate && !isMobile ? (
            <button
              type="button"
              data-testid="sales-create-open"
              className="button button--primary"
              onClick={() => {
                setCreateDraft(emptyDraft());
                setCreateGroup(null);
                setDrawer({ kind: "create" });
              }}
            >
              Tạo đơn hàng
            </button>
          ) : null}
          {isMobile ? null : <SalesExport rows={rows} />}
        </div>
      </div>

      <section className="catalog-section">
        <CatalogTable
          testId="sales-table"
          wrapRef={wrapRef}
          wrapClassName="sales-table-wrap"
          padY={padY}
          total={rows.length}
          colgroup={
            showStatus ? (
              <colgroup>
                <col style={{ width: "7%" }} />
                <col style={{ width: "26%" }} />
                <col style={{ width: "11%" }} />
                <col style={{ width: "14%" }} />
                <col style={{ width: "10%" }} />
                <col style={{ width: "11%" }} />
                <col style={{ width: "10%" }} />
                <col style={{ width: "11%" }} />
              </colgroup>
            ) : (
              <colgroup>
                <col style={{ width: "7%" }} />
                <col style={{ width: "30%" }} />
                <col style={{ width: "12%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "11%" }} />
                <col style={{ width: "12%" }} />
                <col style={{ width: "12%" }} />
              </colgroup>
            )
          }
          headers={[
            <th scope="col" key="date">
              {labelFor("field", "date")}
            </th>,
            <th scope="col" key="product">
              {labelFor("entity", "product")}
            </th>,
            <th scope="col" key="quantity" className="num">
              {labelFor("field", "quantity")}
            </th>,
            <th scope="col" key="customer">
              {labelFor("entity", "customer")}
            </th>,
            <th scope="col" key="salesperson">
              {labelFor("entity", "employee")}
            </th>,
            <th scope="col" key="amount-to-collect" className="num">
              {labelFor("money", "goods_amount")}
            </th>,
            <th scope="col" key="order-paid" className="num">
              {labelFor("money", "order_paid")}
            </th>,
            ...(showStatus
              ? [
                  <th scope="col" key="status">
                    {labelFor("field", "status")}
                  </th>,
                ]
              : []),
          ]}
        >
          {visibleRows.map((row) => {
            const totalText = formatTableMoney(row.amountToCollectValue);
            const paidText = formatTableMoney(row.orderPaidValue);
            const { visible, hiddenCount } = listLineWindow(row.lines);
            return (
              <tr
                key={row.id}
                className="catalog-table__row"
                data-testid={`sales-row-${row.code}`}
                onClick={() => {
                  if (isMobile) {
                    setDrawer({ kind: "view", orderId: row.id });
                    setSubView(null);
                    setZoomKey(null);
                    return;
                  }
                  void openSalesView(loader, row.id);
                }}
              >
                <td className="cell-muted sales-cell-top">
                  <SmartDate at={row.createdAt} />
                </td>
                <td
                  className="sales-cell-top"
                  title={row.lines.map((line) => line.name).join(", ")}
                >
                  {visible.length === 0 ? (
                    <div className="sales-list-line sales-list-line--name">
                      <span className="cell-faint">—</span>
                    </div>
                  ) : (
                    visible.map((line, index) => (
                      <div
                        key={index}
                        className="sales-list-line sales-list-line--name"
                      >
                        {line.brandLabel !== null ? (
                          <span className="sales-brand-badge">
                            {line.brandLabel}
                          </span>
                        ) : null}
                        <span className="sales-product-name">{line.name}</span>
                      </div>
                    ))
                  )}
                  {hiddenCount > 0 ? (
                    <div className="sales-list-line sales-list-line--more">
                      +{hiddenCount} mẫu khác
                    </div>
                  ) : null}
                </td>
                <td className="num sales-cell-top">
                  {visible.length === 0 ? (
                    <div className="sales-list-line sales-list-line--qty">
                      <span className="cell-faint">—</span>
                    </div>
                  ) : (
                    visible.map((line, index) => (
                      <div
                        key={index}
                        className="sales-list-line sales-list-line--qty"
                      >
                        {line.quantityLabel}
                      </div>
                    ))
                  )}
                  {hiddenCount > 0 ? (
                    <div
                      className="sales-list-line sales-list-line--qty"
                      aria-hidden="true"
                    >
                      {" "}
                    </div>
                  ) : null}
                </td>
                <td
                  className="cell-primary sales-cell-top"
                  title={row.customerName}
                >
                  {row.customerName}
                </td>
                <td
                  className="sales-cell-top"
                  title={
                    row.salespersonName === "—"
                      ? undefined
                      : row.salespersonName
                  }
                >
                  {row.salespersonName === "—" ? (
                    <span className="cell-faint">—</span>
                  ) : (
                    row.salespersonName
                  )}
                </td>
                <td className="num sales-cell-top">
                  {totalText === null ? (
                    <span className="cell-faint">—</span>
                  ) : (
                    totalText
                  )}
                </td>
                <td className="num sales-cell-top">
                  {paidText === null ? (
                    <span className="cell-faint">—</span>
                  ) : (
                    paidText
                  )}
                </td>
                {showStatus ? (
                  <td className="sales-cell-top">
                    <span className={pillClassName(row.statusKey)}>
                      {row.faceLabel}
                    </span>
                  </td>
                ) : null}
              </tr>
            );
          })}
        </CatalogTable>
        <Pagination
          safePage={safePage}
          pageCount={pageCount}
          pageItems={pageItems}
          onPageChange={setPage}
          testId="sales-pagination"
        />
      </section>

      <Drawer
        isOpen={drawer.kind === "create" && !isMobile}
        title="Tạo đơn hàng"
        onClose={() => setDrawer({ kind: "closed" })}
      >
        <OrderFormBody
          mode="create"
          role={role}
          draft={createDraft}
          customers={customers}
          products={products}
          selectedGroup={createGroup}
          onSelectGroup={setCreateGroup}
          onDraft={(next) => {
            if (!("orderId" in next)) setCreateDraft(next);
          }}
          alert={activeAlert}
          pending={pending}
          designUploading={createDesignUpload.uploading}
          designUploadError={createDesignUpload.uploadError}
          onDesignUpload={(file) => {
            void createDesignUpload.handleFile(file);
          }}
          onCancel={() => setDrawer({ kind: "closed" })}
        />
      </Drawer>

      <Drawer
        isOpen={
          !isMobile &&
          drawer.kind === "edit" &&
          activeOrder !== null &&
          editDraft !== null
        }
        title={
          activeOrder ? `Sửa · ${activeOrder.customer.name}` : "Sửa đơn hàng"
        }
        onClose={() => {
          if (activeOrder) setDrawer({ kind: "view", orderId: activeOrder.id });
          else setDrawer({ kind: "closed" });
        }}
      >
        {editDraft !== null ? (
          <OrderEdit
            role={role}
            draft={editDraft}
            customers={customers}
            products={products}
            alert={activeAlert}
            pending={pending}
            designUploading={editDesignUpload.uploading}
            designUploadError={editDesignUpload.uploadError}
            onDesignUpload={(file) => {
              void editDesignUpload.handleFile(file);
            }}
            onDraft={setEditDraft}
            onCancel={() => {
              if (activeOrder)
                setDrawer({ kind: "view", orderId: activeOrder.id });
            }}
          />
        ) : null}
      </Drawer>

      <Drawer
        isOpen={drawer.kind === "view" && activeOrder !== null}
        title={activeOrder ? activeOrder.customer.name : ""}
        status={
          activeOrder && placedActive ? (
            <span
              className={pillClassName(placedActive.face)}
              data-testid="sales-view-pill"
            >
              {FACE_LABEL[placedActive.face]}
            </span>
          ) : undefined
        }
        subtitle={
          activeOrder && !isMobile ? (
            <OrderHeaderMeta order={activeOrder} />
          ) : undefined
        }
        onPrint={
          activeOrder &&
          placedActive &&
          activeOrder.state !== "cancel" &&
          !isMobile
            ? () => {
                void pdfPreview.open(orderSheetPdfSpec("order", activeOrder));
              }
            : undefined
        }
        onClose={() => {
          setDrawer({ kind: "closed" });
          setSubView(null);
          setZoomKey(null);
        }}
      >
        {activeOrder ? (
          isMobile ? (
            <MobileOrderDetail
              order={activeOrder}
              onZoom={(key) => setZoomKey(key)}
            />
          ) : (
            <div className="drawer-view">
              <div className="drawer-view__body order-drawer">
                {activeAlert ? <AlertBox alert={activeAlert} /> : null}

                <table className="order-lines" data-testid="sales-view-lines">
                  <thead>
                    <tr>
                      <th scope="col">{labelFor("entity", "product")}</th>
                      <th scope="col" className="num">
                        {labelFor("field", "quantity")}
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
                    {activeOrder.lines.map((line) => (
                      <Fragment key={line.id}>
                        <tr>
                          <td className="order-line__name">
                            <div>
                              {activeOrder.needsBrand &&
                              activeOrder.brand &&
                              !hasBrandInName(
                                line.productName,
                                activeOrder.brand,
                              )
                                ? `${line.productName} · ${activeOrder.brand}`
                                : line.productName}
                            </div>
                            {line.designFileKey &&
                            line.designFileKey !== activeOrder.designFileKey ? (
                              <button
                                type="button"
                                className="sales-inline-link"
                                onClick={() => setZoomKey(line.designFileKey)}
                              >
                                {line.designFileKey}
                              </button>
                            ) : null}
                          </td>
                          <td
                            className="num"
                            data-testid={`sales-line-qty-${line.id}`}
                          >
                            {quantityLabel(
                              line.ledger.settled,
                              line.productGroup,
                            )}
                          </td>
                          <td className="num">
                            {line.unitPrice !== null
                              ? formatAmount(line.unitPrice)
                              : "—"}
                          </td>
                          <td
                            className="num"
                            data-testid={`sales-line-amount-${line.id}`}
                          >
                            {formatAmount(line.lineAmount)}
                          </td>
                        </tr>
                      </Fragment>
                    ))}
                    {activeOrder.toolAmount > 0 ? (
                      <tr
                        className="order-line--tool"
                        data-testid="sales-view-tool-row"
                      >
                        <td className="order-line__name">
                          {activeOrder.printType === "offset"
                            ? labelFor("work_tool", "plate")
                            : labelFor("entity", "print_tool")}
                        </td>
                        <td className="num">
                          {activeOrder.printType !== "offset" &&
                          activeOrder.tool.cylinderQuantity > 0
                            ? `${formatNumber(activeOrder.tool.cylinderQuantity)} trục`
                            : "—"}
                        </td>
                        <td className="num">
                          {activeOrder.printType !== "offset" &&
                          activeOrder.tool.cylinderUnitPrice > 0
                            ? formatAmount(activeOrder.tool.cylinderUnitPrice)
                            : "—"}
                        </td>
                        <td className="num">
                          {formatAmount(activeOrder.toolAmount)}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>

                <ToolChargeDrawer
                  order={activeOrder}
                  workspace={activeWorkspace}
                  pending={pending}
                />

                <div className="order-summary">
                  {activeOrder.printed ? (
                    <div className="sales-design-col">
                      <DesignUploadFrame
                        key={activeOrder.id}
                        designFileKey={activeOrder.designFileKey}
                        editable={activeDesignEditable}
                        uploading={uploadingDesign}
                        uploadError={uploadDesignError}
                        disabled={pending}
                        onFile={(file) => {
                          void handleViewDesignFile(file);
                        }}
                        onZoom={(key) => setZoomKey(key)}
                      />
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="order-pay">
                    {drawerMoney(activeOrder).map((line) => (
                      <Fragment key={line.label}>
                        <span
                          className={
                            canCollectActive &&
                            line.testId === "sales-money-receivable"
                              ? "order-pay__label sales-due-label"
                              : line.strong
                                ? "order-pay__label order-pay__total"
                                : "order-pay__label"
                          }
                        >
                          {canCollectActive &&
                          line.testId === "sales-money-receivable" ? (
                            <button
                              type="button"
                              data-testid="sales-collect-toggle"
                              className={`sales-collect-toggle${receiptOpen ? " is-open" : ""}`}
                              onClick={() =>
                                setReceiptToggle({
                                  orderId: activeOrder.id,
                                  open: !receiptOpen,
                                })
                              }
                            >
                              {receiptOpen ? "− Thu tiền" : "+ Thu tiền"}
                            </button>
                          ) : null}
                          {line.label}
                        </span>
                        <span
                          data-testid={line.testId}
                          className={
                            line.strong ? "num order-pay__total" : "num"
                          }
                        >
                          {line.value}
                        </span>
                        {line.underline ? (
                          <div className="order-pay__rule" />
                        ) : null}
                      </Fragment>
                    ))}
                  </div>
                </div>

                <OrderWorkspacePanel
                  key={`${activeOrder.id}:${activeOrder.state}:${activeOrder.orderPaid}:${activeOrder.orderReceivable}`}
                  order={activeOrder}
                  workspace={activeWorkspace}
                  subView={subView}
                  receiptOpen={receiptOpen}
                  pending={pending}
                  onSubView={setSubView}
                />

                {activeOrder.note ? (
                  <div
                    className="order-note-inline"
                    data-testid="sales-order-note"
                  >
                    <strong>Ghi chú:</strong>
                    <span>{activeOrder.note}</span>
                  </div>
                ) : null}

                <details className="sales-details">
                  <summary className="sales-details__title">
                    Lịch sử sửa ({activeHistory.length})
                  </summary>
                  <ChangeLog history={activeHistory} />
                </details>
              </div>

              <OrderActions
                order={activeOrder}
                actions={actions}
                pending={pending}
                confirmPending={confirmPending}
                onEdit={() => {
                  setEditDraft(draftFromOrder(activeOrder));
                  setDrawer({ kind: "edit", orderId: activeOrder.id });
                }}
                onPrintContract={
                  activeOrder.state !== "cancel"
                    ? () => {
                        void pdfPreview.open(
                          orderSheetPdfSpec("contract", activeOrder),
                        );
                      }
                    : undefined
                }
                onPrintPaymentRequest={
                  activeOrder.state === "sale" &&
                  activeOrder.orderReceivable > 0
                    ? () => {
                        void pdfPreview.open(
                          orderSheetPdfSpec("payment_request", activeOrder),
                        );
                      }
                    : undefined
                }
              />
            </div>
          )
        ) : null}
      </Drawer>

      {zoomKey ? (
        <Modal
          title="Xem tệp thiết kế"
          onClose={() => setZoomKey(null)}
          actions={
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setZoomKey(null)}
            >
              {labelFor("action", "close")}
            </button>
          }
        >
          <p>{zoomKey}</p>
          {isDesignPdf(zoomKey) ? (
            <a
              className="button button--secondary"
              href={designFileUrl(zoomKey)}
              target="_blank"
              rel="noreferrer"
            >
              Mở file
            </a>
          ) : (
            <img
              src={designFileUrl(zoomKey)}
              alt="Ảnh thiết kế"
              className="quote-media-preview-img"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          )}
        </Modal>
      ) : null}
      <PdfPreviewModal
        state={pdfPreview.state}
        onClose={pdfPreview.close}
        onDownload={pdfPreview.download}
        onPrint={pdfPreview.print}
      />
    </div>
  );
}
