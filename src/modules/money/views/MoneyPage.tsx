import { useState } from "react";
import {
  useActionData,
  useFetcher,
  useLoaderData,
  useNavigate,
  useNavigation,
  useSearchParams,
} from "react-router";

import { ScreenRefusal } from "../../access/public.ts";
import { labelFor } from "../../../labels/index.ts";
import {
  PdfPreviewModal,
  SearchField,
  apiFetch,
  useIsMobile,
  usePdfPreview,
} from "../../platform/public.ts";
import type { FinancialAccount, TimeSpan } from "../../cash/public.ts";
import { composeContext } from "./commands.ts";
import { partnerDebtStatementSpec } from "./partner-debt-pdf-model.ts";
import type { PartnerStatement } from "../model/partner-statement.ts";
import { AccountsExport, AccountsTable } from "./accounts/Table.tsx";
import { ComposeForm } from "./compose/Form.tsx";
import { LedgerDrawer } from "./ledger/Drawer.tsx";
import { LedgerExport, LedgerTable } from "./ledger/Table.tsx";
import { PayableExport, PayableTable } from "./payable/Table.tsx";
import { ReceivableExport, ReceivableTable } from "./receivable/Table.tsx";
import {
  assemble,
  decodeLens,
  href,
  resolve,
  type ComposeDocument,
  type MoneyRoute,
} from "./lens.ts";
import {
  MONEY_TABS,
  TIME_SPAN_LABEL,
  moneyErrorLabel,
  moneyKpiDisplayValues,
} from "./labels.ts";
import { moneyAction, moneyLoader } from "./post.ts";

const MONEY_TIME_SPANS: readonly TimeSpan[] = ["today", "month", "all"];

