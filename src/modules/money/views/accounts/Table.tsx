import { useState } from "react";
import { useFetcher } from "react-router";
import {
  CatalogTable,
  ExportCsvButton,
  InlineField,
  Pagination,
  SmartDate,
  formatGroupedInput,
  formatTableMoney,
  parseGroupedInput,
  useTablePage,
  type CsvColumn,
} from "../../../platform/public.ts";
import type {
  AccountBalance,
  FinancialAccount,
  LedgerRow,
  MoneyRole,
  TransferView,
} from "../../../cash/public.ts";
import { labelFor } from "../../../../labels/index.ts";
import {
  accountLabel,
  categoryLabel,
  ledgerSubject,
  ledgerSubjectExternal,
  moneyErrorLabel,
} from "../labels.ts";

type AccountTxn = {
  id: string;
  rawDate: string;
  subject: string;
  category: string;
  inAmount: string | null;
  outAmount: string | null;
  voucherId: string | null;
};

function txnsForAccount(
  account: FinancialAccount,
  vouchers: readonly LedgerRow[],
  transfers: readonly TransferView[],
): AccountTxn[] {
  const result: AccountTxn[] = [];
  for (const v of vouchers) {
    if (v.account !== account) continue;
    result.push({
      id: v.id,
      rawDate: v.createdAt,
      subject: ledgerSubject(v) || "—",
      category: categoryLabel(v.category, v.kind),
      inAmount: v.kind === "receive" ? formatTableMoney(v.amount) : null,
      outAmount: v.kind === "pay" ? formatTableMoney(v.amount) : null,
      voucherId: v.id,
    });
  }
  for (const t of transfers) {
    if (t.toAccount !== account && t.fromAccount !== account) continue;
    const isIncoming = t.toAccount === account;
    result.push({
      id: t.id,
      rawDate: t.createdAt,
      subject: isIncoming
        ? `Chuyển từ ${accountLabel(t.fromAccount)}`
        : `Chuyển tới ${accountLabel(t.toAccount)}`,
      category: labelFor("action", "transfer_voucher"),
      inAmount: isIncoming ? formatTableMoney(t.amount) : null,
      outAmount: isIncoming ? null : formatTableMoney(t.amount),
      voucherId: null,
    });
  }
  result.sort((a, b) => b.rawDate.localeCompare(a.rawDate));
  return result;
}

export type AccountExportRow = {
  account: FinancialAccount;
  date: string;
  subject: string;
  category: string;
  inbound: number | null;
  outbound: number | null;
};

export const accountsCsvColumns: CsvColumn<AccountExportRow>[] = [
  {
    header: labelFor("field", "account"),
    value: (row) => accountLabel(row.account),
  },
  { header: labelFor("field", "date"), value: (row) => row.date },
  { header: "Nội dung", value: (row) => row.subject },
  {
    header: labelFor("field", "cash_category"),
    value: (row) => row.category,
  },
  {
    header: labelFor("cash_kind", "receive"),
    value: (row) => row.inbound,
  },
  {
    header: labelFor("cash_kind", "pay"),
    value: (row) => row.outbound,
  },
];

export function accountExportRows(
  accounts: readonly AccountBalance[],
  vouchers: readonly LedgerRow[],
  transfers: readonly TransferView[],
): AccountExportRow[] {
  const openingLabel = labelFor("field", "opening_balance");
  return accounts
    .flatMap((item) => {
      const rows: AccountExportRow[] = [
        {
          account: item.account,
          date: "",
          subject: openingLabel,
          category: "",
          inbound: item.openingBalance,
          outbound: null,
        },
      ];
      for (const voucher of vouchers) {
        if (voucher.account !== item.account) continue;
        rows.push({
          account: item.account,
          date: voucher.createdAt.slice(0, 10),
          subject: ledgerSubjectExternal(voucher) || "—",
          category: categoryLabel(voucher.category, voucher.kind),
          inbound: voucher.kind === "receive" ? voucher.amount : null,
          outbound: voucher.kind === "pay" ? voucher.amount : null,
        });
      }
      for (const transfer of transfers) {
        if (
          transfer.toAccount !== item.account &&
          transfer.fromAccount !== item.account
        )
          continue;
        const incoming = transfer.toAccount === item.account;
        rows.push({
          account: item.account,
          date: transfer.createdAt.slice(0, 10),
          subject: incoming
            ? `Chuyển từ ${accountLabel(transfer.fromAccount)}`
            : `Chuyển tới ${accountLabel(transfer.toAccount)}`,
          category: labelFor("action", "transfer_voucher"),
          inbound: incoming ? transfer.amount : null,
          outbound: incoming ? null : transfer.amount,
        });
      }
      return rows;
    })
    .sort((left, right) => right.date.localeCompare(left.date));
}

