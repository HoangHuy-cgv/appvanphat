import { periodPath } from "../../platform/public.ts";
import {
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from "react-router";

import { readScreenMe } from "../../access/public.ts";
import {
  apiFetch,
  isRecord,
  readJson,
  tryReadJson,
} from "../../platform/public.ts";
import {
  type MoneyRole,
  type VoucherKind,
  type VoucherState,
} from "../../cash/public.ts";
import {
  toMaterialOptions,
  toPartyOptions,
  type BlowingDesk,
  type BlowingScreenBody,
  type MoneyBoardBody,
  type MoneyDesk,
  type MoneyScreenBody,
} from "./types.ts";
import { decodeLens, href } from "./lens.ts";
import {
  routeAfter,
  type CommandAck,
  type MoneyActionData,
  type MoneyCommand,
} from "./commands.ts";

type VoucherEnvelope = {
  voucher: { id: string; code: string; kind: VoucherKind; state: VoucherState };
};

const COMMAND_KINDS = new Set<MoneyCommand["kind"]>([
  "create-receipt",
  "create-payment",
  "create-refund",
  "create-transfer",
  "set-opening-balance",
  "post",
  "cancel",
  "allocate",
  "edit-voucher",
  "toggle-invoiced",
  "toggle-payable-invoiced",
  "record-blowing-output",
  "create-film-sale",
  "cancel-film-sale",
  "toggle-film-sale-invoiced",
  "create-film-purchase",
  "cancel-film-purchase",
  "close-blowing-month",
]);

const BLOWING_COMMAND_KINDS = new Set<MoneyCommand["kind"]>([
  "record-blowing-output",
  "create-film-sale",
  "cancel-film-sale",
  "toggle-film-sale-invoiced",
  "create-film-purchase",
  "cancel-film-purchase",
  "close-blowing-month",
]);

const CLEAR_MONTH_COMMAND_KINDS = new Set<MoneyCommand["kind"]>([
  "create-receipt",
  "create-payment",
  "create-refund",
  "create-transfer",
  "record-blowing-output",
  "create-film-sale",
  "create-film-purchase",
]);

function isCommandKind(kind: unknown): kind is MoneyCommand["kind"] {
  if (typeof kind !== "string") return false;
  for (const candidate of COMMAND_KINDS) {
    if (kind === candidate) return true;
  }
  return false;
}

export function parseCommand(
  raw: FormDataEntryValue | null,
): MoneyCommand | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    if (!("kind" in parsed) || !isCommandKind(parsed.kind)) return null;
    return parsed as unknown as MoneyCommand;
  } catch {
    return null;
  }
}

