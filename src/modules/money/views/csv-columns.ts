import { labelFor } from "../../../labels/index.ts";
import type { CsvColumn } from "../../platform/public.ts";
import type {
  AccountBalance,
  FinancialAccount,
  OpeningBalanceMap,
  LedgerRow,
  PayableDocument,
  PayablePartner,
  ReceivableOrder,
  ReceivablePartner,
  TransferView,
} from "../../cash/public.ts";
import {
  accountLabel,
  categoryLabel,
  ledgerSubject,
  paymentModeLabel,
  stateLabel,
  supplierKindLabel,
} from "./labels.ts";

export type ReceivableExportRow = {
  partner: ReceivablePartner;
  order: ReceivableOrder | null;
};

export const receivableCsvColumns: CsvColumn<ReceivableExportRow>[] = [
  {
    header: "Đối tác",
    value: (row) => row.partner.name,
  },
  {
    header: "Chính sách",
    value: (row) => paymentModeLabel(row.partner.paymentMode),
  },
  {
    header: "Đơn hàng",
    value: (row) => (row.order === null ? null : row.order.summary),
  },
  {
    header: "Tổng phát sinh",
    value: (row) =>
      row.order === null ? row.partner.totalBilled : row.order.amountToCollect,
  },
  {
    header: labelFor("money", "order_paid"),
    value: (row) =>
      row.order === null ? row.partner.totalPaid : row.order.paid,
  },
  {
    header: labelFor("money", "order_receivable"),
    value: (row) =>
      row.order === null ? row.partner.receivable : row.order.receivable,
  },
  {
    header: labelFor("invoice", "invoice_number"),
    value: (row) => row.order?.invoiceNumber ?? null,
  },
];

export type PayableExportRow = {
  partner: PayablePartner;
  document: PayableDocument | null;
};

export const payableCsvColumns: CsvColumn<PayableExportRow>[] = [
  {
    header: "Đối tác",
    value: (row) => row.partner.name,
  },
  {
    header: "Loại NCC",
    value: (row) => supplierKindLabel(row.partner.supplierKind),
  },
  {
    header: "Đơn mua",
    value: (row) => (row.document === null ? null : row.document.summary),
  },
  {
    header: "Tổng phát sinh",
    value: (row) =>
      row.document === null ? row.partner.totalBilled : row.document.amount,
  },
  {
    header: labelFor("money", "paid_amount"),
    value: (row) =>
      row.document === null ? row.partner.totalPaid : row.document.paid,
  },
  {
    header: labelFor("money", "payable"),
    value: (row) =>
      row.document === null ? row.partner.payable : row.document.payable,
  },
  {
    header: labelFor("invoice", "invoice_number"),
    value: (row) => row.document?.invoiceNumber ?? null,
  },
];

export const ledgerCsvColumns: CsvColumn<LedgerRow>[] = [
  {
    header: labelFor("field", "date"),
    value: (row) => row.createdAt.slice(0, 10),
  },
  {
    header: "Đối tượng / Nội dung",
    value: (row) => ledgerSubject(row),
  },
  {
    header: labelFor("field", "cash_category"),
    value: (row) => categoryLabel(row.category, row.kind),
  },
  {
    header: labelFor("cash_kind", "receive"),
    value: (row) => (row.kind === "receive" ? row.amount : null),
  },
  {
    header: labelFor("cash_kind", "pay"),
    value: (row) => (row.kind === "pay" ? row.amount : null),
  },
  {
    header: labelFor("field", "account"),
    value: (row) => accountLabel(row.account),
  },
  {
    header: labelFor("field", "status"),
    value: (row) => stateLabel(row.state),
  },
];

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
  periodOpeningBalances?: OpeningBalanceMap,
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
          inbound: periodOpeningBalances?.[item.account] ?? item.openingBalance,
          outbound: null,
        },
      ];
      for (const voucher of vouchers) {
        if (voucher.account !== item.account) continue;
        rows.push({
          account: item.account,
          date: voucher.createdAt.slice(0, 10),
          subject: ledgerSubject(voucher) || "—",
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