export function AccountsExport({
  accounts,
  vouchers,
  transfers,
}: {
  accounts: readonly AccountBalance[];
  vouchers: readonly LedgerRow[];
  transfers: readonly TransferView[];
}) {
  return (
    <ExportCsvButton
      testId="export-accounts-csv"
      filename="tai-khoan.csv"
      rows={accountExportRows(accounts, vouchers, transfers)}
      columns={accountsCsvColumns}
    />
  );
}

export function AccountsTable({
  accounts,
  vouchers,
  transfers,
  role,
  query,
  openAccount,
  onToggle,
  onOpenVoucher,
}: {
  accounts: readonly AccountBalance[];
  vouchers: readonly LedgerRow[];
  transfers: readonly TransferView[];
  role: MoneyRole;
  query: string;
  openAccount: FinancialAccount | null;
  onToggle: (account: FinancialAccount | null) => void;
  onOpenVoucher: (voucherId: string) => void;
}) {
  const canSetOpening = role === "director" || role === "accountant";
  const [editingAccount, setEditingAccount] = useState<FinancialAccount | null>(
    null,
  );
  const page = useTablePage(accounts.length, query);
  const visible = accounts.slice(page.start, page.start + page.pageSize);
  return (
    <section
      className="catalog-section money-sheet"
      data-testid="money-accounts"
    >
      <CatalogTable
        testId="money-accounts-table"
        wrapRef={page.wrapRef}
        wrapClassName={
          openAccount !== null ? "catalog-table-wrap--expanded" : undefined
        }
        padY={page.padY}
        total={accounts.length}
        headers={[
          <th scope="col" key="account">
            {labelFor("field", "account")}
          </th>,
          <th scope="col" key="transaction-count">
            Số giao dịch
          </th>,
          <th scope="col" key="receive" className="num">
            {labelFor("cash_kind", "receive")}
          </th>,
          <th scope="col" key="pay" className="num">
            {labelFor("cash_kind", "pay")}
          </th>,
          <th scope="col" key="opening" className="num">
            {labelFor("field", "opening_balance")}
          </th>,
          <th scope="col" key="balance" className="num">
            Số dư
          </th>,
        ]}
        colgroup={
          <colgroup>
            <col style={{ width: "32%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "14%" }} />
            <col style={{ width: "14%" }} />
          </colgroup>
        }
      >
        {visible.flatMap((item) => {
          const open = item.account === openAccount;
          const account = accountLabel(item.account);
          const txns = txnsForAccount(item.account, vouchers, transfers);
          const inText = formatTableMoney(item.inTotal);
          const outText = formatTableMoney(item.outTotal);
          const openingText = formatTableMoney(item.openingBalance);
          const balanceText = formatTableMoney(item.balance);
          const parentRow = (
            <tr
              key={item.account}
              className="catalog-table__row"
              data-account={item.account}
              data-testid="money-account-row"
              aria-expanded={open}
              onClick={() => {
                setEditingAccount(null);
                onToggle(open ? null : item.account);
              }}
            >
              <td className="cell-primary" title={account}>
                <span className="tree-caret" aria-hidden="true">
                  {open ? "▾" : "▸"}
                </span>
                {account}
              </td>
              <td>
                <span className="cell-muted">{`${txns.length} giao dịch`}</span>
              </td>
              <td className="num">
                {inText !== null ? (
                  <span className="tone-primary">{inText}</span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td className="num">
                {outText !== null ? (
                  <span className="tone-danger">{outText}</span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
              <td
                className="num"
                data-testid={`money-opening-value-${item.account}`}
              >
                <span className="opening-cell-inner">
                  {openingText !== null ? (
                    <span className="cell-muted">{openingText}</span>
                  ) : (
                    <span className="cell-faint">—</span>
                  )}
                  {canSetOpening ? (
                    <button
                      type="button"
                      className="button button--ghost opening-edit-button"
                      data-testid={`money-opening-edit-${item.account}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setEditingAccount(item.account);
                        if (!open) onToggle(item.account);
                      }}
                    >
                      Sửa
                    </button>
                  ) : null}
                </span>
              </td>
              <td className="num">
                {balanceText !== null ? (
                  <span
                    className={
                      item.balance >= 0 ? "tone-success" : "tone-danger"
                    }
                  >
                    {balanceText}
                  </span>
                ) : (
                  <span className="cell-faint">—</span>
                )}
              </td>
            </tr>
          );
          if (!open) return [parentRow];
          const childRows = txns.map((txn) => (
            <tr
              key={txn.id}
              className="catalog-table__child"
              data-detail="true"
              data-testid="money-account-txn"
              onClick={() => {
                if (txn.voucherId !== null) onOpenVoucher(txn.voucherId);
              }}
              style={txn.voucherId !== null ? { cursor: "pointer" } : undefined}
            >
              <td title={txn.subject}>
                <span className="child-branch" aria-hidden="true">
                  ↳
                </span>
                <span className="child-date">
                  <SmartDate at={txn.rawDate} />
                </span>
                {txn.subject}
              </td>
              <td title={txn.category}>{txn.category}</td>
              <td className="num">
                {txn.inAmount === null ? (
                  <span className="cell-faint">—</span>
                ) : (
                  <span className="tone-primary">{txn.inAmount}</span>
                )}
              </td>
              <td className="num">
                {txn.outAmount === null ? (
                  <span className="cell-faint">—</span>
                ) : (
                  <span className="tone-danger">{txn.outAmount}</span>
                )}
              </td>
              <td className="num">
                <span className="cell-faint">—</span>
              </td>
              <td className="num">
                <span className="cell-faint">—</span>
              </td>
            </tr>
          ));
          const openingForm =
            canSetOpening && editingAccount === item.account ? (
              <tr
                key={`${item.account}-opening`}
                className="catalog-table__child"
                data-detail="opening"
                data-testid={`money-opening-row-${item.account}`}
              >
                <td colSpan={6}>
                  <OpeningBalanceForm
                    account={item.account}
                    current={item.openingBalance}
                    onCancel={() => setEditingAccount(null)}
                  />
                </td>
              </tr>
            ) : null;
          return openingForm === null
            ? [parentRow, ...childRows]
            : [parentRow, ...childRows, openingForm];
        })}
      </CatalogTable>
      <Pagination
        safePage={page.safePage}
        pageCount={page.pageCount}
        pageItems={page.pageItems}
        onPageChange={page.setPage}
        testId="money-accounts-pagination"
      />
    </section>
  );
}

function OpeningBalanceForm({
  account,
  current,
  onCancel,
}: {
  account: FinancialAccount;
  current: number;
  onCancel: () => void;
}) {
  const saver = useFetcher<{ error?: string; ok?: true }>();
  const [amount, setAmount] = useState<string>(String(current));
  const [reason, setReason] = useState<string>("");
  const error =
    saver.data !== undefined && "error" in saver.data ? saver.data.error : null;
  return (
    <div className="opening-form" data-testid={`money-opening-form-${account}`}>
      <span className="child-branch" aria-hidden="true">
        ↳
      </span>
      <label>
        {labelFor("field", "opening_balance_amount")}
        <InlineField size="sm">
          <input
            type="text"
            className="inline-field__input num"
            inputMode="numeric"
            autoComplete="off"
            data-testid={`money-opening-amount-${account}`}
            value={formatGroupedInput(amount, false)}
            onChange={(event) =>
              setAmount(parseGroupedInput(event.target.value, false))
            }
            onClick={(event) => event.stopPropagation()}
          />
        </InlineField>
      </label>
      <label>
        {labelFor("field", "change_reason")}
        <InlineField size="sm" className="opening-form__reason">
          <input
            type="text"
            className="inline-field__input"
            autoComplete="off"
            data-testid={`money-opening-reason-${account}`}
            value={reason}
            placeholder="VD: kiểm kê đầu năm"
            onChange={(event) => setReason(event.target.value)}
            onClick={(event) => event.stopPropagation()}
          />
        </InlineField>
      </label>
      <button
        type="button"
        className="button button--primary"
        data-testid={`money-opening-save-${account}`}
        disabled={saver.state !== "idle"}
        onClick={(event) => {
          event.stopPropagation();
          saver.submit(
            {
              command: JSON.stringify({
                kind: "set-opening-balance",
                account,
                amount,
                reason: reason.trim() === "" ? null : reason.trim(),
              }),
            },
            { method: "post" },
          );
        }}
      >
        {labelFor("action", "save")}
      </button>
      <button
        type="button"
        className="button button--secondary"
        data-testid={`money-opening-cancel-${account}`}
        onClick={(event) => {
          event.stopPropagation();
          setAmount(String(current));
          setReason("");
          onCancel();
        }}
      >
        {labelFor("action", "cancel")}
      </button>
      {error !== null && error !== undefined ? (
        <p
          className="strip strip--danger"
          role="alert"
          data-testid={`money-opening-error-${account}`}
        >
          {moneyErrorLabel(error)}
        </p>
      ) : null}
    </div>
  );
}