function commandPath(
  command: Exclude<
    MoneyCommand,
    {
      kind:
        | "toggle-invoiced"
        | "toggle-payable-invoiced"
        | "toggle-film-sale-invoiced";
    }
  >,
): { path: string; body: unknown; method?: "POST" | "PATCH" | "PUT" } {
  switch (command.kind) {
    case "create-receipt":
      return {
        path: "/api/money/vouchers",
        body: {
          category: command.category,
          ...(command.partnerId === null
            ? {}
            : { partnerId: command.partnerId }),
          ...(command.employeeId === null
            ? {}
            : { employeeId: command.employeeId }),
          account: command.account,
          unit: command.unit,
          amount: command.amount,
          note: command.note,
          ...(command.allocations.length === 0
            ? {}
            : {
                allocations: command.allocations.map((line) => ({
                  referenceType: "sales_order",
                  referenceId: line.orderId,
                  allocatedAmount: line.allocatedAmount,
                })),
              }),
        },
      };
    case "create-payment":
      return {
        path: "/api/money/payments",
        body: {
          category: command.category,
          account: command.account,
          unit: command.unit,
          amount: command.amount,
          note: command.note,
          ...(command.employeeId === null
            ? {}
            : { employeeId: command.employeeId }),
          ...(command.partnerId === null
            ? {}
            : { partnerId: command.partnerId }),
        },
      };
    case "create-refund":
      return {
        path: "/api/money/refunds",
        body: {
          partnerId: command.partnerId,
          voucherId: command.voucherId,
          account: command.account,
          unit: command.unit,
          amount: command.amount,
          note: command.note,
        },
      };
    case "create-transfer":
      return {
        path: "/api/money/transfers",
        body: {
          fromAccount: command.fromAccount,
          toAccount: command.toAccount,
          unit: command.unit,
          amount: command.amount,
          note: command.note,
        },
      };
    case "set-opening-balance":
      return {
        path: `/api/money/opening-balances/${command.account}`,
        body: {
          amount: command.amount,
          ...(command.reason === null ? {} : { reason: command.reason }),
        },
        method: "PUT",
      };
    case "post":
      return {
        path: `/api/money/vouchers/${command.voucherId}/approve`,
        body: {},
      };
    case "cancel":
      return {
        path: `/api/money/vouchers/${command.voucherId}/cancel`,
        body: { reason: command.reason },
      };
    case "allocate":
      return {
        path: `/api/money/vouchers/${command.voucherId}/allocate`,
        body: {
          orderId: command.orderId,
          allocatedAmount: command.allocatedAmount,
        },
      };
    case "edit-voucher":
      return {
        path: `/api/money/vouchers/${command.voucherId}`,
        body: {
          account: command.account,
          unit: command.unit,
          amount: command.amount,
          note: command.note,
          ...(command.allocations === undefined
            ? {}
            : {
                allocations: command.allocations.map((line) => ({
                  referenceType: line.referenceType,
                  referenceId: line.referenceId,
                  allocatedAmount: line.allocatedAmount,
                })),
              }),
          ...(command.updatedAt == null
            ? {}
            : { updatedAt: command.updatedAt }),
        },
        method: "PATCH",
      };
    case "record-blowing-output":
      return {
        path: "/api/inventory/blowing-output",
        body: {
          materialId: command.materialId,
          quantity: command.quantity,
          note: command.note,
        },
      };
    case "create-film-sale":
      return {
        path: "/api/money/blowing/sales",
        body: {
          buyer: command.seller ?? command.buyer,
          seller: command.seller ?? command.buyer,
          partnerId: command.customerId ?? command.partnerId,
          customerId: command.customerId ?? command.partnerId,
          materialId: command.materialId,
          quantity: command.quantity,
          unitPrice: command.unitPrice,
          note: command.note,
        },
      };
    case "cancel-film-sale":
      return {
        path: `/api/money/blowing/sales/${command.saleId}/cancel`,
        body: { reason: command.reason },
      };
    case "create-film-purchase":
      return {
        path: "/api/money/blowing/purchases",
        body: {
          seller: "tue_nhi",
          partnerId: command.partnerId,
          materialId: command.materialId,
          quantity: command.quantity,
          unitPrice: command.unitPrice,
          note: command.note,
        },
      };
    case "cancel-film-purchase":
      return {
        path: `/api/money/blowing/purchases/${command.purchaseId}/cancel`,
        body: { reason: command.reason },
      };
    case "close-blowing-month":
      return {
        path: "/api/money/blowing/close",
        body: { month: command.month },
      };
    default: {
      const unreachable: never = command;
      return unreachable;
    }
  }
}

async function submitCommand(
  command: Exclude<
    MoneyCommand,
    {
      kind:
        | "toggle-invoiced"
        | "toggle-payable-invoiced"
        | "toggle-film-sale-invoiced";
    }
  >,
): Promise<
  | { status: "ack"; ack: CommandAck }
  | { status: "denied"; code: string }
  | { status: "unauthorized" }
  | { status: "password" }
> {
  const target = commandPath(command);
  const response = await apiFetch(target.path, {
    method: target.method ?? "POST",
    json: target.body,
  });
  if (response.status === 401) return { status: "unauthorized" };
  if (response.status === 409) {
    const payload = await tryReadJson<{ error?: string }>(response);
    if (payload?.error === "must_change_password")
      return { status: "password" };
    return { status: "denied", code: payload?.error ?? "concurrent_edit" };
  }
  if (!response.ok) {
    const payload = await tryReadJson<{ error?: string }>(response);
    return {
      status: "denied",
      code: payload?.error ?? "invalid_voucher_state",
    };
  }
  if (command.kind === "create-refund") {
    const body = await readJson<VoucherEnvelope>(response);
    return {
      status: "ack",
      ack: {
        document: "voucher",
        id: body.voucher.id,
        code: body.voucher.code,
        kind: body.voucher.kind,
        state: body.voucher.state,
      },
    };
  }
  if (command.kind === "record-blowing-output") {
    const body = await readJson<{ output: { code: string } }>(response);
    return {
      status: "ack",
      ack: { document: "output", code: body.output.code },
    };
  }
  if (
    command.kind === "create-film-sale" ||
    command.kind === "cancel-film-sale"
  ) {
    const body = await readJson<{ sale: { id: string; code: string } }>(
      response,
    );
    return {
      status: "ack",
      ack: { document: "film-sale", id: body.sale.id, code: body.sale.code },
    };
  }
  if (
    command.kind === "create-film-purchase" ||
    command.kind === "cancel-film-purchase"
  ) {
    const body = await readJson<{ purchase: { id: string; code: string } }>(
      response,
    );
    return {
      status: "ack",
      ack: {
        document: "film-purchase",
        id: body.purchase.id,
        code: body.purchase.code,
      },
    };
  }
  if (command.kind === "close-blowing-month") {
    const body = await readJson<{ close: { month: string } }>(response);
    return {
      status: "ack",
      ack: { document: "close", month: body.close.month },
    };
  }
  if (command.kind === "create-transfer") {
    const body = await readJson<{ transfer: { code: string } }>(response);
    return {
      status: "ack",
      ack: { document: "transfer", code: body.transfer.code },
    };
  }
  if (command.kind === "set-opening-balance") {
    await readJson<{ opening: { account: string } }>(response);
    return {
      status: "ack",
      ack: { document: "opening-balance", account: command.account },
    };
  }
  const body = await readJson<VoucherEnvelope>(response);
  return {
    status: "ack",
    ack: {
      document: "voucher",
      id: body.voucher.id,
      code: body.voucher.code,
      kind: body.voucher.kind,
      state: body.voucher.state,
    },
  };
}