export default function MoneyPage() {
  const desk = useLoaderData<typeof moneyLoader>();
  const actionData = useActionData<typeof moneyAction>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const navigation = useNavigation();
  const invoiceFetcher = useFetcher();

  const [query, setQuery] = useState("");
  const [span, setSpan] = useState<TimeSpan>("all");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [openPartnerId, setOpenPartnerId] = useState<string | null>(null);
  const [printingPartnerId, setPrintingPartnerId] = useState<string | null>(
    null,
  );
  const [statementError, setStatementError] = useState<string | null>(null);
  const pdfPreview = usePdfPreview();
  const [openPayablePartnerId, setOpenPayablePartnerId] = useState<
    string | null
  >(null);
  const [openAccount, setOpenAccount] = useState<FinancialAccount | null>(null);

  if (desk.screen === "refused") {
    return <ScreenRefusal screen="money" />;
  }

  const route = decodeLens(params);
  const lens = assemble(route, {
    query,
    openPartnerId,
    openPayablePartnerId,
    openAccount,
  });
  const resolved = resolve(desk, lens, new Date(), span);

  if (resolved.surface === "refused") {
    return <ScreenRefusal screen="money" />;
  }

  const submitting = navigation.state !== "idle";
  const error = actionData && "error" in actionData ? actionData.error : null;

  const toggleCommand =
    invoiceFetcher.state !== "idle"
      ? invoiceFetcher.formData?.get("command")
      : null;
  const toggleParsed: unknown =
    typeof toggleCommand === "string" ? JSON.parse(toggleCommand) : null;
  const togglingOrderId =
    toggleParsed !== null &&
    typeof toggleParsed === "object" &&
    "orderId" in toggleParsed &&
    typeof toggleParsed.orderId === "string"
      ? toggleParsed.orderId
      : null;
  const togglingDocId =
    toggleParsed !== null &&
    typeof toggleParsed === "object" &&
    "documentId" in toggleParsed &&
    typeof toggleParsed.documentId === "string"
      ? toggleParsed.documentId
      : null;

  function go(next: MoneyRoute) {
    navigate(href(next));
  }

  function openTab(tabId: (typeof MONEY_TABS)[number]["id"]) {
    setPendingOnly(false);
    if (tabId === "payable" || tabId === "accounts") {
      setSpan("all");
    }
    setOpenPartnerId(null);
    setOpenPayablePartnerId(null);
    setOpenAccount(null);
    if (tabId === "cashbook") {
      go({
        surface: "cashbook",
        kind: "all",
        state: "all",
        focus: { mode: "shut" },
      });
    } else {
      go({ surface: tabId, focus: { mode: "shut" } });
    }
  }

  function handleOpenCompose() {
    const defaultDoc: ComposeDocument =
      resolved.surface === "payable" ||
      (resolved.surface === "cashbook" && resolved.kind === "pay")
        ? "pay"
        : "receive";
    go({ ...route, focus: { mode: "compose", document: defaultDoc } });
  }

  function handleToggleInvoice(
    orderId: string,
    invoiced: boolean,
    invoiceNumber?: string | null,
  ) {
    invoiceFetcher.submit(
      {
        command: JSON.stringify({
          kind: "toggle-invoiced",
          orderId,
          invoiced,
          invoiceNumber: invoiceNumber ?? null,
        }),
      },
      { method: "post" },
    );
  }

  function handleTogglePayableInvoice(
    documentId: string,
    referenceType: "purchase_order" | "print_job",
    invoiced: boolean,
    invoiceNumber?: string | null,
  ) {
    invoiceFetcher.submit(
      {
        command: JSON.stringify({
          kind: "toggle-payable-invoiced",
          documentId,
          referenceType,
          invoiced,
          invoiceNumber: invoiceNumber ?? null,
        }),
      },
      { method: "post" },
    );
  }

  async function handlePrintPartnerStatement(partnerId: string) {
    setStatementError(null);
    setPrintingPartnerId(partnerId);
    try {
      const response = await apiFetch(
        `/api/money/partner-statement/${partnerId}`,
      );
      const body = (await response.json().catch(() => null)) as {
        statement?: PartnerStatement;
        error?: string;
      } | null;
      if (!response.ok || body?.statement === undefined) {
        setStatementError(
          typeof body?.error === "string" ? body.error : "unknown_error",
        );
        return;
      }
      await pdfPreview.open(partnerDebtStatementSpec(body.statement));
    } catch {
      setStatementError("unknown_error");
    } finally {
      setPrintingPartnerId(null);
    }
  }

  const kpiValues = moneyKpiDisplayValues(desk.board);

  const cards = [
    {
      id: "cashbook" as const,
      label: labelFor("money", "cashbook"),
      tone: "cashbook" as const,
      testId: "money-tab-cashbook",
      displayValue: kpiValues.cashbook,
      valueTestId: undefined,
      ariaLabel: undefined,
    },
    {
      id: "receivable" as const,
      label: labelFor("money", "receivable"),
      tone: "receivable" as const,
      testId: "money-tab-receivable",
      displayValue: kpiValues.receivable,
      valueTestId: "money-total-receivable",
      ariaLabel: `Tổng phải thu ${kpiValues.receivable}`,
    },
    {
      id: "payable" as const,
      label: labelFor("money", "payable"),
      tone: "payable" as const,
      testId: "money-tab-payable",
      displayValue: kpiValues.payable,
      valueTestId: undefined,
      ariaLabel: undefined,
    },
    {
      id: "accounts" as const,
      label: labelFor("field", "account"),
      tone: "accounts" as const,
      testId: "money-tab-accounts",
      displayValue: kpiValues.accounts,
      valueTestId: undefined,
      ariaLabel: undefined,
    },
  ];

  const showTimeSpan =
    resolved.surface === "cashbook" || resolved.surface === "receivable";
  const showPendingOnly =
    resolved.surface === "cashbook" && pendingOnly && resolved.pendingCount > 0;
  const cashbookRows =
    resolved.surface === "cashbook"
      ? showPendingOnly
        ? resolved.rows.filter(
            (row) => row.state === "draft" || row.state === "unapproved",
          )
        : resolved.rows
      : [];

  return (
    <div className="page money-page" data-testid="money-page">
      <h1 className="page__title sr-only" data-testid="money-title">
        {labelFor("screen", "money")}
      </h1>
      <div className="catalog-toolbar">
        <div className="catalog-toolbar__actions">
          {showTimeSpan ? (
            <div
              className="seg-group"
              role="group"
              aria-label="Khoảng thời gian"
            >
              {MONEY_TIME_SPANS.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="seg-btn"
                  aria-pressed={span === id}
                  onClick={() => setSpan(id)}
                >
                  {TIME_SPAN_LABEL[id]}
                </button>
              ))}
            </div>
          ) : null}
          {resolved.surface === "cashbook" && resolved.pendingCount > 0 ? (
            <button
              type="button"
              className="money-pending-pill"
              data-testid="money-pending-filter"
              aria-pressed={showPendingOnly}
              onClick={() => setPendingOnly((current) => !current)}
            >
              <span className="money-pending-pill__dot" aria-hidden="true" />
              <span>{labelFor("cash_voucher_state", "unapproved")}</span>
              <span className="money-pending-pill__count">
                {resolved.pendingCount}
              </span>
            </button>
          ) : null}
        </div>
        <div className="catalog-toolbar__actions">
          <SearchField
            testId="money-search"
            searchLabel="Tìm đối tác, mã, nội dung"
            placeholder="Tìm đối tác, mã, nội dung..."
            query={query}
            onQuery={setQuery}
          />
          {!isMobile && resolved.surface === "cashbook" ? (
            <LedgerExport rows={cashbookRows} />
          ) : null}
          {!isMobile && resolved.surface === "receivable" ? (
            <ReceivableExport lines={resolved.lines} />
          ) : null}
          {!isMobile && resolved.surface === "payable" ? (
            <PayableExport partners={resolved.partners} />
          ) : null}
          {!isMobile && resolved.surface === "accounts" ? (
            <AccountsExport
              accounts={resolved.accounts}
              vouchers={resolved.vouchers}
              transfers={resolved.transfers}
            />
          ) : null}
          {!isMobile ? (
            <button
              type="button"
              className="button button--primary"
              data-testid="money-open-compose"
              onClick={handleOpenCompose}
            >
              {labelFor("action", "create_voucher")}
            </button>
          ) : null}
        </div>
      </div>
      <div
        className="money-kpis"
        role="tablist"
        aria-label={labelFor("screen", "money")}
      >
        {cards.map((card) => (
          <button
            key={card.id}
            type="button"
            role="tab"
            className="money-kpi"
            data-tone={card.tone}
            aria-selected={resolved.surface === card.id}
            data-testid={card.testId}
            onClick={() => openTab(card.id)}
          >
            <span className="money-kpi__label">{card.label}</span>
            <span
              className="money-kpi__value"
              data-testid={card.valueTestId}
              aria-label={card.ariaLabel}
            >
              {card.displayValue}
            </span>
          </button>
        ))}
      </div>
      {error !== null && resolved.focus.mode === "shut" ? (
        <p className="strip strip--danger" role="alert">
          {moneyErrorLabel(error)}
        </p>
      ) : null}
      {statementError !== null ? (
        <p className="strip strip--danger" role="alert">
          {moneyErrorLabel(statementError)}
        </p>
      ) : null}
      {resolved.focus.mode === "moved" ? (
        <p className="strip" data-testid="money-moved">
          {labelFor("action", "transfer_voucher")}
        </p>
      ) : null}
      {resolved.surface === "cashbook" ? (
        <LedgerTable
          rows={cashbookRows}
          query={resolved.query}
          span={span}
          onOpen={(voucherId) =>
            go({ ...route, focus: { mode: "view", voucherId } })
          }
        />
      ) : null}
      {resolved.surface === "receivable" ? (
        <ReceivableTable
          lines={resolved.lines}
          query={resolved.query}
          span={span}
          openPartnerId={openPartnerId}
          togglingOrderId={togglingOrderId}
          printingPartnerId={printingPartnerId}
          onToggle={setOpenPartnerId}
          onToggleInvoice={handleToggleInvoice}
          onPrintStatement={handlePrintPartnerStatement}
        />
      ) : null}
      {resolved.surface === "payable" ? (
        <PayableTable
          partners={resolved.partners}
          query={resolved.query}
          openPartnerId={openPayablePartnerId}
          togglingDocId={togglingDocId}
          onToggle={setOpenPayablePartnerId}
          onToggleInvoice={handleTogglePayableInvoice}
        />
      ) : null}
      {resolved.surface === "accounts" ? (
        <AccountsTable
          accounts={resolved.accounts}
          vouchers={resolved.vouchers}
          transfers={resolved.transfers}
          role={desk.role}
          query={resolved.query}
          openAccount={openAccount}
          onToggle={setOpenAccount}
          onOpenVoucher={(voucherId) =>
            go({ ...route, focus: { mode: "view", voucherId } })
          }
        />
      ) : null}
      {resolved.focus.mode === "view" ? (
        <LedgerDrawer
          key={resolved.focus.row.id}
          focus={resolved.focus}
          submitting={submitting}
          error={error}
          onClose={() => go({ ...route, focus: { mode: "shut" } })}
        />
      ) : null}
      {!isMobile && resolved.focus.mode === "compose" ? (
        <ComposeForm
          document={resolved.focus.document}
          kind={resolved.surface === "cashbook" ? resolved.kind : "receive"}
          state={resolved.surface === "cashbook" ? resolved.state : "all"}
          ctx={composeContext(desk)}
          submitting={submitting}
          error={error}
          defaultUnit="van_phat"
          onClose={() => go({ ...route, focus: { mode: "shut" } })}
          onRoute={go}
        />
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
