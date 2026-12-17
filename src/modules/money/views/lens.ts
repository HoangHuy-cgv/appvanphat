import {
  blowingActions,
  hoChiMinhMonth,
  inSpan,
  LEDGER_FILTER_STATES,
  ledgerActions,
  narrowPartners,
  ordersForPartner,
  receivableLines,
  sliceBlowing,
  type BlowingAction,
  type BlowingLine,
  type FilmSaleView,
  type FinancialAccount,
  type LedgerAction,
  type LedgerFilter,
  type LedgerRow,
  type MoneyRole,
  type PayablePartner,
  type ReceivableLine,
  type TimeSpan,
  type TransferView,
  type AccountBalance,
} from "../../cash/public.ts";
import type { MoneyDesk } from "./types.ts";
import {
  accountLabel,
  blowingGrid,
  categoryLabel,
  ledgerGrid,
  ledgerSubject,
  stateLabel,
  type GridField,
} from "./labels.ts";

export type CashKindFilter = "all" | "receive" | "pay";

export type ComposeDocument = "receive" | "pay" | "refund" | "transfer";

type LedgerFocus =
  | { mode: "shut" }
  | { mode: "view"; voucherId: string }
  | { mode: "compose"; document: ComposeDocument }
  | { mode: "moved"; code: string };

export type MoneyRoute =
  | {
      surface: "cashbook";
      kind?: CashKindFilter;
      state?: LedgerFilter;
      focus?: LedgerFocus;
    }
  | {
      surface: "receivable";
      focus?: LedgerFocus;
    }
  | {
      surface: "payable";
      focus?: LedgerFocus;
    }
  | {
      surface: "accounts";
      focus?: LedgerFocus;
    };

type MoneyLens =
  | {
      surface: "cashbook";
      kind: CashKindFilter;
      query: string;
      state: LedgerFilter;
      focus: LedgerFocus;
    }
  | {
      surface: "receivable";
      query: string;
      openPartnerId: string | null;
      focus: LedgerFocus;
    }
  | {
      surface: "payable";
      query: string;
      openPartnerId: string | null;
      focus: LedgerFocus;
    }
  | {
      surface: "accounts";
      query: string;
      openAccount: FinancialAccount | null;
      focus: LedgerFocus;
    };

const CASH_KINDS = ["all", "receive", "pay"] as const;
const COMPOSE_DOCUMENTS = ["receive", "pay", "refund", "transfer"] as const;
const KNOWN_STATES = ["all", ...LEDGER_FILTER_STATES] as const;

function knownState(raw: string | null): LedgerFilter | null {
  if (raw === null) return "all";
  for (const state of KNOWN_STATES) {
    if (raw === state) return state;
  }
  return null;
}

function knownCashKind(raw: string | null): CashKindFilter | null {
  for (const kind of CASH_KINDS) {
    if (raw === kind) return kind;
  }
  return null;
}

export function knownDocument(raw: string | null): ComposeDocument | null {
  for (const document of COMPOSE_DOCUMENTS) {
    if (raw === document) return document;
  }
  return null;
}

function ledgerFocus(params: URLSearchParams): LedgerFocus {
  const moved = params.get("moved");
  if (moved !== null && moved !== "") return { mode: "moved", code: moved };
  const document = knownDocument(params.get("compose"));
  if (document !== null) return { mode: "compose", document };
  const open = params.get("open");
  if (open !== null && open !== "") return { mode: "view", voucherId: open };
  return { mode: "shut" };
}

export function decodeLens(params: URLSearchParams): MoneyRoute {
  const tab = params.get("tab");
  if (tab === null) {
    const rawStatus = params.get("status");
    const state = knownState(rawStatus) ?? "all";
    return {
      surface: "cashbook",
      kind: "all",
      state,
      focus: ledgerFocus(params),
    };
  }
  if (tab === "cashbook") {
    return {
      surface: "cashbook",
      kind: knownCashKind(params.get("kind")) ?? "all",
      state: knownState(params.get("status")) ?? "all",
      focus: ledgerFocus(params),
    };
  }
  if (tab === "receive" || tab === "pay") {
    return {
      surface: "cashbook",
      kind: tab,
      state: knownState(params.get("status")) ?? "all",
      focus: ledgerFocus(params),
    };
  }
  if (tab === "receivable") {
    return { surface: "receivable", focus: ledgerFocus(params) };
  }
  if (tab === "payable") {
    return { surface: "payable", focus: ledgerFocus(params) };
  }
  if (tab === "accounts") {
    return { surface: "accounts", focus: ledgerFocus(params) };
  }
  return {
    surface: "cashbook",
    kind: "all",
    state: "all",
    focus: ledgerFocus(params),
  };
}

function withQuery(path: string, query: URLSearchParams): string {
  const text = query.toString();
  return text === "" ? path : `${path}?${text}`;
}