async function loadScreen(path: string): Promise<Response> {
  const response = await apiFetch(path);
  if (response.status === 401) throw redirect("/sign-in");
  if (response.status === 409) throw redirect("/change-password");
  return response;
}

function boardOf(screen: MoneyScreenBody): MoneyBoardBody {
  return {
    receivables: screen.receivables,
    payables: screen.payables,
    blowingReceivables: screen.blowingReceivables,
    blowingPayables: screen.blowingPayables,
    blowingInternalDebts: screen.blowingInternalDebts,
    accounts: screen.accounts,
    vouchers: screen.vouchers,
    transfers: screen.transfers,
    blowing: screen.blowing,
  };
}

function moneyRole(role: string): MoneyRole | null {
  if (role === "director" || role === "accountant") return role;
  return null;
}

function redirectForCommand(
  request: Request,
  command: MoneyCommand,
  path: string,
): Response {
  const target = new URL(path, request.url);
  const month = new URL(request.url).searchParams.get("month");
  if (CLEAR_MONTH_COMMAND_KINDS.has(command.kind))
    target.searchParams.delete("month");
  else if (month !== null && month !== "")
    target.searchParams.set("month", month);
  const period = new URL(request.url).searchParams.get("period");
  if (period !== null) target.searchParams.set("period", period);
  return redirect(target.pathname + target.search);
}

export async function moneyLoader({
  request,
}: LoaderFunctionArgs): Promise<Response | MoneyDesk> {
  const url = new URL(request.url);
  if (url.searchParams.get("tab") === "blowing") {
    const target = new URL("/blowing", request.url);
    const month = url.searchParams.get("month");
    const open = url.searchParams.get("open");
    if (month !== null && month !== "") target.searchParams.set("month", month);
    if (open !== null && open !== "") target.searchParams.set("open", open);
    return redirect(target.pathname + target.search);
  }
  const [me, screenResponse] = await Promise.all([
    readScreenMe("money"),
    loadScreen(periodPath("/api/money/screen", request, ["open", "compose"])),
  ]);
  if (me === null) return { screen: "refused" };
  const role = moneyRole(me.employee.role);
  if (role === null) return { screen: "refused" };
  if (!screenResponse.ok) {
    if (screenResponse.status === 403) return { screen: "refused" };
    throw new Response(null, { status: screenResponse.status });
  }
  const screen = await readJson<MoneyScreenBody>(screenResponse);
  const board = boardOf(screen);
  return {
    screen: "open",
    role,
    board,
    ...(screen.periodOpeningBalances === undefined
      ? {}
      : { periodOpeningBalances: screen.periodOpeningBalances }),
    ...(screen.refundOptions === undefined
      ? {}
      : { refundOptions: screen.refundOptions }),
    ...(screen.focusedVoucher === undefined
      ? {}
      : { focusedVoucher: screen.focusedVoucher }),
    transfers: board.transfers,
    parties: toPartyOptions(screen.partners),
    people: screen.people,
  };
}

