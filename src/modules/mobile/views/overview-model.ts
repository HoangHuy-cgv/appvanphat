import { pendingPaymentVouchers, type MoneyBoard } from "../../cash/public.ts";
import { placeOrder } from "../../sales/public.ts";
import type { OrderView } from "../../sales/public.ts";
import type {
  BoardCard,
  ProductionBoardData,
} from "../../production/public.ts";

export type OverviewSources = {
  money: boolean;
  sales: boolean;
  production: boolean;
};

export function overviewSources(screens: readonly string[]): OverviewSources {
  return {
    money: screens.includes("money"),
    sales: screens.includes("sales"),
    production: screens.includes("production"),
  };
}

export type MoneyOverview = {
  cashbookFlow: number;
  receivable: number;
  payable: number;
  accounts: number;
  pendingPcCount: number;
  pendingPcTotal: number;
};

export function summarizeMoney(board: MoneyBoard): MoneyOverview {
  const cashbookFlow = board.vouchers.reduce((sum, row) => {
    if (row.state !== "posted") return sum;
    return sum + (row.kind === "receive" ? row.amount : -row.amount);
  }, 0);
  const pending = pendingPaymentVouchers(board.vouchers);
  return {
    cashbookFlow,
    receivable: board.receivables.total,
    payable: board.payables.total,
    accounts: board.accounts.total,
    pendingPcCount: pending.length,
    pendingPcTotal: pending.reduce((sum, row) => sum + row.amount, 0),
  };
}

export type CollectOrderSummary = {
  id: string;
  code: string;
  customerName: string;
  receivable: number;
};

export type OrderOverview = {
  active: number;
  pending: number;
  collect: number;
  collectOrders: CollectOrderSummary[];
};

export function summarizeOrders(orders: readonly OrderView[]): OrderOverview {
  const summary: OrderOverview = {
    active: 0,
    pending: 0,
    collect: 0,
    collectOrders: [],
  };
  for (const order of orders) {
    const placed = placeOrder(order);
    if (placed.tab === "active") summary.active += 1;
    else if (placed.tab === "pending") summary.pending += 1;
    else if (placed.tab === "collect") {
      summary.collect += 1;
      summary.collectOrders.push({
        id: order.id,
        code: order.code,
        customerName: order.customer.name,
        receivable: order.orderReceivable,
      });
    }
  }
  return summary;
}

export type PausedCardSummary = Pick<
  BoardCard,
  "id" | "orderCode" | "productName" | "pauseReason"
>;

export type ProductionOverview = {
  running: number;
  priority: number;
  paused: number;
  pausedCards: PausedCardSummary[];
};

export function summarizeProduction(
  board: ProductionBoardData,
): ProductionOverview {
  const cards = board.columns.flatMap((column) => column.cards);
  const pausedCards = cards
    .filter((card) => card.paused)
    .map((card) => ({
      id: card.id,
      orderCode: card.orderCode,
      productName: card.productName,
      pauseReason: card.pauseReason,
    }));
  return {
    running: cards.filter((card) => card.active).length,
    priority: cards.filter((card) => card.priority).length,
    paused: pausedCards.length,
    pausedCards,
  };
}

export const ATTENTION_LIMIT = 5;

export type AttentionItem =
  | {
      kind: "paused";
      id: string;
      code: string;
      title: string;
      detail: string | null;
      href: string;
    }
  | {
      kind: "collect";
      id: string;
      code: string;
      title: string;
      detail: number;
      href: string;
    };

export function attentionItems(input: {
  production: ProductionOverview | null;
  orders: OrderOverview | null;
}): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const card of input.production?.pausedCards ?? []) {
    items.push({
      kind: "paused",
      id: card.id,
      code: card.orderCode,
      title: card.productName,
      detail: card.pauseReason,
      href: "/production?filter=paused",
    });
  }
  for (const order of input.orders?.collectOrders ?? []) {
    items.push({
      kind: "collect",
      id: order.id,
      code: order.code,
      title: order.customerName,
      detail: order.receivable,
      href: `/sales?open=${order.id}`,
    });
  }
  return items.slice(0, ATTENTION_LIMIT);
}