export function href(route: MoneyRoute): string {
  const query = new URLSearchParams();
  const kind = route.surface === "cashbook" ? (route.kind ?? "all") : "all";
  const state = route.surface === "cashbook" ? (route.state ?? "all") : "all";
  const focus = route.focus ?? { mode: "shut" };
  if (route.surface === "cashbook") {
    if (kind !== "all" || state !== "all") {
      query.set("tab", "cashbook");
      if (kind !== "all") query.set("kind", kind);
      if (state !== "all") query.set("status", state);
    }
  } else {
    query.set("tab", route.surface);
  }
  if (focus.mode === "moved") query.set("moved", focus.code);
  else if (focus.mode === "compose") query.set("compose", focus.document);
  else if (focus.mode === "view") query.set("open", focus.voucherId);
  return withQuery("/money", query);
}

export function assemble(
  route: MoneyRoute,
  local: {
    query?: string;
    openPartnerId?: string | null;
    openPayablePartnerId?: string | null;
    openAccount?: FinancialAccount | null;
  },
): MoneyLens {
  const query = local.query ?? "";
  const focus = route.focus ?? { mode: "shut" };
  if (route.surface === "cashbook") {
    return {
      surface: "cashbook",
      kind: route.kind ?? "all",
      state: route.state ?? "all",
      query,
      focus,
    };
  }
  if (route.surface === "receivable") {
    return {
      surface: "receivable",
      query,
      openPartnerId: local.openPartnerId ?? null,
      focus,
    };
  }
  if (route.surface === "payable") {
    return {
      surface: "payable",
      query,
      openPartnerId: local.openPayablePartnerId ?? null,
      focus,
    };
  }
  return {
    surface: "accounts",
    query,
    openAccount: local.openAccount ?? null,
    focus,
  };
}

export type ResolvedLedgerFocus =
  | { mode: "shut" }
  | { mode: "moved"; code: string }
  | { mode: "missing" }
  | { mode: "compose"; document: ComposeDocument }
  | {
      mode: "view";
      row: LedgerRow;
      subject: string;
      grid: readonly GridField[];
      actions: readonly LedgerAction[];
    };

export type ResolvedBlowingFocus =
  | { mode: "shut" }
  | { mode: "missing" }
  | {
      mode: "view";
      row: BlowingLine;
      grid: readonly GridField[];
      actions: readonly BlowingAction[];
    }
  | { mode: "compose"; document: ComposeDocument };

type ResolvedLens =
  | { surface: "refused" }
  | {
      surface: "cashbook";
      kind: CashKindFilter;
      query: string;
      state: LedgerFilter;
      role: MoneyRole;
      pendingCount: number;
      rows: readonly LedgerRow[];
      focus: ResolvedLedgerFocus;
    }
  | {
      surface: "receivable";
      query: string;
      total: number;
      openPartnerId: string | null;
      lines: readonly ReceivableLine[];
      focus: ResolvedLedgerFocus;
    }
  | {
      surface: "payable";
      query: string;
      total: number;
      openPartnerId: string | null;
      partners: readonly PayablePartner[];
      focus: ResolvedLedgerFocus;
    }
  | {
      surface: "accounts";
      query: string;
      openAccount: FinancialAccount | null;
      accounts: readonly AccountBalance[];
      vouchers: readonly LedgerRow[];
      transfers: readonly TransferView[];
      focus: ResolvedLedgerFocus;
    };

function resolveLedgerFocus(
  desk: Extract<MoneyDesk, { screen: "open" }>,
  focus: LedgerFocus,
): ResolvedLedgerFocus {
  if (
    !focus ||
    focus.mode === "shut" ||
    focus.mode === "moved" ||
    focus.mode === "compose"
  ) {
    return focus ?? { mode: "shut" };
  }
  const row =
    desk.board.vouchers.find((item) => item.id === focus.voucherId) ??
    (desk.focusedVoucher?.id === focus.voucherId
      ? desk.focusedVoucher
      : undefined);
  if (row === undefined) return { mode: "missing" };
  const orders =
    row.partnerId === null
      ? []
      : ordersForPartner(desk.board.receivables.partners, row.partnerId);
  return {
    mode: "view",
    row,
    subject: ledgerSubject(row),
    grid: ledgerGrid(row),
    actions: ledgerActions(row, desk.role, orders),
  };
}

function resolveBlowingFocus(
  rows: readonly BlowingLine[],
  focus:
    | { mode: "shut" }
    | { mode: "view"; voucherId: string }
    | { mode: "compose"; document: ComposeDocument },
  role: MoneyRole,
): ResolvedBlowingFocus {
  if (focus.mode === "shut" || focus.mode === "compose") {
    return focus;
  }
  const row = rows.find((item) => item.id === focus.voucherId);
  if (row === undefined) return { mode: "missing" };
  return {
    mode: "view",
    row,
    grid: blowingGrid(row),
    actions: blowingActions(row, role),
  };
}

function isPendingState(state: LedgerRow["state"]): boolean {
  return state === "draft" || state === "unapproved";
}