export async function moneyAction({
  request,
}: ActionFunctionArgs): Promise<Response | MoneyActionData> {
  const form = await request.formData();
  const command = parseCommand(form.get("command"));
  if (command === null) return { error: "invalid_voucher_amount" };
  if (
    BLOWING_COMMAND_KINDS.has(command.kind) ||
    command.kind === "toggle-film-sale-invoiced"
  ) {
    return { error: "invalid_voucher_amount" };
  }
  if (command.kind === "toggle-invoiced") {
    const response = await apiFetch(
      `/api/sales/orders/${command.orderId}/invoiced`,
      {
        method: "POST",
        json: {
          invoiced: command.invoiced,
          invoiceNumber: command.invoiceNumber ?? null,
        },
      },
    );
    if (response.status === 401) return redirect("/sign-in");
    if (response.status === 409) return redirect("/change-password");
    if (!response.ok) return { error: "invalid_order_state" };
    return { ok: true };
  }
  if (command.kind === "toggle-payable-invoiced") {
    const path =
      command.referenceType === "print_job"
        ? `/api/purchase/print-jobs/${command.documentId}/invoiced`
        : `/api/purchase/orders/${command.documentId}/invoiced`;
    const response = await apiFetch(path, {
      method: "POST",
      json: {
        invoiced: command.invoiced,
        invoiceNumber: command.invoiceNumber ?? null,
      },
    });
    if (response.status === 401) return redirect("/sign-in");
    if (response.status === 409) return redirect("/change-password");
    if (!response.ok) return { error: "invalid_order_state" };
    return { ok: true };
  }
  const result = await submitCommand(command);
  if (result.status === "unauthorized") return redirect("/sign-in");
  if (result.status === "password") return redirect("/change-password");
  if (result.status === "denied") return { error: result.code };
  const route = routeAfter(
    decodeLens(new URL(request.url).searchParams),
    command,
    result.ack,
  );
  return redirectForCommand(request, command, href(route));
}

export async function blowingLoader({
  request,
}: LoaderFunctionArgs): Promise<BlowingDesk> {
  const month = new URL(request.url).searchParams.get("month");
  const screenPath =
    month !== null && month !== ""
      ? `/api/money/blowing-screen?month=${encodeURIComponent(month)}`
      : "/api/money/blowing-screen";
  const [me, screenResponse] = await Promise.all([
    readScreenMe("blowing"),
    loadScreen(screenPath),
  ]);
  if (me === null) return { screen: "refused" };
  const role = moneyRole(me.employee.role);
  if (role === null) return { screen: "refused" };
  if (!screenResponse.ok) {
    if (screenResponse.status === 403) return { screen: "refused" };
    throw new Response(null, { status: screenResponse.status });
  }
  const screen = await readJson<BlowingScreenBody>(screenResponse);
  const board = boardOf(screen);
  return {
    screen: "open",
    role,
    board,
    transfers: board.transfers,
    parties: toPartyOptions(screen.partners),
    people: screen.people,
    materials: toMaterialOptions(screen.materials),
    outputs: screen.outputs,
    trades: [...screen.purchases].sort((left, right) =>
      right.createdAt.localeCompare(left.createdAt),
    ),
  };
}

export async function blowingAction({
  request,
}: ActionFunctionArgs): Promise<Response | MoneyActionData> {
  const form = await request.formData();
  const command = parseCommand(form.get("command"));
  if (command === null) return { error: "invalid_voucher_amount" };
  if (
    command.kind === "toggle-invoiced" ||
    command.kind === "toggle-payable-invoiced"
  ) {
    return { error: "invalid_voucher_amount" };
  }
  if (command.kind === "toggle-film-sale-invoiced") {
    const response = await apiFetch(
      `/api/money/blowing/sales/${command.saleId}/invoiced`,
      {
        method: "POST",
        json: {
          invoiced: command.invoiced,
          invoiceNumber: command.invoiceNumber ?? null,
        },
      },
    );
    if (response.status === 401) return redirect("/sign-in");
    if (response.status === 409) return redirect("/change-password");
    if (!response.ok) return { error: "invalid_film_sale_state" };
    return { ok: true };
  }
  const result = await submitCommand(command);
  if (result.status === "unauthorized") return redirect("/sign-in");
  if (result.status === "password") return redirect("/change-password");
  if (result.status === "denied") return { error: result.code };
  const url = new URL(request.url);
  const target = new URL(
    command.kind === "record-blowing-output" ||
      command.kind === "create-film-sale" ||
      command.kind === "cancel-film-sale" ||
      command.kind === "create-film-purchase" ||
      command.kind === "cancel-film-purchase"
      ? "/blowing-documents"
      : url.pathname,
    request.url,
  );
  if (result.ack.document === "voucher") {
    target.searchParams.set("open", result.ack.id);
  }
  if (
    result.ack.document === "film-sale" &&
    command.kind === "create-film-sale"
  ) {
    target.searchParams.set("sale", result.ack.id);
  }
  return redirectForCommand(request, command, target.pathname + target.search);
}
