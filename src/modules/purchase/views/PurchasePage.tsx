import { PeriodChips } from "../../platform/public.ts";
import { periodPath } from "../../platform/public.ts";
import { useRef, useState } from "react";
import {
  useLoaderData,
  useNavigation,
  useRevalidator,
  useSearchParams,
} from "react-router";
import { labelFor } from "../../../labels/index.ts";
import {
  apiFetch,
  readJson,
  SearchField,
  tryReadJson,
  useIsMobile,
} from "../../platform/public.ts";
import { readScreenMe, ScreenRefusal, type Role } from "../../access/public.ts";
import { OrderPurchaseExport, OrderPurchaseTab } from "./OrderPurchaseTab.tsx";
import {
  nextPurchaseParams,
  readPurchaseQuery,
  readPurchaseTab,
} from "./purchase-url.ts";
import { SilkPurchaseExport, SilkPurchaseTab } from "./SilkPurchaseTab.tsx";
import { StockPurchaseExport, StockPurchaseTab } from "./StockPurchaseTab.tsx";
import { PurchaseOrderCreateDrawer } from "./PurchaseOrderCreateDrawer.tsx";
import { PurchaseOrderViewDrawer } from "./PurchaseOrderViewDrawer.tsx";
import { PurchaseReturnDrawer } from "./PurchaseReturnDrawer.tsx";
import { SilkDispatchDrawer } from "./SilkDispatchDrawer.tsx";
import { SilkJobViewDrawer } from "./SilkJobViewDrawer.tsx";
import type {
  DrawerState,
  OrderQueueNeed,
  OrderQueuePurchaseOrder,
  PurchaseBoardData,
  PurchaseOptionsData,
  PurchaseOrderView,
  PurchaseTab,
  SilkQueueOrderLine,
  SilkQueuePrintJob,
  StockUnitFilter,
} from "./types.ts";

export type PurchaseLoaderData =
  | { allowed: false }
  | {
      allowed: true;
      role: Role;
      actions: string[];
      board: PurchaseBoardData;
      options: PurchaseOptionsData;
    };

export async function purchaseLoader({
  request,
}: { request?: Request } = {}): Promise<PurchaseLoaderData> {
  const [me, screenRes] = await Promise.all([
    readScreenMe("purchase"),
    apiFetch(periodPath("/api/purchase/screen", request)),
  ]);
  if (me === null || !screenRes.ok) {
    return { allowed: false };
  }

  const screen = await readJson<PurchaseBoardData & PurchaseOptionsData>(
    screenRes,
  );

  return {
    allowed: true,
    role: me.employee.role,
    actions: me.actions,
    board: {
      orderQueue: screen.orderQueue,
      silkOrders: screen.silkOrders,
      stockOrders: screen.stockOrders,
    },
    options: {
      suppliers: screen.suppliers,
      materials: screen.materials,
    },
  };
}

export async function purchaseAction() {
  return null;
}

function findActivePo(
  board: PurchaseBoardData,
  drawer: DrawerState,
  selectedPoOverride: PurchaseOrderView | null,
): PurchaseOrderView | null {
  if (drawer.kind !== "view_order" && drawer.kind !== "return_order")
    return null;
  if (selectedPoOverride !== null && selectedPoOverride.id === drawer.orderId) {
    return selectedPoOverride;
  }
  return (
    board.orderQueue
      .filter(
        (item): item is OrderQueuePurchaseOrder =>
          item.kind === "purchase_order",
      )
      .map((item) => item.order)
      .concat(board.stockOrders)
      .find((o) => o.id === drawer.orderId) ?? null
  );
}