function filterCashbook(
  rows: readonly LedgerRow[],
  kind: CashKindFilter,
  state: LedgerFilter,
  query: string,
): readonly LedgerRow[] {
  const normalized = (query ?? "").trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (kind !== "all" && row.kind !== kind) return false;
    if (state !== "all") {
      if (row.state !== state) return false;
    } else if (normalized === "" && row.state === "cancel") {
      return false;
    }
    if (normalized === "") return true;
    const subject = ledgerSubject(row).toLowerCase();
    const category = categoryLabel(row.category, row.kind).toLowerCase();
    const note = (row.note ?? "").toLowerCase();
    const account = accountLabel(row.account).toLowerCase();
    const status = stateLabel(row.state).toLowerCase();
    return (
      subject.includes(normalized) ||
      category.includes(normalized) ||
      note.includes(normalized) ||
      account.includes(normalized) ||
      status.includes(normalized)
    );
  });
  return [...filtered].sort(
    (left, right) =>
      Number(isPendingState(right.state)) - Number(isPendingState(left.state)),
  );
}

export function resolve(
  desk: MoneyDesk,
  lens: MoneyLens,
  now: Date,
  span: TimeSpan = "all",
): ResolvedLens {
  if (desk.screen === "refused") return { surface: "refused" };
  if (lens.surface === "receivable") {
    const partners = narrowPartners(desk.board.receivables.partners, span, now);
    return {
      surface: "receivable",
      query: lens.query ?? "",
      total: desk.board.receivables.total,
      openPartnerId: lens.openPartnerId,
      lines: receivableLines(partners, lens.openPartnerId, lens.query ?? ""),
      focus: resolveLedgerFocus(desk, lens.focus),
    };
  }
  if (lens.surface === "payable") {
    const normalized = (lens.query ?? "").trim().toLowerCase();
    const partners = desk.board.payables.partners.filter((p) => {
      if (normalized === "") return true;
      return (
        p.name.toLowerCase().includes(normalized) ||
        p.code.toLowerCase().includes(normalized)
      );
    });
    return {
      surface: "payable",
      query: lens.query ?? "",
      total: desk.board.payables.total,
      openPartnerId: lens.openPartnerId,
      partners,
      focus: resolveLedgerFocus(desk, lens.focus),
    };
  }
  if (lens.surface === "accounts") {
    const normalized = (lens.query ?? "").trim().toLowerCase();
    const accounts = desk.board.accounts.items.filter((item) => {
      if (normalized === "") return true;
      return accountLabel(item.account).toLowerCase().includes(normalized);
    });
    const vouchers = desk.board.vouchers.filter(
      (v) => v.state === "posted" && inSpan(v.createdAt, span, now),
    );
    const transfers = (desk.transfers ?? []).filter(
      (t) => t.state === "posted" && inSpan(t.createdAt, span, now),
    );
    return {
      surface: "accounts",
      query: lens.query ?? "",
      openAccount: lens.openAccount,
      accounts,
      vouchers,
      transfers,
      focus: resolveLedgerFocus(desk, lens.focus),
    };
  }
  const spanVouchers = desk.board.vouchers.filter((row) =>
    inSpan(row.createdAt, span, now),
  );
  const pendingCount = spanVouchers.filter(
    (row) =>
      (lens.kind === undefined ||
        lens.kind === "all" ||
        row.kind === lens.kind) &&
      isPendingState(row.state),
  ).length;
  return {
    surface: "cashbook",
    kind: lens.kind ?? "all",
    query: lens.query ?? "",
    state: lens.state ?? "all",
    role: desk.role,
    pendingCount,
    rows: filterCashbook(
      spanVouchers,
      lens.kind ?? "all",
      lens.state ?? "all",
      lens.query ?? "",
    ),
    focus: resolveLedgerFocus(desk, lens.focus),
  };
}

export function ictMonth(now: Date): string {
  return hoChiMinhMonth(now);
}

export function previousIctMonth(month: string): string {
  const [yearStr, monthStr] = month.split("-");
  const year = Number(yearStr);
  const m = Number(monthStr);
  if (!year || !m) return month;
  if (m === 1) return `${year - 1}-12`;
  return `${year}-${String(m - 1).padStart(2, "0")}`;
}

export function resolveBlowing(
  desk: MoneyDesk,
  month: string | null,
  now: Date,
  focus:
    | { mode: "shut" }
    | { mode: "view"; voucherId: string }
    | { mode: "compose"; document: ComposeDocument },
  extraMonths: readonly string[] = [],
): {
  month: string;
  months: readonly string[];
  totals: { revenue: number; expense: number; result: number; fund: number };
  rows: readonly BlowingLine[];
  sales: readonly FilmSaleView[];
  focus: ResolvedBlowingFocus;
} {
  if (desk.screen === "refused") {
    return {
      month: "",
      months: [],
      totals: { revenue: 0, expense: 0, result: 0, fund: 0 },
      rows: [],
      sales: [],
      focus: { mode: "shut" },
    };
  }
  const slice = sliceBlowing(desk.board.blowing, month, now, extraMonths);
  return {
    month: slice.month,
    months: slice.months,
    totals: slice.totals,
    rows: slice.rows,
    sales: slice.sales,
    focus: resolveBlowingFocus(desk.board.blowing.rows, focus, desk.role),
  };
}
