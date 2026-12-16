import { passwordGuard } from "../access/public.ts";
import type { ApiGateEntry, ApiRoute } from "../platform/public.ts";
import { routeParam } from "../platform/public.ts";
import { approvalQueue } from "./service/approval-queue.ts";
import { moneyBoard } from "./service/board.ts";
import { blowingScreen, moneyScreen } from "./service/screen.ts";
import {
  closeBlowingMonth,
  readBlowingClose,
} from "./service/blowing-close.ts";
import { createBlowingPayout } from "./service/blowing-payout.ts";
import {
  listOpeningBalancesRoute,
  setOpeningBalanceRoute,
} from "./service/opening-balances.ts";
import {
  cancelFilmSale,
  createFilmSale,
  listFilmSales,
  toggleFilmSaleInvoiced,
  updateFilmSale,
} from "./service/blowing-sales.ts";
import {
  cancelFilmPurchase,
  createFilmPurchase,
  listFilmPurchases,
} from "./service/film-trades.ts";
import { createCashRefund, listRefundTargetsRoute } from "./service/refunds.ts";
import { partnerStatement } from "./service/partner-statement.ts";
import {
  cancelTransfer,
  createTransfer,
  listTransfers,
} from "./service/transfers.ts";
import {
  allocateVoucherToOrder,
  approveVoucher,
  cancelVoucher,
  createCashPaymentVoucher,
  createCashReceiptVoucher,
  getVoucher,
  listVouchersRoute,
  unlinkVoucherLine,
  updateDraftVoucher,
} from "./service/vouchers.ts";

export const gates: ApiGateEntry[] = [
  { path: "/api/money/*", handler: passwordGuard },
];

export const routes: ApiRoute[] = [
  {
    method: "GET",
    path: "/api/money/screen",
    access: "employee",
    handler: (c) => moneyScreen(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/money/blowing-screen",
    access: "employee",
    handler: (c) => blowingScreen(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/money/board",
    access: "employee",
    handler: (c) => moneyBoard(c.env, c.req.raw),
  },

  {
    method: "GET",
    path: "/api/money/partner-statement/:partnerId",
    access: "employee",
    handler: (c) =>
      partnerStatement(c.env, c.req.raw, routeParam(c, "partnerId")),
  },

  {
    method: "GET",
    path: "/api/money/opening-balances",
    access: "employee",
    handler: (c) => listOpeningBalancesRoute(c.env, c.req.raw),
  },
  {
    method: "PUT",
    path: "/api/money/opening-balances/:account",
    access: "employee",
    handler: (c) =>
      setOpeningBalanceRoute(c.env, c.req.raw, routeParam(c, "account")),
  },

  {
    method: "GET",
    path: "/api/money/ledger",
    access: "employee",
    handler: (c) => listVouchersRoute(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/money/refund-targets",
    access: "employee",
    handler: (c) => listRefundTargetsRoute(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/money/approval-queue",
    access: "employee",
    handler: (c) => approvalQueue(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/money/vouchers/:id",
    access: "employee",
    handler: (c) => getVoucher(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/vouchers",
    access: "employee",
    handler: (c) => createCashReceiptVoucher(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/payments",
    access: "employee",
    handler: (c) => createCashPaymentVoucher(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/refunds",
    access: "employee",
    handler: (c) => createCashRefund(c.env, c.req.raw),
  },
  {
    method: "PATCH",
    path: "/api/money/vouchers/:id",
    access: "employee",
    handler: (c) => updateDraftVoucher(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/vouchers/:id/approve",
    access: "employee",
    handler: (c) => approveVoucher(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/vouchers/:id/cancel",
    access: "employee",
    handler: (c) => cancelVoucher(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/vouchers/:id/allocate",
    access: "employee",
    handler: (c) =>
      allocateVoucherToOrder(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/voucher-lines/:lineId/unlink",
    access: "employee",
    handler: (c) =>
      unlinkVoucherLine(c.env, c.req.raw, routeParam(c, "lineId")),
  },

  {
    method: "GET",
    path: "/api/money/transfers",
    access: "employee",
    handler: (c) => listTransfers(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/money/blowing/sales",
    access: "employee",
    handler: (c) => listFilmSales(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/blowing/sales",
    access: "employee",
    handler: (c) => createFilmSale(c.env, c.req.raw),
  },
  {
    method: "PATCH",
    path: "/api/money/blowing/sales/:id",
    access: "employee",
    handler: (c) => updateFilmSale(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/blowing/sales/:id/cancel",
    access: "employee",
    handler: (c) => cancelFilmSale(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/blowing/sales/:id/invoiced",
    access: "employee",
    handler: (c) =>
      toggleFilmSaleInvoiced(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "GET",
    path: "/api/money/blowing/purchases",
    access: "employee",
    handler: (c) => listFilmPurchases(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/blowing/purchases",
    access: "employee",
    handler: (c) => createFilmPurchase(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/blowing/purchases/:id/cancel",
    access: "employee",
    handler: (c) => cancelFilmPurchase(c.env, c.req.raw, routeParam(c, "id")),
  },
  {
    method: "POST",
    path: "/api/money/blowing/close",
    access: "employee",
    handler: (c) => closeBlowingMonth(c.env, c.req.raw),
  },
  {
    method: "GET",
    path: "/api/money/blowing/close",
    access: "employee",
    handler: (c) => readBlowingClose(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/blowing/payouts",
    access: "employee",
    handler: (c) => createBlowingPayout(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/transfers",
    access: "employee",
    handler: (c) => createTransfer(c.env, c.req.raw),
  },
  {
    method: "POST",
    path: "/api/money/transfers/:id/cancel",
    access: "employee",
    handler: (c) => cancelTransfer(c.env, c.req.raw, routeParam(c, "id")),
  },
];