export default function PurchasePage() {
  const data = useLoaderData<typeof purchaseLoader>();
  const revalidator = useRevalidator();
  const navigation = useNavigation();
  const isMobile = useIsMobile();
  const [params, setParams] = useSearchParams();
  const [unitFilter, setUnitFilter] = useState<StockUnitFilter>("all");
  const [drawer, setDrawer] = useState<DrawerState>({ kind: "none" });
  const [selectedPoOverride, setSelectedPoOverride] =
    useState<PurchaseOrderView | null>(null);
  const [queryDraft, setQueryDraft] = useState<string | null>(null);
  const draftRef = useRef<string | null>(null);
  const query = queryDraft ?? readPurchaseQuery(params);
  const tab = readPurchaseTab(params);
  const [selectedSilkLineIds, setSelectedSilkLineIds] = useState<Set<string>>(
    new Set(),
  );

  function baseParams(): URLSearchParams {
    const target = navigation.state === "idle" ? null : navigation.location;
    return new URLSearchParams(target?.search ?? params.toString());
  }

  if (queryDraft !== null && queryDraft === readPurchaseQuery(params)) {
    draftRef.current = null;
    setQueryDraft(null);
  }

  function commitDraft(): void {
    const draft = draftRef.current;
    if (draft === null) return;
    const base = baseParams();
    const next = nextPurchaseParams(base, { query: draft });
    if (next.toString() !== base.toString()) setParams(next, { replace: true });
  }

  function stageQuery(next: string): void {
    draftRef.current = next;
    setQueryDraft(next);
  }

  function commitOnEnter(event: { key: string }): void {
    if (event.key === "Enter") commitDraft();
  }

  function writePurchase(
    patch: { tab?: PurchaseTab; query?: string },
    opts?: { replace?: boolean },
  ): void {
    const draft = draftRef.current;
    const base = baseParams();
    const fullPatch = draft === null ? patch : { ...patch, query: draft };
    const next = nextPurchaseParams(base, fullPatch);
    if (next.toString() !== base.toString()) setParams(next, opts);
  }

  if (!data.allowed) {
    return <ScreenRefusal screen="purchase" />;
  }

  const { board, options } = data;

  const refresh = () => {
    revalidator.revalidate();
  };

  const handleCreatePo = async (payload: {
    origin: "order" | "stock";
    salesOrderId?: string | undefined;
    supplierId: string;
    unit?: "van_phat" | "blowing_machine" | undefined;
    note?: string | undefined;
    lines: Array<{
      kind: "printed_film" | "plain_film" | "accessory" | "pouch";
      materialId?: string | null | undefined;
      salesOrderLineId?: string | null | undefined;
      quantity: number;
      unitPrice: number;
      unit?: "meter" | "kg" | "piece" | "roll" | undefined;
    }>;
  }) => {
    const res = await apiFetch("/api/purchase/orders", {
      method: "POST",
      json: payload,
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    refresh();
  };

  const handleCancelPo = async (orderId: string, reason: string) => {
    const res = await apiFetch(`/api/purchase/orders/${orderId}/cancel`, {
      method: "POST",
      json: { reason },
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    refresh();
  };

  const handleClosePoShort = async (orderId: string) => {
    const res = await apiFetch(`/api/purchase/orders/${orderId}/close-short`, {
      method: "POST",
      json: {},
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    const data = await tryReadJson<{ order?: PurchaseOrderView }>(res);
    if (data?.order) setSelectedPoOverride(data.order);
    refresh();
  };

  const handleReceivePo = async (payload: {
    orderId: string;
    lines: Array<{ lineId: string; quantity: number }>;
    note?: string;
    closeShort?: boolean;
  }) => {
    const res = await apiFetch(
      `/api/purchase/orders/${payload.orderId}/receipts`,
      {
        method: "POST",
        json: {
          lines: payload.lines,
          note: payload.note,
          closeShort: payload.closeShort,
        },
      },
    );
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    const data = await tryReadJson<{ order?: PurchaseOrderView }>(res);
    if (data?.order) setSelectedPoOverride(data.order);
    refresh();
  };

  const handleReturnPo = async (payload: {
    receiptId: string;
    reason: "wrong_spec" | "damaged" | "print_error";
    proofPhotoKey: string;
    note?: string | undefined;
    lines: Array<{ lineId: string; quantity: number }>;
    draft: boolean;
  }) => {
    const res = await apiFetch(
      `/api/purchase/receipts/${payload.receiptId}/return`,
      {
        method: "POST",
        json: {
          draft: payload.draft,
          reason: payload.reason,
          ...(payload.proofPhotoKey === ""
            ? {}
            : { proofPhotoKey: payload.proofPhotoKey }),
          note: payload.note,
          lines: payload.lines,
        },
      },
    );
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    const data = await tryReadJson<{ order?: PurchaseOrderView }>(res);
    if (data?.order) setSelectedPoOverride(data.order);
    refresh();
  };

  const handleTogglePoInvoiced = async (
    orderId: string,
    invoiced: boolean,
    invoiceNumber?: string | null | undefined,
  ) => {
    const res = await apiFetch(`/api/purchase/orders/${orderId}/invoiced`, {
      method: "POST",
      json: {
        invoiced,
        ...(invoiceNumber === undefined ? {} : { invoiceNumber }),
      },
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    refresh();
  };

  const handleCreatePrintJob = async (payload: {
    supplierId?: string | undefined;
    note?: string | undefined;
    lines: Array<{
      salesOrderLineId: string;
      quantity: number;
      unitPrice?: number | null | undefined;
    }>;
  }) => {
    const res = await apiFetch("/api/purchase/print-jobs", {
      method: "POST",
      json: payload,
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    setSelectedSilkLineIds(new Set());
    refresh();
  };

  const handleSendPrintJob = async (jobId: string) => {
    const res = await apiFetch(`/api/purchase/print-jobs/${jobId}/send`, {
      method: "POST",
      json: {},
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    refresh();
  };

  const handleReturnPrintJob = async (
    jobId: string,
    lines: Array<{
      lineId: string;
      returned?: number;
      damaged?: number;
      unitPrice?: number | null;
    }>,
  ) => {
    const res = await apiFetch(`/api/purchase/print-jobs/${jobId}/return`, {
      method: "POST",
      json: { lines },
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    refresh();
  };

  const handleCancelPrintJob = async (jobId: string) => {
    const res = await apiFetch(`/api/purchase/print-jobs/${jobId}/cancel`, {
      method: "POST",
      json: {},
    });
    if (!res.ok) {
      const body = await tryReadJson<{ error?: string }>(res);
      throw new Error(body?.error ?? labelFor("refusal", "unknown_error"));
    }
    refresh();
  };

  const handleToggleSilkLine = (line: SilkQueueOrderLine) => {
    setSelectedSilkLineIds((prev) => {
      const next = new Set(prev);
      if (next.has(line.salesOrderLineId)) {
        next.delete(line.salesOrderLineId);
      } else {
        next.add(line.salesOrderLineId);
      }
      return next;
    });
  };

  const handleStartSilkDispatch = () => {
    const selectedLines = board.silkOrders
      .filter(
        (item): item is SilkQueueOrderLine =>
          item.kind === "order_line" &&
          selectedSilkLineIds.has(item.salesOrderLineId),
      )
      .map((l) => ({
        salesOrderLineId: l.salesOrderLineId,
        productId: l.productId,
        productName: l.productName,
        brand: l.salesOrder.brand,
        unit: l.unit,
        quantity: String(l.quantity),
        unitPrice: l.unitPrice !== null ? String(l.unitPrice) : null,
      }));

    setDrawer({ kind: "create_silk", selectedLines });
  };

  const handleCreateFromNeed = (need: OrderQueueNeed) => {
    setDrawer({
      kind: "create_order",
      origin: "order",
      salesOrderId: need.salesOrder.id,
      customerName: need.salesOrder.customer.name,
      orderType: need.salesOrder.orderType,
      route: need.salesOrder.route,
      designFileKey: need.salesOrder.designFileKey,
      initialLines: need.lines.map((l) => ({
        materialId: l.materialId ?? "",
        quantity: String(l.quantity),
        unitPrice: "50000",
        name: l.name,
        kind: l.kind,
        salesOrderLineId: l.salesOrderLineId,
        productId: l.productId,
      })),
    });
  };

  const activePo = findActivePo(board, drawer, selectedPoOverride);

  const activeJob =
    drawer.kind === "view_silk" || drawer.kind === "return_silk"
      ? (board.silkOrders
          .filter(
            (item): item is SilkQueuePrintJob => item.kind === "print_job",
          )
          .map((item) => item.printJob)
          .find((j) => j.id === drawer.printJobId) ?? null)
      : null;

  return (
    <div className="page page--purchase">
      <div className="catalog-toolbar">
        <h1 className="page__title sr-only" data-testid="purchase-title">
          {labelFor("screen", "purchase")}
        </h1>
        <div
          className="tabs"
          role="tablist"
          aria-label={labelFor("screen", "purchase")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "order"}
            className="tabs__tab"
            onClick={() => {
              writePurchase({ tab: "order", query: "" });
            }}
            data-testid="purchase-tab-order"
          >
            Mua theo đơn
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "silk"}
            className="tabs__tab"
            onClick={() => {
              writePurchase({ tab: "silk", query: "" });
            }}
            data-testid="purchase-tab-silk"
          >
            Gia công in lụa
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "stock"}
            className="tabs__tab"
            onClick={() => {
              writePurchase({ tab: "stock", query: "" });
            }}
            data-testid="purchase-tab-stock"
          >
            Mua vật tư kho
          </button>
        </div>

        <div className="catalog-toolbar__actions">
          <div
            onBlur={commitDraft}
            onKeyDown={commitOnEnter}
            style={{ display: "contents" }}
          >
            <SearchField
              testId="purchase-search-input"
              searchLabel="Tìm đối tác, sản phẩm, mã"
              placeholder="Tìm đối tác, sản phẩm, mã..."
              query={query}
              onQuery={stageQuery}
            />
          </div>

          {tab === "stock" ? (
            <div className="seg-group" role="group" aria-label="Lọc đơn vị">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={unitFilter === "all"}
                onClick={() => setUnitFilter("all")}
                data-testid="filter-unit-all"
              >
                {labelFor("time_span", "all")}
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={unitFilter === "van_phat"}
                onClick={() => setUnitFilter("van_phat")}
                data-testid="filter-unit-van-phat"
              >
                {labelFor("accounting_unit", "van_phat")}
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={unitFilter === "may_thoi"}
                onClick={() => setUnitFilter("may_thoi")}
                data-testid="filter-unit-may-thoi"
              >
                {labelFor("accounting_unit", "blowing_machine")}
              </button>
            </div>
          ) : null}

          {tab === "silk" && !isMobile ? (
            <button
              type="button"
              className="button button--primary"
              disabled={selectedSilkLineIds.size === 0}
              onClick={handleStartSilkDispatch}
              data-testid="silk-create-job-btn"
            >
              {labelFor("action", "create_print_job")}
            </button>
          ) : null}

          {tab === "stock" && !isMobile ? (
            <button
              type="button"
              className="button button--primary"
              onClick={() =>
                setDrawer({ kind: "create_order", origin: "stock" })
              }
              data-testid="stock-create-po-btn"
            >
              {labelFor("action", "create_purchase_order")}
            </button>
          ) : null}

          {!isMobile && tab === "order" ? (
            <OrderPurchaseExport items={board.orderQueue} query={query} />
          ) : null}
          {!isMobile && tab === "silk" ? (
            <SilkPurchaseExport items={board.silkOrders} query={query} />
          ) : null}
          {!isMobile && tab === "stock" ? (
            <StockPurchaseExport
              orders={board.stockOrders}
              query={query}
              unitFilter={unitFilter}
            />
          ) : null}
        </div>
      </div>

      <div className="catalog-period">
        <PeriodChips />
      </div>

      {tab === "order" ? (
        <OrderPurchaseTab
          items={board.orderQueue}
          query={query}
          onSelectOrder={(orderId) =>
            setDrawer({ kind: "view_order", orderId })
          }
          onCreateFromNeed={handleCreateFromNeed}
        />
      ) : null}

      {tab === "silk" ? (
        <SilkPurchaseTab
          items={board.silkOrders}
          query={query}
          selectedLineIds={selectedSilkLineIds}
          onToggleLine={handleToggleSilkLine}
          onSelectJob={(jobId) =>
            setDrawer({ kind: "view_silk", printJobId: jobId })
          }
        />
      ) : null}

      {tab === "stock" ? (
        <StockPurchaseTab
          orders={board.stockOrders}
          query={query}
          unitFilter={unitFilter}
          onSelectOrder={(orderId) =>
            setDrawer({ kind: "view_order", orderId })
          }
        />
      ) : null}

      {!isMobile && drawer.kind === "create_order" ? (
        <PurchaseOrderCreateDrawer
          isOpen={true}
          origin={drawer.origin}
          salesOrderId={drawer.salesOrderId}
          customerName={drawer.customerName}
          orderType={drawer.orderType}
          route={drawer.route}
          designFileKey={drawer.designFileKey}
          initialLines={drawer.initialLines}
          suppliers={options.suppliers}
          materials={options.materials}
          onClose={() => setDrawer({ kind: "none" })}
          onSubmit={handleCreatePo}
        />
      ) : null}

      {drawer.kind === "view_order" && activePo !== null ? (
        <PurchaseOrderViewDrawer
          isOpen={true}
          order={activePo}
          onClose={() => setDrawer({ kind: "none" })}
          onReceive={handleReceivePo}
          onOpenReturn={(orderId, receiptId) =>
            setDrawer({ kind: "return_order", orderId, receiptId })
          }
          onCloseShort={handleClosePoShort}
          onCancelOrder={handleCancelPo}
          onToggleInvoiced={handleTogglePoInvoiced}
        />
      ) : null}

      {!isMobile && drawer.kind === "return_order" && activePo !== null ? (
        <PurchaseReturnDrawer
          isOpen={true}
          order={activePo}
          initialReceiptId={drawer.receiptId}
          onClose={() => {
            if (activePo)
              setDrawer({ kind: "view_order", orderId: activePo.id });
            else setDrawer({ kind: "none" });
          }}
          onSubmit={handleReturnPo}
        />
      ) : null}

      {!isMobile && drawer.kind === "create_silk" ? (
        <SilkDispatchDrawer
          isOpen={true}
          selectedLines={drawer.selectedLines}
          suppliers={options.suppliers}
          onClose={() => setDrawer({ kind: "none" })}
          onSubmit={handleCreatePrintJob}
        />
      ) : null}

      {drawer.kind === "view_silk" && activeJob !== null ? (
        <SilkJobViewDrawer
          isOpen={true}
          job={activeJob}
          onClose={() => setDrawer({ kind: "none" })}
          onSendJob={handleSendPrintJob}
          onReturnJob={handleReturnPrintJob}
          onCancelJob={handleCancelPrintJob}
        />
      ) : null}
    </div>
  );
}
