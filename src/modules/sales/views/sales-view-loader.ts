import {
  apiFetch,
  readJson,
  type ChangeRecord,
} from "../../platform/public.ts";
import type { OrderView } from "../model/order.ts";
import type { DrawerSubView } from "./OrderWorkspacePanel.tsx";
import type { FrameDrawer } from "./frame.ts";
import type { OrderHistoryBody, OrderWorkspaceBody } from "./types.ts";

export type SalesViewLoader = {
  orders: OrderView[];
  viewSeq: { current: number };
  setDrawer: (drawer: FrameDrawer) => void;
  setSubView: (view: DrawerSubView) => void;
  setZoomKey: (key: string | null) => void;
  setWorkspaceState: (
    state: { orderId: string; data: OrderWorkspaceBody } | null,
  ) => void;
  setHistoryState: (
    state: { orderId: string; entries: ChangeRecord[] } | null,
  ) => void;
};

export async function openSalesView(
  loader: SalesViewLoader,
  orderId: string,
): Promise<void> {
  loader.viewSeq.current += 1;
  const token = loader.viewSeq.current;
  loader.setDrawer({ kind: "view", orderId });
  loader.setSubView(null);
  loader.setZoomKey(null);
  loader.setWorkspaceState(null);
  loader.setHistoryState(null);
  const target = loader.orders.find((entry) => entry.id === orderId);
  const lineNames = new Map(
    (target?.lines ?? []).map((line) => [line.id, line.productName]),
  );
  try {
    const [wsRes, histRes] = await Promise.all([
      apiFetch(`/api/sales/orders/${orderId}/workspace`),
      apiFetch(`/api/sales/orders/${orderId}/history`),
    ]);
    if (loader.viewSeq.current !== token) return;
    if (wsRes.ok) {
      const ws = await readJson<OrderWorkspaceBody>(wsRes);
      if (loader.viewSeq.current === token)
        loader.setWorkspaceState({ orderId, data: ws });
    }
    if (histRes.ok) {
      const body = await readJson<OrderHistoryBody>(histRes);
      const combined = [
        ...body.history,
        ...body.lines.flatMap((entry) =>
          entry.history.map((row) => ({
            ...row,
            field: `${lineNames.get(entry.lineId) ?? "Dòng hàng"} · ${row.field}`,
          })),
        ),
      ];
      if (loader.viewSeq.current === token)
        loader.setHistoryState({ orderId, entries: combined });
    }
  } catch {
    if (loader.viewSeq.current === token)
      loader.setHistoryState({ orderId, entries: [] });
  }
}
